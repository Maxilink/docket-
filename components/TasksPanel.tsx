'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { TASK_WITH_MATTER } from '@/lib/tasks';
import { PRIORITY } from '@/lib/constants';
import { fmtDay } from '@/lib/time';
import DateInput from '@/components/DateInput';
import type { Task } from '@/lib/types';

interface Props {
  initial: Task[];
  staff: { id: string; name: string }[];
  me: string;
  today: string;
  /** On a matter page, new tasks belong to this matter. */
  matterId?: string;
  /** On the Tasks page, people can pick the matter. */
  matters?: { id: string; title: string }[];
  showMatter?: boolean;
  canDeleteAll: boolean;
  title?: string;
}

const order = (t: Task) => `${t.done ? 1 : 0}-${t.due_on ?? '9999'}-${t.priority === 'high' ? 0 : t.priority === 'normal' ? 1 : 2}`;

export default function TasksPanel({ initial, staff, me, today, matterId, matters, showMatter = false, canDeleteAll, title = 'Tasks' }: Props) {
  const [tasks, setTasks] = useState<Task[]>(initial);
  const [form, setForm] = useState({ title: '', assignee: me, due: '', priority: 'normal', matter: matterId ?? '' });
  const [showDone, setShowDone] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const who = (id: string | null) => (id ? staff.find((s) => s.id === id)?.name ?? 'A colleague' : 'Unassigned');
  const open = useMemo(() => tasks.filter((t) => !t.done).sort((a, b) => order(a).localeCompare(order(b))), [tasks]);
  const done = useMemo(() => tasks.filter((t) => t.done).sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? '')), [tasks]);
  const overdue = open.filter((t) => t.due_on && t.due_on < today).length;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    setError('');
    const supabase = createClient();
    const { data, error: err } = await supabase
      .from('tasks')
      .insert({
        title: form.title.trim().slice(0, 200),
        assignee_id: form.assignee || null,
        due_on: form.due || null,
        priority: form.priority,
        matter_id: (matterId ?? form.matter) || null,
      })
      .select(TASK_WITH_MATTER)
      .single();
    setSaving(false);
    if (err || !data) return setError(`Couldn't add the task. ${err && /relation|does not exist/i.test(err.message) ? 'Run update 010 in Supabase first.' : err?.message ?? ''}`);
    setTasks((list) => [data as unknown as Task, ...list]);
    setForm((f) => ({ ...f, title: '', due: '' }));
  }

  async function toggle(t: Task) {
    const next = !t.done;
    setTasks((list) => list.map((x) => (x.id === t.id ? { ...x, done: next, done_by: next ? me : null, done_at: next ? new Date().toISOString() : null } : x)));
    const supabase = createClient();
    const { error: err } = await supabase.from('tasks').update({ done: next }).eq('id', t.id);
    if (err) {
      setTasks((list) => list.map((x) => (x.id === t.id ? t : x)));
      setError('That change didn\'t save. Check your connection and try again.');
    }
  }

  async function remove(t: Task) {
    const before = tasks;
    setTasks((list) => list.filter((x) => x.id !== t.id));
    const supabase = createClient();
    const { error: err } = await supabase.from('tasks').delete().eq('id', t.id);
    if (err) { setTasks(before); setError('Couldn\'t delete that task.'); }
  }

  const row = (t: Task) => {
    const late = !t.done && t.due_on && t.due_on < today;
    const dueToday = !t.done && t.due_on === today;
    return (
      <li key={t.id} className={`flex items-start gap-3 px-5 py-3 ${t.done ? 'opacity-70' : ''}`}>
        <input type="checkbox" id={`task-${t.id}`} checked={t.done} onChange={() => toggle(t)} className="mt-1 h-5 w-5 shrink-0 accent-primary" />
        <div className="min-w-0 flex-1">
          <label htmlFor={`task-${t.id}`} className={`block cursor-pointer font-medium ${t.done ? 'text-muted line-through' : 'text-ink'}`}>{t.title}</label>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
            {!t.done && t.priority !== 'normal' && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${PRIORITY[t.priority].cls}`}>{PRIORITY[t.priority].label}</span>}
            <span>{who(t.assignee_id)}</span>
            {t.due_on && (
              <span className={late ? 'font-semibold text-hearing' : dueToday ? 'font-semibold text-filing' : ''}>
                · {late ? 'Overdue, was due' : dueToday ? 'Due today' : 'Due'} {dueToday ? '' : fmtDay(t.due_on)}
              </span>
            )}
            {t.done && t.done_at && <span>· Done by {who(t.done_by)}</span>}
            {showMatter && t.matter && (
              <Link href={`/matters/${t.matter.id}`} className="font-semibold text-primary-600 hover:underline">· {t.matter.title}</Link>
            )}
          </div>
        </div>
        {(t.created_by === me || canDeleteAll) && (
          <button type="button" aria-label={`Delete ${t.title}`} onClick={() => remove(t)} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted opacity-60 transition hover:bg-hearing-soft hover:text-hearing hover:opacity-100">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        )}
      </li>
    );
  };

  return (
    <section aria-label={title} className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight">{title}</h2>
          <p className="text-sm text-muted">
            {open.length ? `${open.length} open` : 'Nothing open'}
            {overdue ? <span className="font-semibold text-hearing"> · {overdue} overdue</span> : null}
          </p>
        </div>
      </div>

      <form onSubmit={add} className="flex flex-wrap items-end gap-3 border-b border-line bg-primary-50/50 px-5 py-4">
        <label className="field w-full" htmlFor={`task-title-${matterId ?? 'all'}`}>New task
          <input id={`task-title-${matterId ?? 'all'}`} className="input bg-white" value={form.title} maxLength={200} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. File reply to counter-affidavit, get CTC of the ruling" />
        </label>
        {!matterId && matters && (
          <label className="field min-w-[150px] flex-1" htmlFor="task-matter">Matter
            <select id="task-matter" className="input bg-white" value={form.matter} onChange={(e) => setForm({ ...form, matter: e.target.value })}>
              <option value="">No matter (general)</option>
              {matters.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
          </label>
        )}
        <label className="field min-w-[150px] flex-1" htmlFor={`task-who-${matterId ?? 'all'}`}>For
          <select id={`task-who-${matterId ?? 'all'}`} className="input bg-white" value={form.assignee} onChange={(e) => setForm({ ...form, assignee: e.target.value })}>
            <option value="">Unassigned</option>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.id === me ? `${s.name} (me)` : s.name}</option>)}
          </select>
        </label>
        <label className="field min-w-[150px] flex-1" htmlFor={`task-due-${matterId ?? 'all'}`}>Due
          <DateInput id={`task-due-${matterId ?? 'all'}`} value={form.due} onChange={(v) => setForm({ ...form, due: v })} placeholder="No due date" />
        </label>
        <label className="field min-w-[150px] flex-1" htmlFor={`task-pri-${matterId ?? 'all'}`}>Priority
          <select id={`task-pri-${matterId ?? 'all'}`} className="input bg-white" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
            <option value="high">High</option>
            <option value="normal">Normal</option>
            <option value="low">Low</option>
          </select>
        </label>
        <button className="btn-primary" disabled={saving || !form.title.trim()}>{saving ? 'Adding…' : 'Add task'}</button>
      </form>

      {error && <p role="alert" className="mx-5 mt-4 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{error}</p>}

      {open.length === 0 && done.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted">No tasks yet. Add what needs doing on this file and who is doing it.</p>
      ) : (
        <ul className="divide-y divide-line">{open.map(row)}</ul>
      )}
      {done.length > 0 && (
        <div className="border-t border-line">
          <button type="button" className="w-full px-5 py-3 text-left text-sm font-semibold text-primary-600 hover:bg-primary-50" onClick={() => setShowDone((s) => !s)} aria-expanded={showDone}>
            {showDone ? 'Hide' : 'Show'} {done.length} completed
          </button>
          {showDone && <ul className="divide-y divide-line">{done.slice(0, 50).map(row)}</ul>}
        </div>
      )}
    </section>
  );
}
