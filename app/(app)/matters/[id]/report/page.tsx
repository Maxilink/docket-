import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireMember, getStaff } from '@/lib/session';
import { EVENT_SELECT } from '@/components/EventBits';
import PrintButton from '@/components/PrintButton';
import { OUTCOME_LABEL, practiceLabel, typeName } from '@/lib/constants';
import { TASK_COLUMNS } from '@/lib/tasks';
import { fmtDate, fmtDay, fmtTime, todayYmd } from '@/lib/time';
import type { DiaryEvent, Matter, Task } from '@/lib/types';

export const metadata = { title: 'Case report' };
export const dynamic = 'force-dynamic';

/** A one-file summary of a matter, laid out for printing or "Save as PDF". */
export default async function MatterReport(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { supabase, firm } = await requireMember();
  const [{ data }, staff, { data: evData }, taskRes, noteRes] = await Promise.all([
    supabase.from('matters').select('*').eq('id', id).maybeSingle(),
    getStaff(supabase),
    supabase.from('events').select(EVENT_SELECT).eq('matter_id', id).order('starts_at', { ascending: true }),
    supabase.from('tasks').select(TASK_COLUMNS).eq('matter_id', id).eq('done', false).order('due_on', { ascending: true, nullsFirst: false }),
    supabase.from('matter_notes').select('body, created_by, created_at').eq('matter_id', id).order('created_at', { ascending: false }).limit(15),
  ]);
  if (!data) notFound();
  const m = data as Matter;
  const events = (evData ?? []) as unknown as DiaryEvent[];
  const tasks = (taskRes.data ?? []) as unknown as Task[];
  const notes = (noteRes.data ?? []) as unknown as { body: string; created_by: string | null; created_at: string }[];
  const name = (pid: string | null) => staff.find((s) => s.id === pid)?.full_name;
  const now = new Date();
  const next = events.find((e) => new Date(e.starts_at) >= now);
  const today = todayYmd();

  const facts: [string, string | null | undefined][] = [
    ['Suit number', m.suit_number],
    ['Practice area', practiceLabel(m.practice_area)],
    ['Court', [m.court, m.courtroom].filter(Boolean).join(', ')],
    ['Judge', m.judge],
    ['Lead counsel', name(m.lead_lawyer_id)],
    ['Client', m.client_name],
    ['Opposing counsel', m.opposing_counsel],
    ['Status', m.status === 'active' ? 'Active' : 'Closed'],
    ['Next date', next ? `${fmtDate(new Date(next.starts_at))}, ${fmtTime(new Date(next.starts_at))}${next.purpose ? `, ${next.purpose}` : ''}` : 'None fixed'],
  ];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 print:max-w-none print:gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/matters/${m.id}`} className="text-sm text-muted hover:underline">← Back to the matter</Link>
        <PrintButton label="Print or save as PDF" />
      </div>

      <header className="border-b-2 border-primary pb-4">
        <p className="text-sm font-semibold text-primary-600">{firm.name} · Case report · {fmtDay(today)}</p>
        <h1 className="font-display text-3xl font-bold tracking-tight">{m.title}</h1>
        {m.description && <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{m.description}</p>}
      </header>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="font-medium">{v || '—'}</dd>
          </div>
        ))}
      </dl>

      <section>
        <h2 className="mb-2 font-display text-lg font-bold">Proceedings</h2>
        {events.length === 0 ? <p className="text-sm text-muted">No dates recorded.</p> : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-ink/30">
                <th className="py-1.5 pr-3 font-semibold">Date</th>
                <th className="py-1.5 pr-3 font-semibold">For</th>
                <th className="py-1.5 pr-3 font-semibold">Counsel</th>
                <th className="py-1.5 font-semibold">Outcome</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id} className="break-inside-avoid border-b border-line align-top">
                  <td className="tabular whitespace-nowrap py-1.5 pr-3">{fmtDate(new Date(e.starts_at))}</td>
                  <td className="py-1.5 pr-3">{e.purpose || typeName(e)}</td>
                  <td className="py-1.5 pr-3">{name(e.lawyer_id) || '—'}</td>
                  <td className="py-1.5">
                    {e.outcome ? OUTCOME_LABEL[e.outcome] : new Date(e.starts_at) > now ? 'Upcoming' : 'Not recorded'}
                    {e.outcome_note && <div className="whitespace-pre-wrap text-muted">{e.outcome_note}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {tasks.length > 0 && (
        <section className="break-inside-avoid">
          <h2 className="mb-2 font-display text-lg font-bold">Open tasks</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {tasks.map((t) => (
              <li key={t.id}>{t.title}{t.assignee_id ? `, ${name(t.assignee_id) ?? 'a colleague'}` : ''}{t.due_on ? `, due ${fmtDay(t.due_on)}` : ''}</li>
            ))}
          </ul>
        </section>
      )}

      {notes.length > 0 && (
        <section>
          <h2 className="mb-2 font-display text-lg font-bold">Recent notes</h2>
          <ul className="space-y-2 text-sm">
            {notes.map((n, i) => (
              <li key={i} className="break-inside-avoid">
                <span className="text-xs text-muted">{fmtDate(new Date(n.created_at))} · {name(n.created_by) ?? 'A colleague'}</span>
                <p className="whitespace-pre-wrap">{n.body}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="border-t border-line pt-3 text-xs text-muted">Prepared from C-Diary. Confidential: for the firm and its client only.</p>
    </div>
  );
}
