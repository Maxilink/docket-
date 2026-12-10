import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireMember } from '@/lib/session';
import { Empty } from '@/components/EventBits';
import { canBill, INVOICE_STATUS } from '@/lib/constants';
import { INVOICE_COLUMNS, needs010 } from '@/lib/tasks';
import { naira } from '@/lib/billing';
import { fmtDay, todayYmd } from '@/lib/time';
import InvoiceSettings from './InvoiceSettings';
import type { Invoice } from '@/lib/types';

export const metadata = { title: 'Invoices' };
export const dynamic = 'force-dynamic';

const FILTERS = [
  { id: 'unpaid', label: 'Unpaid' },
  { id: 'paid', label: 'Paid' },
  { id: 'all', label: 'All' },
] as const;

export default async function InvoicesPage(props: { searchParams: Promise<{ status?: string }> }) {
  const sp = await props.searchParams;
  const { supabase, profile, firm } = await requireMember();
  if (!canBill(profile.role)) redirect('/today');
  const filter = FILTERS.some((f) => f.id === sp.status) ? sp.status! : 'unpaid';
  let q = supabase.from('invoices').select(`${INVOICE_COLUMNS}, matter:matters(id, title, suit_number, client_name)`).order('issued_on', { ascending: false }).order('number', { ascending: false }).limit(500);
  if (filter !== 'all') q = q.eq('status', filter);
  const [res, { data: all }, { data: firmRow }] = await Promise.all([
    q,
    supabase.from('invoices').select('status, total_kobo, due_on, paid_on'),
    supabase.from('firms').select('invoice_address, invoice_payment_details, invoice_footer').eq('id', firm.id).maybeSingle(),
  ]);

  if (res.error) {
    return (
      <>
        <h1 className="font-display text-3xl font-bold tracking-tight">Invoices</h1>
        <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          {needs010(res.error.message) ? <>Invoices aren&apos;t switched on yet. Run <span className="font-mono">010_tasks_invoices_reports.sql</span> in Supabase, then reload.</> : res.error.message}
        </p>
      </>
    );
  }

  const invoices = (res.data ?? []) as unknown as Invoice[];
  const today = todayYmd();
  const month = today.slice(0, 7);
  const totals = ((all ?? []) as unknown as { status: string; total_kobo: number; due_on: string | null; paid_on: string | null }[]).reduce(
    (t, i) => {
      if (i.status === 'unpaid') {
        t.outstanding += i.total_kobo;
        if (i.due_on && i.due_on < today) t.overdue += i.total_kobo;
      }
      if (i.status === 'paid' && i.paid_on?.startsWith(month)) t.paidMonth += i.total_kobo;
      return t;
    },
    { outstanding: 0, overdue: 0, paidMonth: 0 },
  );
  const f = (firmRow ?? {}) as unknown as { invoice_address?: string | null; invoice_payment_details?: string | null; invoice_footer?: string | null };

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Invoices</h1>
          <p className="text-sm text-muted">Create invoices from a matter&apos;s Fees and invoices tab.</p>
        </div>
        <a href="/api/export/invoices" className="btn-ghost">Export to Excel</a>
      </header>

      <section aria-label="Totals" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { n: totals.outstanding, label: 'Outstanding', cls: 'border-filing/25 bg-gradient-to-br from-[#F3DFAE] to-filing-soft text-filing' },
          { n: totals.overdue, label: 'Overdue', cls: 'border-hearing/25 bg-gradient-to-br from-[#F6D3DB] to-hearing-soft text-hearing' },
          { n: totals.paidMonth, label: 'Paid this month', cls: 'border-accent/40 bg-gradient-to-br from-[#B8EEF0] to-accent-soft text-accent-ink' },
        ].map((s) => (
          <div key={s.label} className={`card px-5 py-4 ${s.cls}`}>
            <div className="tabular font-display text-2xl font-bold">{naira(s.n)}</div>
            <div className="text-sm font-medium text-ink/80">{s.label}</div>
          </div>
        ))}
      </section>

      {profile.role === 'admin' && (
        <InvoiceSettings address={f.invoice_address ?? ''} payment={f.invoice_payment_details ?? ''} footer={f.invoice_footer ?? ''} />
      )}

      <div role="group" aria-label="Show" className="flex w-fit overflow-hidden rounded-lg border border-line bg-white">
        {FILTERS.map((x) => (
          <Link key={x.id} href={`/invoices?status=${x.id}`} aria-current={filter === x.id ? 'true' : undefined} className={`px-4 py-2.5 text-sm ${filter === x.id ? 'bg-primary font-medium text-white' : 'text-muted'}`}>{x.label}</Link>
        ))}
      </div>

      <section className="card overflow-hidden">
        {invoices.length === 0 ? (
          <Empty title={filter === 'unpaid' ? 'No unpaid invoices' : 'No invoices yet'}>
            <p>Open a matter, go to Fees and invoices, add fees and expenses, then create an invoice.</p>
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-primary-100 text-muted">
                <tr>
                  <th className="label-caps px-5 py-2.5 font-semibold">Invoice</th>
                  <th className="label-caps px-3 py-2.5 font-semibold">Matter</th>
                  <th className="label-caps px-3 py-2.5 font-semibold">Due</th>
                  <th className="label-caps px-3 py-2.5 text-right font-semibold">Amount</th>
                  <th className="label-caps px-5 py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {invoices.map((i) => {
                  const late = i.status === 'unpaid' && i.due_on && i.due_on < today;
                  return (
                    <tr key={i.id} className="row-hover">
                      <td className="px-5 py-3">
                        <Link href={`/invoices/${i.id}`} className="font-mono font-semibold hover:underline">{i.number}</Link>
                        <div className="text-[13px] text-muted">{fmtDay(i.issued_on)}</div>
                      </td>
                      <td className="px-3 py-3">
                        {i.matter ? <Link href={`/matters/${i.matter.id}?tab=fees`} className="hover:underline">{i.matter.title}</Link> : '—'}
                        <div className="text-[13px] text-muted">{i.bill_to || i.matter?.client_name}</div>
                      </td>
                      <td className={`tabular px-3 py-3 ${late ? 'font-semibold text-hearing' : 'text-muted'}`}>{i.due_on ? fmtDay(i.due_on) : 'On receipt'}{late ? ' · overdue' : ''}</td>
                      <td className="tabular px-3 py-3 text-right font-semibold">{naira(i.total_kobo)}</td>
                      <td className="px-5 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${INVOICE_STATUS[i.status].cls}`}>{INVOICE_STATUS[i.status].label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
