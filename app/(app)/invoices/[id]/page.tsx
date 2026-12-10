import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requireMember } from '@/lib/session';
import { canBill, INVOICE_STATUS } from '@/lib/constants';
import { INVOICE_COLUMNS } from '@/lib/tasks';
import { naira } from '@/lib/billing';
import { fmtDay, todayYmd } from '@/lib/time';
import InvoiceActions from './InvoiceActions';
import type { Invoice } from '@/lib/types';

export const metadata = { title: 'Invoice' };
export const dynamic = 'force-dynamic';

type Line = { kind: 'fee' | 'expense'; description: string; amount_kobo: number; charged_on: string };

export default async function InvoicePage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { supabase, profile, firm } = await requireMember();
  if (!canBill(profile.role)) redirect('/today');
  const [{ data }, { data: firmRow }] = await Promise.all([
    supabase.from('invoices').select(`${INVOICE_COLUMNS}, items, matter:matters(id, title, suit_number, client_name)`).eq('id', id).maybeSingle(),
    supabase.from('firms').select('name, invoice_address, invoice_payment_details, invoice_footer').eq('id', firm.id).maybeSingle(),
  ]);
  if (!data) notFound();
  const inv = data as unknown as Invoice & { items: Line[] };
  const f = (firmRow ?? {}) as unknown as { name?: string; invoice_address?: string | null; invoice_payment_details?: string | null; invoice_footer?: string | null };
  const lines = inv.items ?? [];
  const fees = lines.filter((l) => l.kind === 'fee');
  const expenses = lines.filter((l) => l.kind === 'expense');
  const sum = (ls: Line[]) => ls.reduce((s, l) => s + l.amount_kobo, 0);
  const st = INVOICE_STATUS[inv.status];

  const table = (title: string, ls: Line[]) =>
    ls.length > 0 && (
      <>
        <tr><td colSpan={3} className="pb-1 pt-4 text-xs font-bold uppercase tracking-wide text-primary-600">{title}</td></tr>
        {ls.map((l, i) => (
          <tr key={`${title}-${i}`} className="border-b border-line align-top">
            <td className="tabular whitespace-nowrap py-2 pr-4 text-muted">{fmtDay(l.charged_on)}</td>
            <td className="py-2 pr-4">{l.description}</td>
            <td className="tabular py-2 text-right">{naira(l.amount_kobo)}</td>
          </tr>
        ))}
      </>
    );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={inv.matter ? `/matters/${inv.matter.id}?tab=fees` : '/invoices'} className="text-sm text-muted hover:underline">← Back to the matter</Link>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${st.cls}`}>{st.label}{inv.status === 'paid' && inv.paid_on ? `, ${fmtDay(inv.paid_on)}` : ''}</span>
      </div>
      <InvoiceActions id={inv.id} status={inv.status} today={todayYmd()} />

      <article className="card relative flex flex-col gap-6 p-8 print:border-0 print:p-0 print:shadow-none">
        {inv.status !== 'unpaid' && (
          <span aria-hidden="true" className={`pointer-events-none absolute right-8 top-24 rotate-[-12deg] rounded-lg border-4 px-4 py-1 font-display text-3xl font-bold uppercase opacity-25 ${inv.status === 'paid' ? 'border-accent-ink text-accent-ink' : 'border-hearing text-hearing'}`}>
            {inv.status === 'paid' ? 'Paid' : 'Void'}
          </span>
        )}
        <header className="flex flex-wrap items-start justify-between gap-6 border-b-2 border-primary pb-5">
          <div>
            <p className="font-display text-2xl font-bold text-primary">{f.name ?? firm.name}</p>
            {f.invoice_address && <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{f.invoice_address}</p>}
          </div>
          <div className="text-right">
            <p className="font-display text-3xl font-bold tracking-tight">Invoice</p>
            <p className="font-mono text-lg">{inv.number}</p>
          </div>
        </header>

        <div className="flex flex-wrap justify-between gap-6 text-sm">
          <div>
            <p className="text-xs text-muted">Bill to</p>
            <p className="whitespace-pre-wrap font-semibold">{inv.bill_to || inv.matter?.client_name || '—'}</p>
          </div>
          <div>
            <p className="text-xs text-muted">Matter</p>
            <p className="font-semibold">{inv.matter?.title}</p>
            {inv.matter?.suit_number && <p className="font-mono text-primary-600">{inv.matter.suit_number}</p>}
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1">
            <dt className="text-muted">Issued</dt><dd className="text-right font-medium">{fmtDay(inv.issued_on)}</dd>
            <dt className="text-muted">Due</dt><dd className="text-right font-medium">{inv.due_on ? fmtDay(inv.due_on) : 'On receipt'}</dd>
          </dl>
        </div>

        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-ink/30">
              <th className="py-2 pr-4 font-semibold">Date</th>
              <th className="py-2 pr-4 font-semibold">Description</th>
              <th className="py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {table('Professional fees', fees)}
            {table('Expenses', expenses)}
          </tbody>
          <tfoot>
            {fees.length > 0 && expenses.length > 0 && (
              <>
                <tr><td colSpan={2} className="pt-4 text-right text-muted">Fees</td><td className="tabular pt-4 text-right">{naira(sum(fees))}</td></tr>
                <tr><td colSpan={2} className="text-right text-muted">Expenses</td><td className="tabular text-right">{naira(sum(expenses))}</td></tr>
              </>
            )}
            <tr className="text-lg">
              <td colSpan={2} className="pt-3 text-right font-bold">Total due</td>
              <td className="tabular pt-3 text-right font-display font-bold text-primary">{naira(inv.total_kobo)}</td>
            </tr>
          </tfoot>
        </table>

        {inv.notes && <p className="whitespace-pre-wrap text-sm">{inv.notes}</p>}
        {f.invoice_payment_details && (
          <div className="rounded-xl bg-primary-50 p-4 text-sm print:border print:border-line print:bg-white">
            <p className="mb-1 font-semibold">How to pay</p>
            <p className="whitespace-pre-wrap">{f.invoice_payment_details}</p>
            <p className="mt-2 text-muted">Please quote {inv.number} as the payment reference.</p>
          </div>
        )}
        {f.invoice_footer && <p className="border-t border-line pt-4 text-center text-sm text-muted">{f.invoice_footer}</p>}
      </article>
    </div>
  );
}
