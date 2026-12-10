'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { CHARGE_COLUMNS } from '@/lib/tasks';
import { naira } from '@/lib/billing';
import { fmtDay } from '@/lib/time';
import DateInput from '@/components/DateInput';
import { INVOICE_STATUS } from '@/lib/constants';
import type { Charge, Invoice } from '@/lib/types';

interface Props {
  matterId: string;
  clientName: string | null;
  today: string;
  initial: Charge[];
  invoices: Invoice[];
}


/** "25,000" or "25000.50" → kobo. */
const toKobo = (s: string) => {
  const n = Number(s.replace(/[₦,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
};

export default function ChargesPanel({ matterId, clientName, today, initial, invoices }: Props) {
  const router = useRouter();
  const [charges, setCharges] = useState<Charge[]>(initial);
  const [form, setForm] = useState({ kind: 'fee', description: '', amount: '', on: today });
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [bill, setBill] = useState({ to: clientName ?? '', due: '', notes: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);

  const open = charges.filter((c) => !c.invoice_id);
  const chosen = open.filter((c) => picked[c.id]);
  const chosenTotal = chosen.reduce((s, c) => s + c.amount_kobo, 0);
  const unbilled = open.reduce((s, c) => s + c.amount_kobo, 0);
  const outstanding = invoices.filter((i) => i.status === 'unpaid').reduce((s, i) => s + i.total_kobo, 0);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const amount_kobo = toKobo(form.amount);
    if (!form.description.trim()) return setError('Describe the fee or expense, for example "Appearance fee, 12 Dec".');
    if (!amount_kobo) return setError('Enter the amount in naira, for example 50000.');
    setSaving(true);
    setError('');
    const supabase = createClient();
    const { data, error: err } = await supabase
      .from('matter_charges')
      .insert({ matter_id: matterId, kind: form.kind, description: form.description.trim().slice(0, 300), amount_kobo, charged_on: form.on || today })
      .select(CHARGE_COLUMNS)
      .single();
    setSaving(false);
    if (err || !data) return setError(`Couldn't add it. ${err && /relation|does not exist/i.test(err.message) ? 'Run update 010 in Supabase first.' : err?.message ?? ''}`);
    setCharges((list) => [data as unknown as Charge, ...list]);
    setPicked((p) => ({ ...p, [(data as unknown as Charge).id]: true }));
    setForm((f) => ({ ...f, description: '', amount: '' }));
  }

  async function remove(c: Charge) {
    const before = charges;
    setCharges((list) => list.filter((x) => x.id !== c.id));
    const supabase = createClient();
    const { error: err } = await supabase.from('matter_charges').delete().eq('id', c.id);
    if (err) { setCharges(before); setError('Couldn\'t delete that item.'); }
  }

  async function createInvoice() {
    if (!chosen.length) return setError('Tick the fees and expenses to put on the invoice.');
    setCreating(true);
    setError('');
    const supabase = createClient();
    const { data, error: err } = await supabase.rpc('create_invoice', {
      p_matter: matterId,
      p_charges: chosen.map((c) => c.id),
      p_bill_to: bill.to,
      p_due: bill.due || null,
      p_notes: bill.notes,
    });
    setCreating(false);
    if (err || !data) return setError(err?.message.replace(/^.*?ERROR:\s*/i, '') ?? 'Couldn\'t create the invoice.');
    router.push(`/invoices/${data as string}`);
  }

  return (
    <section aria-label="Fees and invoices" className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight">Fees and invoices</h2>
          <p className="text-sm text-muted">
            Not yet invoiced {naira(unbilled)} · Outstanding {naira(outstanding)}
          </p>
        </div>
        <Link href="/invoices" className="btn-ghost">All invoices</Link>
      </div>

      <form onSubmit={add} className="flex flex-wrap items-end gap-3 border-b border-line bg-primary-50/50 px-5 py-4">
        <label className="field w-36" htmlFor="ch-kind">Type
          <select id="ch-kind" className="input bg-white" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="fee">Fee</option>
            <option value="expense">Expense</option>
          </select>
        </label>
        <label className="field min-w-[220px] flex-[2_1_240px]" htmlFor="ch-desc">Description
          <input id="ch-desc" className="input bg-white" value={form.description} maxLength={300} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder={form.kind === 'fee' ? 'e.g. Appearance fee, 12 Dec' : 'e.g. Filing fees, CTC of ruling, transport'} />
        </label>
        <label className="field w-40" htmlFor="ch-amt">Amount (₦)
          <input id="ch-amt" className="input bg-white tabular" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="50,000" />
        </label>
        <label className="field w-44" htmlFor="ch-on">Date
          <DateInput id="ch-on" value={form.on} onChange={(v) => setForm({ ...form, on: v })} />
        </label>
        <button className="btn-primary" disabled={saving}>{saving ? 'Adding…' : 'Add'}</button>
      </form>

      {error && <p role="alert" className="mx-5 mt-4 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{error}</p>}

      {open.length > 0 && (
        <>
          <ul className="divide-y divide-line">
            {open.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-5 py-3">
                <input type="checkbox" id={`ch-${c.id}`} checked={!!picked[c.id]} onChange={() => setPicked((p) => ({ ...p, [c.id]: !p[c.id] }))} className="h-5 w-5 shrink-0 accent-primary" aria-label={`Put ${c.description} on the invoice`} />
                <label htmlFor={`ch-${c.id}`} className="min-w-0 flex-1 cursor-pointer">
                  <span className="block font-medium">{c.description}</span>
                  <span className="text-[13px] text-muted">{c.kind === 'fee' ? 'Fee' : 'Expense'} · {fmtDay(c.charged_on)}</span>
                </label>
                <span className="tabular font-semibold">{naira(c.amount_kobo)}</span>
                <button type="button" aria-label={`Delete ${c.description}`} onClick={() => remove(c)} className="grid h-8 w-8 place-items-center rounded-lg text-muted opacity-60 hover:bg-hearing-soft hover:text-hearing hover:opacity-100">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end gap-3 border-t border-line bg-accent-soft/40 px-5 py-4">
            <label className="field min-w-[200px] flex-1" htmlFor="inv-to">Bill to
              <input id="inv-to" className="input bg-white" value={bill.to} onChange={(e) => setBill({ ...bill, to: e.target.value })} placeholder="Client name and address" />
            </label>
            <label className="field w-44" htmlFor="inv-due">Payment due
              <DateInput id="inv-due" value={bill.due} onChange={(v) => setBill({ ...bill, due: v })} placeholder="On receipt" min={today} />
            </label>
            <label className="field min-w-[200px] flex-1" htmlFor="inv-notes">Note on the invoice
              <input id="inv-notes" className="input bg-white" value={bill.notes} maxLength={2000} onChange={(e) => setBill({ ...bill, notes: e.target.value })} placeholder="Optional" />
            </label>
            <button type="button" className="btn-accent" disabled={creating || !chosen.length} onClick={createInvoice}>
              {creating ? 'Creating…' : chosen.length ? `Create invoice for ${naira(chosenTotal)}` : 'Tick items to invoice'}
            </button>
          </div>
        </>
      )}

      {invoices.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {invoices.map((i) => (
            <li key={i.id}>
              <Link href={`/invoices/${i.id}`} className="row-hover flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <span>
                  <span className="font-mono font-semibold">{i.number}</span>
                  <span className="text-sm text-muted"> · {fmtDay(i.issued_on)}{i.due_on ? ` · due ${fmtDay(i.due_on)}` : ''}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="tabular font-semibold">{naira(i.total_kobo)}</span>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${INVOICE_STATUS[i.status].cls}`}>{INVOICE_STATUS[i.status].label}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {open.length === 0 && invoices.length === 0 && (
        <p className="px-5 py-6 text-sm text-muted">Record professional fees and out-of-pocket expenses as they arise, then put them on an invoice.</p>
      )}
    </section>
  );
}
