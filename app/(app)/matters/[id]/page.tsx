import Link from 'next/link';
import { notFound } from 'next/navigation';
import { clientContact } from '@/lib/contact';
import { requireMember, getStaff } from '@/lib/session';
import { EVENT_SELECT, Pill, TypeTag, eventStatus } from '@/components/EventBits';
import ArchiveButton from '@/components/ArchiveButton';
import { canArchive, canBill, canTextClients, EVENT_TYPES, practiceLabel, typeName } from '@/lib/constants';
import RemindClient from '@/components/RemindClient';
import DocumentsPanel, { type Doc } from '@/components/DocumentsPanel';
import { loadMatterDocs } from '@/lib/docs';
import TasksPanel from '@/components/TasksPanel';
import ChargesPanel from '@/components/ChargesPanel';
import NoteForm, { DeleteNote } from '@/components/NoteForm';
import { CHARGE_COLUMNS, INVOICE_COLUMNS, TASK_COLUMNS } from '@/lib/tasks';
import { naira } from '@/lib/billing';
import { aiConfigured } from '@/lib/ai';
import { clientUpcomingText } from '@/lib/messages';
import { fmtDate, fmtDateLong, fmtDay, fmtTime, relDay, todayYmd } from '@/lib/time';
import type { Charge, DiaryEvent, Invoice, Matter, Task } from '@/lib/types';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'documents', label: 'Documents and briefs' },
  { id: 'fees', label: 'Fees and invoices' },
  { id: 'history', label: 'History' },
] as const;
type Tab = (typeof TABS)[number]['id'];

type Moment = { at: string; kind: string; title: string; detail?: string | null; href?: string; noteId?: string; canDelete?: boolean };

export const dynamic = 'force-dynamic';

