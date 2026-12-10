'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import type { ActionResult } from '@/lib/types';

const clean = (m: string) => m.replace(/^.*?ERROR:\s*/i, '').replace(/\s*\(SQLSTATE.*$/, '');

export async function setInvoiceStatus(id: string, status: 'unpaid' | 'paid' | 'void', paidOn?: string | null): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('set_invoice_status', { p_invoice: id, p_status: status, p_paid_on: paidOn || null });
  if (error) return { error: clean(error.message) };
  revalidatePath(`/invoices/${id}`);
  revalidatePath('/invoices');
  return {};
}

/** Firm details printed on every invoice. Admins only (the firms table only lets admins update). */
export async function saveInvoiceSettings(formData: FormData): Promise<ActionResult> {
  const v = (k: string) => String(formData.get(k) ?? '').trim().slice(0, 1000) || null;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Sign in again.' };
  const { data: me } = await supabase.from('profiles').select('firm_id, role').eq('id', user.id).maybeSingle();
  if (!me || me.role !== 'admin') return { error: 'Only the firm admin can change invoice details.' };
  const { error } = await supabase
    .from('firms')
    .update({ invoice_address: v('invoice_address'), invoice_payment_details: v('invoice_payment_details'), invoice_footer: v('invoice_footer') })
    .eq('id', me.firm_id);
  if (error) return { error: /column/i.test(error.message) ? 'Run update 010 in Supabase first.' : clean(error.message) };
  revalidatePath('/invoices');
  return {};
}
