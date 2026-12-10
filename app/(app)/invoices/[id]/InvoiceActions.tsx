'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setInvoiceStatus } from '../actions';
import PrintButton from '@/components/PrintButton';
import DateInput from '@/components/DateInput';

export default function InvoiceActions({ id, status, today }: { id: string; status: 'unpaid' | 'paid' | 'void'; today: string }) {
  const router = useRouter();
  const [paidOn, setPaidOn] = useState(today);
  const [confirmVoid, setConfirmVoid] = useState(false);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const run = (s: 'unpaid' | 'paid' | 'void') =>
    start(async () => {
      setError('');
      const r = await setInvoiceStatus(id, s, s === 'paid' ? paidOn : null);
      if (r.error) setError(r.error);
      else { setConfirmVoid(false); router.refresh(); }
    });

  return (
    <div className="flex flex-col gap-3 print:hidden">
      <div className="flex flex-wrap items-end gap-2">
        <PrintButton label="Print or save as PDF" />
        {status === 'unpaid' && (
          <>
            <label className="field w-44" htmlFor="paid-on">Paid on
              <DateInput id="paid-on" value={paidOn} onChange={setPaidOn} max={today} />
            </label>
            <button type="button" className="btn-accent" disabled={pending} onClick={() => run('paid')}>Mark as paid</button>
          </>
        )}
        {status === 'paid' && <button type="button" className="btn-ghost" disabled={pending} onClick={() => run('unpaid')}>Mark as unpaid</button>}
        {status !== 'void' && !confirmVoid && <button type="button" className="btn-ghost" onClick={() => setConfirmVoid(true)}>Void invoice</button>}
      </div>
      {confirmVoid && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-hearing-soft px-3 py-2 text-sm">
          <span>Void this invoice? Its items go back on the matter so you can invoice them again. The number is not reused.</span>
          <button type="button" className="btn-ghost min-h-[36px] px-3" onClick={() => setConfirmVoid(false)}>Keep it</button>
          <button type="button" className="btn-danger min-h-[36px] px-3" disabled={pending} onClick={() => run('void')}>Void</button>
        </div>
      )}
      {error && <p role="alert" className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{error}</p>}
    </div>
  );
}