export default async function MatterPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const params = await props.params;
  const sp = await props.searchParams;
  const { supabase, profile, firm } = await requireMember();
  const billing = canBill(profile.role);
  const tab: Tab = TABS.some((t) => t.id === sp.tab) && !(sp.tab === 'fees' && !billing) ? (sp.tab as Tab) : 'overview';
  const wantDocs = tab === 'documents' || tab === 'history';
  const [{ data }, staff, { data: evData }, docRes, { data: briefData, error: briefErr }, taskRes] = await Promise.all([
    supabase.from('matters').select('*').eq('id', params.id).maybeSingle(),
    getStaff(supabase),
    supabase.from('events').select(EVENT_SELECT).eq('matter_id', params.id).order('starts_at', { ascending: false }),
    wantDocs ? loadMatterDocs(supabase, params.id) : Promise.resolve({ data: [] as unknown[], error: null as string | null, versions: false }),
    supabase.from('briefs').select('id, title, kind, status, created_at, updated_at').eq('matter_id', params.id).order('updated_at', { ascending: false }),
    supabase.from('tasks').select(TASK_COLUMNS).eq('matter_id', params.id).order('created_at', { ascending: false }),
  ]);
  const docErr = docRes.error;
  const docData = docRes.data;
  const briefs = (briefData ?? []) as { id: string; title: string; kind: string; status: string; created_at: string; updated_at: string }[];
  const tasks = (taskRes.data ?? []) as unknown as Task[];
  const tasksReady = !taskRes.error;
  const canDraft = ['admin', 'partner', 'associate'].includes(profile.role);
  if (!data) notFound();
  const today = todayYmd();
  const openTasks = tasks.filter((t) => !t.done).length;

  // Fees and invoices (counsel only), notes for the history.
  let charges: Charge[] = [];
  let invoices: Invoice[] = [];
  let feesReady = true;
  if (billing && (tab === 'fees' || tab === 'history')) {
    const [c, i] = await Promise.all([
      supabase.from('matter_charges').select(CHARGE_COLUMNS).eq('matter_id', params.id).order('charged_on', { ascending: false }),
      supabase.from('invoices').select(INVOICE_COLUMNS).eq('matter_id', params.id).order('issued_on', { ascending: false }),
    ]);
    feesReady = !c.error && !i.error;
    charges = (c.data ?? []) as unknown as Charge[];
    invoices = (i.data ?? []) as unknown as Invoice[];
  }
  let notes: { id: string; body: string; created_by: string | null; created_at: string }[] = [];
  let notesReady = true;
  if (tab === 'history') {
    const n = await supabase.from('matter_notes').select('id, body, created_by, created_at').eq('matter_id', params.id).order('created_at', { ascending: false }).limit(200);
    notesReady = !n.error;
    notes = (n.data ?? []) as unknown as typeof notes;
  }

  // Private links to open each file, valid for an hour.
  let docs = (docData ?? []) as unknown as Doc[];
  if (docs.length && tab === 'documents') {
    const { data: signed } = await supabase.storage.from('matter-docs').createSignedUrls(docs.map((d) => d.storage_path), 3600);
    docs = docs.map((d) => ({ ...d, url: signed?.find((x) => x.path === d.storage_path)?.signedUrl ?? null }));
  }
  const m = data as Matter;
  const events = (evData ?? []) as unknown as DiaryEvent[];
  const now = new Date();
  const upcoming = events.filter((e) => new Date(e.starts_at) >= now).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const next = upcoming[0];
  const awaiting = events.find((e) => eventStatus(e, now).label === 'Awaiting outcome');
  const name = (id: string | null) => staff.find((s) => s.id === id)?.full_name;
  const hearings = events.filter((e) => e.type === 'hearing' && new Date(e.starts_at) < now);
  const adjournments = hearings.filter((e) => e.outcome === 'adjourned').length;

  const facts: [string, string | null | undefined][] = [
    ['Court', m.court],
    ['Courtroom', m.courtroom],
    ['Judge', m.judge],
    ['Lead counsel', name(m.lead_lawyer_id)],
    ['Client', m.client_name],
    ['Client email', m.client_email ?? null],
    ['Client phone', m.client_phone ? `+${m.client_phone}` : null],
    ['Opposing counsel', m.opposing_counsel],
    ['Hearings so far', `${hearings.length} (${adjournments} adjourned)`],
  ];

  return (
    <>
      <Link href="/matters" className="text-sm text-muted hover:underline">← Matters</Link>
      <header className="flex flex-wrap items-start justify-between gap-6">
        <div className="flex min-w-0 max-w-3xl flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {m.suit_number && <span className="rounded bg-primary-100 px-2 py-0.5 font-mono text-sm text-primary">{m.suit_number}</span>}
            <Pill tone={m.status === 'active' ? 'good' : 'neutral'}>{m.status === 'active' ? 'Active' : 'Closed'}</Pill>
            {m.practice_area && m.practice_area !== 'litigation' && <Pill tone="neutral">{practiceLabel(m.practice_area)}</Pill>}
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight leading-tight sm:text-4xl">{m.title}</h1>
          {m.description && <p className="whitespace-pre-wrap text-muted">{m.description}</p>}
          <div className="mt-1 flex flex-wrap gap-2">
            <Link href={`/events/new?matter=${m.id}`} className="btn-primary">+ Add date</Link>
            <Link href={`/deadlines?matter=${m.id}`} className="btn-ghost">Work out a deadline</Link>
            <Link href={`/matters/${m.id}/edit`} className="btn-ghost">Edit matter</Link>
            <Link href={`/messages?c=m:${m.id}`} className="btn-ghost">Team discussion</Link>
            <Link href={`/matters/${m.id}/report`} className="btn-ghost">Case report (PDF)</Link>
            <a href={`/api/export/matter?id=${m.id}`} className="btn-ghost">Export to Excel</a>
            {canArchive(profile.role) && <ArchiveButton kind="matter" id={m.id} after="/matters" label="Archive this matter and all its dates? You can restore it from the Archive." />}
          </div>
        </div>
        <div className="flex w-full max-w-sm flex-col gap-1.5 rounded-xl bg-primary p-5 text-white">
          {awaiting ? (
            <>
              <span className="label-caps text-accent">Awaiting outcome</span>
              <span className="font-display text-2xl">{relDay(new Date(awaiting.starts_at), now) || fmtDate(new Date(awaiting.starts_at))}, {fmtTime(new Date(awaiting.starts_at))}</span>
              <span className="text-sm text-[#D9D2EA]">{awaiting.purpose || typeName(awaiting)}</span>
              <Link href={`/events/${awaiting.id}/outcome`} className="btn-accent mt-2">Record outcome</Link>
            </>
          ) : next ? (
            <>
              <span className="label-caps text-accent">Next date</span>
              <span className="font-display text-2xl">{relDay(new Date(next.starts_at), now) || fmtDateLong(new Date(next.starts_at))}, {fmtTime(new Date(next.starts_at))}</span>
              <span className="text-sm text-[#D9D2EA]">{[next.purpose, [next.court, next.courtroom].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</span>
              <Link href={`/events/${next.id}`} className="btn-accent mt-2">Open</Link>
            </>
          ) : (
            <>
              <span className="label-caps text-accent">Next date</span>
              <span className="font-display text-2xl">None fixed</span>
              <span className="text-sm text-[#D9D2EA]">{m.status === 'active' ? 'Add the next hearing so this file isn\'t forgotten.' : 'This matter is closed.'}</span>
              {m.status === 'active' && <Link href={`/events/new?matter=${m.id}`} className="btn-accent mt-2">Add next date</Link>}
            </>
          )}
        </div>
      </header>

      <nav aria-label="Matter sections" className="-mb-2 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.filter((t) => t.id !== 'fees' || billing).map((t) => (
          <Link
            key={t.id}
            href={t.id === 'overview' ? `/matters/${m.id}` : `/matters/${m.id}?tab=${t.id}`}
            aria-current={tab === t.id ? 'page' : undefined}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${tab === t.id ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink'}`}
          >
            {t.label}
            {t.id === 'tasks' && openTasks > 0 && <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[11px] text-white">{openTasks}</span>}
          </Link>
        ))}
      </nav>

      {tab === 'overview' && next && (m.client_email || m.client_phone) && canTextClients(profile.role) && (next.type === 'hearing' || next.type === 'client') && (
        <section className="card flex flex-col gap-3 p-5">
          <div>
            <h2 className="font-bold">Remind the client</h2>
            <p className="text-sm text-muted">
              {m.client_name || 'Client'} · {clientContact(m)} · Next date {fmtDateLong(new Date(next.starts_at))}, {fmtTime(new Date(next.starts_at))}
            </p>
          </div>
          <RemindClient
            eventId={next.id}
            clientName={m.client_name}
            contact={clientContact(m)!}
            defaultText={clientUpcomingText(firm.name, m.client_name, new Date(next.starts_at), [next.court, next.courtroom].filter(Boolean).join(', '), next.purpose, m.suit_number)}
          />
        </section>
      )}

      {tab === 'overview' && <section aria-label="Case details" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line lg:grid-cols-4">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0 bg-white px-4 py-3">
            <div className="text-xs text-muted">{k}</div>
            <div className="break-words font-medium">{v || '—'}</div>
          </div>
        ))}
      </section>}

      {tab === 'tasks' && (tasksReady ? (
        <TasksPanel
          initial={tasks}
          staff={staff.map((x) => ({ id: x.id, name: x.full_name || 'A colleague' }))}
          me={profile.id}
          today={today}
          matterId={m.id}
          canDeleteAll={canArchive(profile.role)}
        />
      ) : (
        <Needs010 what="Tasks" />
      ))}

      {tab === 'fees' && billing && (feesReady ? (
        <ChargesPanel matterId={m.id} clientName={m.client_name} today={today} initial={charges} invoices={invoices} />
      ) : (
        <Needs010 what="Fees and invoices" />
      ))}

      {tab === 'history' && (
        <History
          moments={buildHistory({ events, notes, docs, tasks, invoices, briefs, me: profile.id, canDeleteAll: canArchive(profile.role), name })}
          matterId={m.id}
          notesReady={notesReady}
        />
      )}

      {tab === 'documents' && (docErr ? (
        <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">Documents aren&apos;t switched on yet. Run <span className="font-mono">004_documents_ai.sql</span> and then <span className="font-mono">005_court_checklist_morning_list.sql</span> in Supabase, then reload.</p>
      ) : (
        <DocumentsPanel
          firmId={firm.id}
          matterId={m.id}
          me={profile.id}
          canManageAll={canArchive(profile.role)}
          aiReady={aiConfigured()}
          staff={staff.map((x) => ({ id: x.id, name: x.full_name || 'A colleague' }))}
          initial={docs}
          hearings={events
            .filter((x) => x.type === 'hearing' || x.type === 'filing')
            .slice(0, 30)
            .map((x) => ({ id: x.id, label: `${fmtDate(new Date(x.starts_at))}${x.purpose ? ` · ${x.purpose}` : ''}` }))}
          versions={docRes.versions}
        />
      ))}

      {tab === 'documents' && <section className="card" aria-labelledby="briefs-h">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 id="briefs-h" className="font-display text-lg font-bold">Briefs and written addresses</h2>
            <p className="text-sm text-muted">AI first drafts from this file, using only the authorities you give.</p>
          </div>
          {canDraft && !briefErr && <Link href={`/briefs/new?matter=${m.id}`} className="btn-primary">Draft a brief</Link>}
        </div>
        {briefErr ? (
          <p className="px-5 py-4 text-sm text-warn">Brief drafting isn&apos;t switched on yet. Run <span className="font-mono">008_briefs.sql</span> in Supabase, then reload.</p>
        ) : briefs.length === 0 ? (
          <p className="px-5 py-4 text-sm text-muted">No drafts yet.{canDraft ? ' Upload the key documents above first for a better draft.' : ''}</p>
        ) : (
          <ul className="divide-y divide-line">
            {briefs.map((b) => (
              <li key={b.id}>
                <Link href={`/briefs/${b.id}`} className="row-hover flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                  <span className="min-w-0">
                    <span className="block font-semibold">{b.title}</span>
                    <span className="block text-sm text-muted">{b.kind}, changed {fmtDate(new Date(b.updated_at))}</span>
                  </span>
                  {b.status !== 'draft' && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${b.status === 'failed' ? 'bg-hearing-soft text-hearing' : 'bg-primary-100 text-primary'}`}>{b.status === 'failed' ? 'Failed' : 'Writing'}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>}

      {tab === 'overview' && <section className="card">
        <div className="border-b border-line px-5 py-4">
          <h2 className="font-display text-xl font-bold tracking-tight">Proceedings</h2>
        </div>
        {events.length === 0 ? (
          <div className="px-5 py-8 text-sm text-muted">
            <p className="font-semibold text-ink">No dates yet</p>
            <p>Add the first hearing or filing deadline for this matter.</p>
          </div>
        ) : (
          <ol className="px-5 py-3">
            {events.map((e, i) => {
              const st = eventStatus(e, now);
              const d = new Date(e.starts_at);
              const nextOf = e.next_event_id ? events.find((x) => x.id === e.next_event_id) : null;
              return (
                <li key={e.id} className="grid grid-cols-[96px_20px_minmax(0,1fr)] gap-3 sm:grid-cols-[120px_20px_minmax(0,1fr)]">
                  <span className="tabular pt-3 text-sm text-muted">{fmtDate(d)}</span>
                  <span className="flex flex-col items-center">
                    <span className={`mt-4 h-3 w-3 rounded-full border-2 ${EVENT_TYPES[e.type].border} ${e.outcome || d < now ? EVENT_TYPES[e.type].dot : 'bg-white'}`} />
                    {i < events.length - 1 && <span className="w-0.5 flex-1 bg-line" />}
                  </span>
                  <div className="flex min-w-0 flex-col gap-0.5 pb-5 pt-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <TypeTag type={e.type} label={e.type_label} />
                      <Pill tone={st.tone}>{st.label}</Pill>
                    </div>
                    <Link href={`/events/${e.id}`} className="font-semibold hover:underline">{e.purpose || e.title}</Link>
                    <span className="text-sm text-muted">{[fmtTime(d), [e.court, e.courtroom].filter(Boolean).join(', '), name(e.lawyer_id)].filter(Boolean).join(' · ')}</span>
                    {e.outcome_note && <p className="whitespace-pre-wrap text-sm">{e.outcome_note}</p>}
                    {nextOf && <span className="text-sm text-accent-ink">Next date: {fmtDateLong(new Date(nextOf.starts_at))}{nextOf.purpose ? ` for ${nextOf.purpose.toLowerCase()}` : ''}</span>}
                    {st.label === 'Awaiting outcome' && <Link href={`/events/${e.id}/outcome`} className="text-sm font-semibold text-primary hover:underline">Record outcome</Link>}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>}
    </>
  );
}

function Needs010({ what }: { what: string }) {
  return (
    <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
      {what} isn&apos;t switched on yet. Run <span className="font-mono">010_tasks_invoices_reports.sql</span> in Supabase, then reload.
    </p>
  );
}

function buildHistory(x: {
  events: DiaryEvent[];
  notes: { id: string; body: string; created_by: string | null; created_at: string }[];
  docs: Doc[];
  tasks: Task[];
  invoices: Invoice[];
  briefs: { id: string; title: string; kind: string; created_at: string }[];
  me: string;
  canDeleteAll: boolean;
  name: (id: string | null) => string | undefined;
}): Moment[] {
  const out: Moment[] = [];
  const now = new Date();
  for (const e of x.events) {
    if (new Date(e.starts_at) > now && !e.outcome) {
      out.push({ at: e.created_at, kind: 'Date fixed', title: `${e.purpose || typeName(e)} on ${fmtDateLong(new Date(e.starts_at))}`, href: `/events/${e.id}` });
      continue;
    }
    out.push({
      at: e.starts_at,
      kind: typeName(e),
      title: e.purpose || e.title,
      detail: [e.outcome ? (OUTCOME_TEXT[e.outcome] ?? e.outcome) : null, e.outcome_note].filter(Boolean).join(': ') || null,
      href: `/events/${e.id}`,
    });
  }
  for (const n of x.notes) out.push({ at: n.created_at, kind: 'Note', title: x.name(n.created_by) ?? 'A colleague', detail: n.body, noteId: n.id, canDelete: n.created_by === x.me || x.canDeleteAll });
  for (const d of x.docs) out.push({ at: d.created_at, kind: (d.version ?? 1) > 1 ? `Document, version ${d.version}` : 'Document', title: d.name, detail: `Uploaded by ${x.name(d.uploaded_by) ?? 'a colleague'}` });
  for (const t of x.tasks) {
    out.push({ at: t.created_at, kind: 'Task added', title: t.title, detail: t.assignee_id ? `For ${x.name(t.assignee_id) ?? 'a colleague'}${t.due_on ? `, due ${fmtDay(t.due_on)}` : ''}` : null });
    if (t.done && t.done_at) out.push({ at: t.done_at, kind: 'Task done', title: t.title, detail: `By ${x.name(t.done_by) ?? 'a colleague'}` });
  }
  for (const i of x.invoices) {
    out.push({ at: i.created_at, kind: 'Invoice', title: `${i.number} for ${naira(i.total_kobo)}`, href: `/invoices/${i.id}` });
    if (i.status === 'paid' && i.paid_on) out.push({ at: `${i.paid_on}T12:00:00+01:00`, kind: 'Paid', title: `${i.number} paid`, href: `/invoices/${i.id}` });
  }
  for (const b of x.briefs) out.push({ at: b.created_at, kind: 'Brief', title: b.title, detail: b.kind, href: `/briefs/${b.id}` });
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

const OUTCOME_TEXT: Record<string, string> = {
  adjourned: 'Adjourned', reserved: 'Ruling or judgment reserved', judgment: 'Judgment delivered', struck_out: 'Struck out',
  settled: 'Settled out of court', held: 'Held', other: 'Outcome recorded',
};

function History({ moments, matterId, notesReady }: { moments: Moment[]; matterId: string; notesReady: boolean }) {
  return (
    <section className="card overflow-hidden" aria-labelledby="history-h">
      <div className="border-b border-line px-5 py-4">
        <h2 id="history-h" className="font-display text-xl font-bold tracking-tight">Case history</h2>
        <p className="text-sm text-muted">Hearings, notes, documents, tasks and invoices on this file, newest first.</p>
      </div>
      {notesReady ? <NoteForm matterId={matterId} /> : <div className="p-5"><Needs010 what="Case notes" /></div>}
      {moments.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted">Nothing on this file yet.</p>
      ) : (
        <ol className="px-5 py-3">
          {moments.map((m, i) => (
            <li key={`${m.kind}-${m.at}-${i}`} className="grid grid-cols-[96px_16px_minmax(0,1fr)] gap-3 sm:grid-cols-[120px_16px_minmax(0,1fr)]">
              <span className="tabular pt-2.5 text-sm text-muted">{fmtDate(new Date(m.at))}</span>
              <span className="flex flex-col items-center">
                <span className={`mt-3.5 h-2.5 w-2.5 rounded-full ${m.kind === 'Note' ? 'bg-accent' : m.kind.startsWith('Task') ? 'bg-filing' : m.kind === 'Invoice' || m.kind === 'Paid' ? 'bg-client' : 'bg-primary-400'}`} />
                {i < moments.length - 1 && <span className="w-0.5 flex-1 bg-line" />}
              </span>
              <div className="min-w-0 pb-4 pt-2">
                <span className="label-caps text-primary-600">{m.kind}</span>
                {m.href ? <Link href={m.href} className="block font-semibold hover:underline">{m.title}</Link> : <span className="block font-semibold">{m.title}</span>}
                {m.detail && <p className="whitespace-pre-wrap text-sm text-muted">{m.detail}</p>}
                {m.noteId && m.canDelete && <DeleteNote id={m.noteId} />}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
