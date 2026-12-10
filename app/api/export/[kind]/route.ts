import { requireMember, getStaff } from '@/lib/session';
import { csvResponse, nairaNumber } from '@/lib/csv';
import { canBill, OUTCOME_LABEL, practiceLabel, typeName } from '@/lib/constants';
import { CHARGE_COLUMNS, INVOICE_COLUMNS, TASK_WITH_MATTER } from '@/lib/tasks';
import { addDays, fmtDate, fmtTime, lagos, parts, todayYmd, ymd } from '@/lib/time';
import type { Charge, DiaryEvent, Invoice, Matter, Task } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * Spreadsheet downloads (CSV, opens in Excel and Google Sheets):
 * /api/export/matters, /api/export/matter?id=, /api/export/tasks, /api/export/cause-list?week=,
 * /api/export/deadlines, /api/export/invoices. Everything goes through the signed-in user's own
 * permissions, so nobody can export more than they can see.
 */
export async function GET(req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const { kind } = await ctx.params;
  const url = new URL(req.url);
  const { supabase, profile, firm } = await requireMember();
  const staff = await getStaff(supabase);
  const who = (id: string | null) => (id ? staff.find((s) => s.id === id)?.full_name ?? '' : '');
  const stamp = todayYmd();
  const firmSlug = firm.name.replace(/\s+/g, '-');
  const when = (iso: string) => `${fmtDate(new Date(iso))} ${fmtTime(new Date(iso))}`;
  const fail = (msg: string, status = 400) => new Response(msg, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

  if (kind === 'matters') {
    const status = url.searchParams.get('status') === 'closed' ? 'closed' : 'active';
    const area = url.searchParams.get('area');
    let q = supabase.from('matters').select('*').eq('status', status).order('title').limit(5000);
    if (area) q = q.eq('practice_area', area);
    const [{ data, error }, { data: next }] = await Promise.all([
      q,
      supabase.from('events').select('matter_id, starts_at, purpose').gte('starts_at', new Date().toISOString()).not('matter_id', 'is', null).order('starts_at'),
    ]);
    if (error) return fail(error.message, 500);
    const nextBy = new Map<string, { starts_at: string; purpose: string | null }>();
    for (const n of (next ?? []) as unknown as { matter_id: string; starts_at: string; purpose: string | null }[]) if (!nextBy.has(n.matter_id)) nextBy.set(n.matter_id, n);
    return csvResponse(`${firmSlug}-matters-${status}-${stamp}.csv`,
      ['Case', 'Suit number', 'Practice area', 'Court', 'Courtroom', 'Judge', 'Lead counsel', 'Client', 'Client email', 'Client phone', 'Opposing counsel', 'Status', 'Next date', 'Next for', 'Opened'],
      ((data ?? []) as unknown as Matter[]).map((m) => {
        const n = nextBy.get(m.id);
        return [m.title, m.suit_number, practiceLabel(m.practice_area), m.court, m.courtroom, m.judge, who(m.lead_lawyer_id), m.client_name, m.client_email, m.client_phone ? `+${m.client_phone}` : '', m.opposing_counsel, m.status === 'active' ? 'Active' : 'Closed', n ? when(n.starts_at) : '', n?.purpose, fmtDate(new Date(m.created_at))];
      }));
  }

  if (kind === 'matter') {
    const id = url.searchParams.get('id') ?? '';
    const { data: m } = await supabase.from('matters').select('*').eq('id', id).maybeSingle();
    if (!m) return fail('Matter not found', 404);
    const [{ data: ev }, tasksRes, chargesRes] = await Promise.all([
      supabase.from('events').select('id, type, type_label, title, starts_at, purpose, court, courtroom, lawyer_id, outcome, outcome_note').eq('matter_id', id).order('starts_at'),
      supabase.from('tasks').select(TASK_WITH_MATTER).eq('matter_id', id).order('created_at'),
      canBill(profile.role) ? supabase.from('matter_charges').select(CHARGE_COLUMNS).eq('matter_id', id).order('charged_on') : Promise.resolve({ data: [] as Charge[] }),
    ]);
    const rows: (string | null)[][] = [];
    for (const e of (ev ?? []) as unknown as DiaryEvent[]) {
      rows.push(['Date', when(e.starts_at), typeName(e), e.purpose || e.title, [e.court, e.courtroom].filter(Boolean).join(', '), who(e.lawyer_id), e.outcome ? OUTCOME_LABEL[e.outcome] : '', e.outcome_note]);
    }
    for (const t of (tasksRes.data ?? []) as unknown as Task[]) {
      rows.push(['Task', t.due_on ?? '', t.done ? 'Done' : 'Open', t.title, '', who(t.assignee_id), t.priority, t.notes]);
    }
    for (const c of (chargesRes.data ?? []) as unknown as Charge[]) {
      rows.push([c.kind === 'fee' ? 'Fee' : 'Expense', c.charged_on, c.invoice_id ? 'Invoiced' : 'Not invoiced', c.description, nairaNumber(c.amount_kobo), '', '', '']);
    }
    const mm = m as unknown as Matter;
    return csvResponse(`${(mm.suit_number || mm.title).slice(0, 60)}-${stamp}.csv`,
      ['Item', 'Date', 'Type or status', 'Description', 'Court or amount (₦)', 'Who', 'Outcome or priority', 'Notes'], rows);
  }

  if (kind === 'tasks') {
    let q = supabase.from('tasks').select(TASK_WITH_MATTER).order('due_on', { ascending: true, nullsFirst: false }).limit(5000);
    if (url.searchParams.get('scope') !== 'all') q = q.eq('assignee_id', profile.id);
    const { data, error } = await q;
    if (error) return fail(error.message, 500);
    return csvResponse(`${firmSlug}-tasks-${stamp}.csv`,
      ['Task', 'Matter', 'Suit number', 'For', 'Due', 'Priority', 'Status', 'Done by', 'Done on', 'Notes'],
      ((data ?? []) as unknown as Task[]).map((t) => [t.title, t.matter?.title, t.matter?.suit_number, who(t.assignee_id), t.due_on, t.priority, t.done ? 'Done' : t.due_on && t.due_on < stamp ? 'Overdue' : 'Open', who(t.done_by), t.done_at ? fmtDate(new Date(t.done_at)) : '', t.notes]));
  }

  if (kind === 'cause-list' || kind === 'deadlines') {
    let start: Date;
    let end: Date;
    if (kind === 'cause-list') {
      const w = url.searchParams.get('week');
      const pick = w && /^\d{4}-\d{2}-\d{2}$/.test(w) ? new Date(`${w}T12:00:00+01:00`) : new Date();
      const p = parts(pick);
      start = lagos(p.y, p.m, p.d - ((p.dow + 6) % 7));
      end = addDays(start, 7);
    } else {
      start = new Date();
      end = addDays(start, 90);
    }
    let q = supabase
      .from('events')
      .select('id, type, type_label, title, starts_at, purpose, court, courtroom, lawyer_id, outcome, matter:matters(title, suit_number, judge, client_name)')
      .gte('starts_at', start.toISOString())
      .lt('starts_at', end.toISOString())
      .order('starts_at');
    q = kind === 'deadlines' ? q.eq('type', 'filing') : q.in('type', ['hearing', 'filing']);
    if (url.searchParams.get('scope') === 'mine') q = q.eq('lawyer_id', profile.id);
    const { data, error } = await q;
    if (error) return fail(error.message, 500);
    type R = DiaryEvent & { matter: { title: string; suit_number: string | null; judge: string | null; client_name: string | null } | null };
    return csvResponse(kind === 'deadlines' ? `${firmSlug}-filing-deadlines-${stamp}.csv` : `${firmSlug}-cause-list-week-of-${ymd(start)}.csv`,
      ['Date', 'Time', 'Type', 'Matter', 'Suit number', 'For', 'Court', 'Courtroom', 'Judge', 'Counsel', 'Client', 'Outcome'],
      ((data ?? []) as unknown as R[]).map((e) => [fmtDate(new Date(e.starts_at)), fmtTime(new Date(e.starts_at)), typeName(e), e.matter?.title ?? e.title, e.matter?.suit_number, e.purpose, e.court, e.courtroom, e.matter?.judge, who(e.lawyer_id), e.matter?.client_name, e.outcome ? OUTCOME_LABEL[e.outcome] : '']));
  }

  if (kind === 'invoices') {
    if (!canBill(profile.role)) return fail('Only counsel can export invoices.', 403);
    const { data, error } = await supabase.from('invoices').select(`${INVOICE_COLUMNS}, matter:matters(id, title, suit_number, client_name)`).order('issued_on', { ascending: false }).limit(5000);
    if (error) return fail(error.message, 500);
    return csvResponse(`${firmSlug}-invoices-${stamp}.csv`,
      ['Invoice', 'Issued', 'Due', 'Matter', 'Suit number', 'Bill to', 'Amount (₦)', 'Status', 'Paid on'],
      ((data ?? []) as unknown as Invoice[]).map((i) => [i.number, i.issued_on, i.due_on, i.matter?.title, i.matter?.suit_number, i.bill_to ?? i.matter?.client_name, nairaNumber(i.total_kobo), i.status, i.paid_on]));
  }

  return fail('Unknown export', 404);
}
