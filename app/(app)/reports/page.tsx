import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireMember, getStaff } from '@/lib/session';
import PrintButton from '@/components/PrintButton';
import { canSeeReports, OUTCOMES } from '@/lib/constants';
import { naira } from '@/lib/billing';
import { lagos, MONTHS, todayYmd } from '@/lib/time';

export const metadata = { title: 'Reports' };
export const dynamic = 'force-dynamic';

type Ev = { id: string; type: string; starts_at: string; outcome: string | null; lawyer_id: string | null; court: string | null };

/** Monthly view for partners and admins: court work, adjournments, workload, tasks and fees. */
export default async function ReportsPage(props: { searchParams: Promise<{ month?: string }> }) {
  const sp = await props.searchParams;
  const { supabase, profile } = await requireMember();
  if (!canSeeReports(profile.role)) redirect('/today');

  const today = todayYmd();
  const pick = /^\d{4}-\d{2}$/.test(sp.month ?? '') ? sp.month! : today.slice(0, 7);
  const [y, m] = pick.split('-').map(Number);
  const start = lagos(y, m - 1, 1);
  const end = lagos(y, m, 1);
  const prev = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}`;
  const next = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}`;
  const isFuture = next > today.slice(0, 7) && pick >= today.slice(0, 7);
  const monthStart = `${pick}-01`;
  const monthEnd = `${next}-01`;
  const now = new Date();

  const [staff, evRes, openedRes, activeRes, tasksDoneRes, tasksOpenRes, invRes] = await Promise.all([
    getStaff(supabase),
    supabase.from('events').select('id, type, starts_at, outcome, lawyer_id, court').gte('starts_at', start.toISOString()).lt('starts_at', end.toISOString()),
    supabase.from('matters').select('id', { count: 'exact', head: true }).gte('created_at', start.toISOString()).lt('created_at', end.toISOString()),
    supabase.from('matters').select('id', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('tasks').select('done_by').eq('done', true).gte('done_at', start.toISOString()).lt('done_at', end.toISOString()),
    supabase.from('tasks').select('assignee_id, due_on').eq('done', false),
    supabase.from('invoices').select('status, total_kobo, issued_on, paid_on'),
  ]);

  const events = (evRes.data ?? []) as unknown as Ev[];
  const hearings = events.filter((e) => e.type === 'hearing');
  const past = hearings.filter((e) => new Date(e.starts_at) < now);
  const recorded = past.filter((e) => e.outcome);
  const adjourned = recorded.filter((e) => e.outcome === 'adjourned').length;
  const adjRate = recorded.length ? Math.round((adjourned / recorded.length) * 100) : 0;
  const filings = events.filter((e) => e.type === 'filing').length;
  const tasksReady = !tasksDoneRes.error && !tasksOpenRes.error;
  const tasksDone = (tasksDoneRes.data ?? []) as unknown as { done_by: string | null }[];
  const tasksOpen = (tasksOpenRes.data ?? []) as unknown as { assignee_id: string | null; due_on: string | null }[];
  const invReady = !invRes.error;
  const invoices = (invRes.data ?? []) as unknown as { status: string; total_kobo: number; issued_on: string; paid_on: string | null }[];
  const billed = invoices.filter((i) => i.status !== 'void' && i.issued_on >= monthStart && i.issued_on < monthEnd).reduce((s, i) => s + i.total_kobo, 0);
  const collected = invoices.filter((i) => i.status === 'paid' && i.paid_on && i.paid_on >= monthStart && i.paid_on < monthEnd).reduce((s, i) => s + i.total_kobo, 0);
  const outstanding = invoices.filter((i) => i.status === 'unpaid').reduce((s, i) => s + i.total_kobo, 0);

  const byOutcome = OUTCOMES.map((o) => ({ label: o.label, n: recorded.filter((e) => e.outcome === o.value).length })).filter((x) => x.n > 0);
  const courts = Array.from(
    hearings.reduce((map, e) => map.set(e.court?.trim() || 'Court not given', (map.get(e.court?.trim() || 'Court not given') ?? 0) + 1), new Map<string, number>()),
  ).sort((a, b) => b[1] - a[1]).slice(0, 6);

  const people = staff
    .map((s) => ({
      name: s.full_name || 'A colleague',
      hearings: hearings.filter((e) => e.lawyer_id === s.id).length,
      adjourned: recorded.filter((e) => e.lawyer_id === s.id && e.outcome === 'adjourned').length,
      awaiting: past.filter((e) => e.lawyer_id === s.id && !e.outcome).length,
      done: tasksDone.filter((t) => t.done_by === s.id).length,
      open: tasksOpen.filter((t) => t.assignee_id === s.id).length,
      overdue: tasksOpen.filter((t) => t.assignee_id === s.id && t.due_on && t.due_on < today).length,
    }))
    .filter((p) => p.hearings || p.done || p.open)
    .sort((a, b) => b.hearings - a.hearings || b.open - a.open);
  const maxHearings = Math.max(1, ...people.map((p) => p.hearings));

  const tiles = [
    { n: String(hearings.length), label: 'Hearings', note: `${past.length - recorded.length} without an outcome` },
    { n: recorded.length ? `${adjRate}%` : '—', label: 'Adjourned', note: `${adjourned} of ${recorded.length} with an outcome` },
    { n: String(filings), label: 'Filing deadlines', note: 'In the diary this month' },
    { n: String(openedRes.count ?? 0), label: 'New matters', note: `${activeRes.count ?? 0} active in total` },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Reports</h1>
          <p className="text-sm text-muted">{MONTHS[m - 1]} {y}{pick === today.slice(0, 7) ? ', so far' : ''}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Link href={`/reports?month=${prev}`} className="btn-ghost w-11 px-0" aria-label="Previous month">‹</Link>
          <Link href="/reports" className="btn-ghost">This month</Link>
          {!isFuture && <Link href={`/reports?month=${next}`} className="btn-ghost w-11 px-0" aria-label="Next month">›</Link>}
          <PrintButton label="Print or PDF" />
        </div>
      </header>

      <section aria-label="Court work" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t, i) => (
          <div key={t.label} className={`card px-5 py-4 ${['border-primary-200 bg-gradient-to-br from-primary-200 to-primary-100 text-primary', 'border-hearing/25 bg-gradient-to-br from-[#F6D3DB] to-hearing-soft text-hearing', 'border-filing/25 bg-gradient-to-br from-[#F3DFAE] to-filing-soft text-filing', 'border-accent/40 bg-gradient-to-br from-[#B8EEF0] to-accent-soft text-accent-ink'][i]}`}>
            <div className="tabular font-display text-3xl font-bold leading-tight">{t.n}</div>
            <div className="text-sm font-semibold text-ink/85">{t.label}</div>
            <div className="text-xs text-ink/60">{t.note}</div>
          </div>
        ))}
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h2 className="font-display text-xl font-bold tracking-tight">Counsel workload</h2>
          <p className="text-sm text-muted">Hearings this month, and tasks done this month and still open.</p>
        </div>
        {people.length === 0 ? <p className="px-5 py-6 text-sm text-muted">No hearings or tasks this month.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-primary-100 text-muted">
                <tr>
                  <th className="label-caps px-5 py-2.5 font-semibold">Counsel</th>
                  <th className="label-caps w-[34%] px-3 py-2.5 font-semibold">Hearings</th>
                  <th className="label-caps px-3 py-2.5 text-right font-semibold">Adjourned</th>
                  <th className="label-caps px-3 py-2.5 text-right font-semibold">No outcome yet</th>
                  {tasksReady && <th className="label-caps px-3 py-2.5 text-right font-semibold">Tasks done</th>}
                  {tasksReady && <th className="label-caps px-5 py-2.5 text-right font-semibold">Open (overdue)</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {people.map((p) => (
                  <tr key={p.name}>
                    <td className="px-5 py-3 font-medium">{p.name}</td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-primary-50" aria-hidden="true">
                          <div className="h-full rounded-full bg-primary-500" style={{ width: `${(p.hearings / maxHearings) * 100}%` }} />
                        </div>
                        <span className="tabular w-7 text-right font-semibold">{p.hearings}</span>
                      </div>
                    </td>
                    <td className="tabular px-3 py-3 text-right">{p.adjourned}</td>
                    <td className={`tabular px-3 py-3 text-right ${p.awaiting ? 'font-semibold text-warn' : ''}`}>{p.awaiting}</td>
                    {tasksReady && <td className="tabular px-3 py-3 text-right">{p.done}</td>}
                    {tasksReady && <td className="tabular px-5 py-3 text-right">{p.open}{p.overdue ? <span className="font-semibold text-hearing"> ({p.overdue})</span> : ''}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card overflow-hidden">
          <div className="border-b border-line px-5 py-4">
            <h2 className="font-display text-xl font-bold tracking-tight">Hearing outcomes</h2>
          </div>
          {byOutcome.length === 0 ? <p className="px-5 py-6 text-sm text-muted">No outcomes recorded this month.</p> : (
            <ul className="divide-y divide-line/70">
              {byOutcome.map((o) => (
                <li key={o.label} className="flex items-center justify-between px-5 py-2.5 text-sm"><span>{o.label}</span><span className="tabular font-semibold">{o.n}</span></li>
              ))}
            </ul>
          )}
        </section>
        <section className="card overflow-hidden">
          <div className="border-b border-line px-5 py-4">
            <h2 className="font-display text-xl font-bold tracking-tight">Busiest courts</h2>
          </div>
          {courts.length === 0 ? <p className="px-5 py-6 text-sm text-muted">No hearings this month.</p> : (
            <ul className="divide-y divide-line/70">
              {courts.map(([c, n]) => (
                <li key={c} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm"><span className="min-w-0 truncate">{c}</span><span className="tabular font-semibold">{n}</span></li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {invReady && (
        <section aria-label="Fees" className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <h2 className="font-display text-xl font-bold tracking-tight">Fees</h2>
            <Link href="/invoices" className="text-sm font-semibold text-primary hover:underline print:hidden">Invoices</Link>
          </div>
          <dl className="grid grid-cols-1 divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            {[['Billed this month', billed], ['Collected this month', collected], ['Outstanding (all time)', outstanding]].map(([k, v]) => (
              <div key={k as string} className="px-5 py-4">
                <dt className="text-sm text-muted">{k}</dt>
                <dd className="tabular font-display text-2xl font-bold">{naira(v as number)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
