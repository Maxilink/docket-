'use client';
import { useState, useTransition } from 'react';
import { saveInvoiceSettings } from './actions';

export default function InvoiceSettings({ address, payment, footer }: { address: string; payment: string; footer: string }) {
  const [open, setOpen] = useState(!address && !payment);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  return (
    <section className="card overflow-hidden">
      <button type="button" className="flex w-full items-center justify-between px-5 py-4 text-left" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>
          <span className="block font-display text-lg font-bold">Details on your invoices</span>
          <span className="block text-sm text-muted">Firm address and how clients should pay</span>
        </span>
        <span className="text-sm font-semibold text-primary">{open ? 'Close' : 'Edit'}</span>
      </button>
      {open && (
        <form
          className="flex flex-col gap-4 border-t border-line px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            setMsg({});
            start(async () => {
              const r = await saveInvoiceSettings(fd);
              setMsg(r.error ? { error: r.error } : { ok: 'Saved. New and existing invoices show these details.' });
            });
          }}
        >
          <label className="field" htmlFor="invoice_address">Firm address and contacts
            <textarea id="invoice_address" name="invoice_address" rows={3} className="input py-2" defaultValue={address} placeholder={'12 Aba Road, Port Harcourt, Rivers State\n0803 123 4567 · accounts@yourfirm.com'} />
          </label>
          <label className="field" htmlFor="invoice_payment_details">How to pay
            <textarea id="invoice_payment_details" name="invoice_payment_details" rows={3} className="input py-2" defaultValue={payment} placeholder={'Bank: Access Bank\nAccount name: Your Firm & Co\nAccount number: 0123456789'} />
          </label>
          <label className="field" htmlFor="invoice_footer">Footer note
            <input id="invoice_footer" name="invoice_footer" className="input" defaultValue={footer} placeholder="e.g. Thank you for your instructions." />
          </label>
          {msg.error && <p role="alert" className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{msg.error}</p>}
          {msg.ok && <p role="status" className="rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent-ink">{msg.ok}</p>}
          <button className="btn-primary self-end" disabled={pending}>{pending ? 'Saving…' : 'Save details'}</button>
        </form>
      )}
    </section>
  );
}
