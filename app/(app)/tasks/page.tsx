import Link from 'next/link';
import { requireMember, getStaff } from '@/lib/session';
import TasksPanel from '@/components/TasksPanel';
import { canArchive } from '@/lib/constants';
import { TASK_WITH_MATTER, needs010 } from '@/lib/tasks';
import { todayYmd } from '@/lib/time';
import type { Task } from '@/lib/types';

export const metadata = { title: 'Tasks' };
export const dynamic = 'force-dynamic';

export default async function TasksPage(props: { searchParams: Promise<{ scope?: string }> }) {
  const sp = await props.searchParams;
  const { supabase, profile } = await requireMember();
  const mine = sp.scope !== 'all';
  let q = supabase.from('tasks').select(TASK_WITH_MATTER).order('created_at', { ascending: false }).limit(400);
  if (mine) q = q.eq('assignee_id', profile.id);
  const [res, staff, { data: matterData }] = await Promise.all([
    q,
    getStaff(supabase),
    supabase.from('matters').select('id, title').eq('status', 'active').order('title').limit(500),
  ]);

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Tasks</h1>
          <p className="text-sm text-muted">What needs doing, who is doing it and by when.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Whose tasks" className="flex overflow-hidden rounded-lg border border-line bg-white">
            <Link href="/tasks" aria-current={mine ? 'true' : undefined} className={`px-4 py-2.5 text-sm ${mine ? 'bg-primary font-medium text-white' : 'text-muted'}`}>Mine</Link>
            <Link href="/tasks?scope=all" aria-current={!mine ? 'true' : undefined} className={`px-4 py-2.5 text-sm ${!mine ? 'bg-primary font-medium text-white' : 'text-muted'}`}>Whole firm</Link>
          </div>
          <a href={`/api/export/tasks${mine ? '' : '?scope=all'}`} className="btn-ghost">Export to Excel</a>
        </div>
      </header>

      {res.error ? (
        <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          {needs010(res.error.message) ? <>Tasks aren&apos;t switched on yet. Run <span className="font-mono">010_tasks_invoices_reports.sql</span> in Supabase, then reload.</> : res.error.message}
        </p>
      ) : (
        <TasksPanel
          initial={(res.data ?? []) as unknown as Task[]}
          staff={staff.map((x) => ({ id: x.id, name: x.full_name || 'A colleague' }))}
          me={profile.id}
          today={todayYmd()}
          matters={(matterData ?? []) as unknown as { id: string; title: string }[]}
          showMatter
          canDeleteAll={canArchive(profile.role)}
          title={mine ? 'My tasks' : 'All tasks'}
        />
      )}
    </>
  );
}
