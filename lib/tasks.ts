export const TASK_COLUMNS = 'id, matter_id, title, notes, assignee_id, due_on, priority, done, done_by, done_at, created_by, created_at';
export const TASK_WITH_MATTER = `${TASK_COLUMNS}, matter:matters(id, title, suit_number)`;
export const CHARGE_COLUMNS = 'id, matter_id, kind, description, amount_kobo, charged_on, invoice_id, created_by, created_at';
export const INVOICE_COLUMNS = 'id, matter_id, number, bill_to, issued_on, due_on, status, paid_on, notes, total_kobo, created_by, created_at';

/** True when a query failed because update 010 hasn't been run yet. */
export const needs010 = (msg?: string | null) => !!msg && /relation|does not exist|schema cache|column/i.test(msg);
