-- C-Diary update 010: tasks, case notes, fees and invoices, document versions, practice areas, 30-day trial.
-- Run it in Supabase > SQL Editor after 009. Running it twice does no harm.

-- ============================================================
-- 1. Tasks on a matter (or general firm tasks)
-- ============================================================
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms (id) on delete cascade,
  matter_id uuid references public.matters (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  notes text check (notes is null or char_length(notes) <= 2000),
  assignee_id uuid references public.profiles (id) on delete set null,
  due_on date,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  done boolean not null default false,
  done_by uuid references public.profiles (id) on delete set null,
  done_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists tasks_firm_open_idx on public.tasks (firm_id, done, due_on);
create index if not exists tasks_matter_idx on public.tasks (matter_id, done, due_on);
create index if not exists tasks_assignee_idx on public.tasks (assignee_id, done, due_on);

create or replace function public.stamp_task() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.firm_id := public.my_firm_id();
    if new.firm_id is null then raise exception 'Not a member of a firm'; end if;
    new.created_by := auth.uid();
    new.created_at := now();
  else
    new.firm_id := old.firm_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  if new.matter_id is not null and not exists (select 1 from matters m where m.id = new.matter_id and m.firm_id = new.firm_id) then
    raise exception 'Matter not found';
  end if;
  if new.assignee_id is not null and not exists (select 1 from profiles p where p.id = new.assignee_id and p.firm_id = new.firm_id) then
    raise exception 'That person is not in your firm';
  end if;
  if new.done and (tg_op = 'INSERT' or not old.done) then
    new.done_by := auth.uid();
    new.done_at := now();
  elsif not new.done then
    new.done_by := null;
    new.done_at := null;
  else
    new.done_by := old.done_by;
    new.done_at := old.done_at;
  end if;
  return new;
end $$;
drop trigger if exists stamp_task on public.tasks;
create trigger stamp_task before insert or update on public.tasks
for each row execute function public.stamp_task();

create or replace function public.audit_task() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform log_activity(new.firm_id, 'created', 'task', new.id, person_name(auth.uid()) || ' added a task: ' || new.title);
  elsif tg_op = 'UPDATE' and new.done and not old.done then
    perform log_activity(new.firm_id, 'completed', 'task', new.id, person_name(auth.uid()) || ' completed a task: ' || new.title);
  elsif tg_op = 'DELETE' then
    perform log_activity(old.firm_id, 'deleted', 'task', old.id, person_name(auth.uid()) || ' deleted a task: ' || old.title);
  end if;
  return null;
end $$;
drop trigger if exists audit_task on public.tasks;
create trigger audit_task after insert or update or delete on public.tasks
for each row execute function public.audit_task();

alter table public.tasks enable row level security;
drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (firm_id = public.my_firm_id() and (matter_id is null or exists (select 1 from public.matters m where m.id = matter_id)));
drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated
  with check (public.my_firm_id() is not null);
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated
  using (firm_id = public.my_firm_id()) with check (firm_id = public.my_firm_id());
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated
  using (firm_id = public.my_firm_id() and (created_by = auth.uid() or public.my_role() in ('admin', 'partner')));

-- ============================================================
-- 2. Case notes
-- ============================================================
create table if not exists public.matter_notes (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms (id) on delete cascade,
  matter_id uuid not null references public.matters (id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 4000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists matter_notes_idx on public.matter_notes (matter_id, created_at desc);

create or replace function public.stamp_note() returns trigger
language plpgsql set search_path = public as $$
begin
  select m.firm_id into new.firm_id from matters m where m.id = new.matter_id and m.firm_id = public.my_firm_id();
  if new.firm_id is null then raise exception 'Matter not found'; end if;
  new.created_by := auth.uid();
  new.created_at := now();
  return new;
end $$;
drop trigger if exists stamp_note on public.matter_notes;
create trigger stamp_note before insert on public.matter_notes
for each row execute function public.stamp_note();

alter table public.matter_notes enable row level security;
drop policy if exists notes_read on public.matter_notes;
create policy notes_read on public.matter_notes for select to authenticated
  using (firm_id = public.my_firm_id() and exists (select 1 from public.matters m where m.id = matter_id));
drop policy if exists notes_insert on public.matter_notes;
create policy notes_insert on public.matter_notes for insert to authenticated
  with check (public.my_firm_id() is not null);
drop policy if exists notes_delete on public.matter_notes;
create policy notes_delete on public.matter_notes for delete to authenticated
  using (firm_id = public.my_firm_id() and (created_by = auth.uid() or public.my_role() in ('admin', 'partner')));

-- ============================================================
-- 3. Fees, expenses and invoices (counsel only: admin, partner, associate)
-- ============================================================
alter table public.firms add column if not exists invoice_seq integer not null default 0;
alter table public.firms add column if not exists invoice_address text;
alter table public.firms add column if not exists invoice_payment_details text;
alter table public.firms add column if not exists invoice_footer text;

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms (id) on delete cascade,
  matter_id uuid not null references public.matters (id) on delete cascade,
  number text not null,
  bill_to text,
  issued_on date not null default current_date,
  due_on date,
  status text not null default 'unpaid' check (status in ('unpaid', 'paid', 'void')),
  paid_on date,
  notes text check (notes is null or char_length(notes) <= 2000),
  total_kobo bigint not null default 0,
  -- A copy of the lines as invoiced, so the invoice never changes afterwards.
  items jsonb not null default '[]'::jsonb,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (firm_id, number)
);
create index if not exists invoices_firm_idx on public.invoices (firm_id, issued_on desc);
create index if not exists invoices_matter_idx on public.invoices (matter_id);

create table if not exists public.matter_charges (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms (id) on delete cascade,
  matter_id uuid not null references public.matters (id) on delete cascade,
  kind text not null default 'fee' check (kind in ('fee', 'expense')),
  description text not null check (char_length(trim(description)) between 1 and 300),
  amount_kobo bigint not null check (amount_kobo > 0 and amount_kobo < 100000000000),
  charged_on date not null default current_date,
  invoice_id uuid references public.invoices (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists charges_matter_idx on public.matter_charges (matter_id, charged_on desc);

create or replace function public.stamp_charge() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    select m.firm_id into new.firm_id from matters m where m.id = new.matter_id and m.firm_id = public.my_firm_id();
    if new.firm_id is null then raise exception 'Matter not found'; end if;
    new.created_by := auth.uid();
    new.created_at := now();
    new.invoice_id := null; -- only create_invoice() links a charge to an invoice
  else
    new.firm_id := old.firm_id;
    new.matter_id := old.matter_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    if old.invoice_id is not null and current_user <> 'postgres' and coalesce(current_setting('cdiary.invoicing', true), '') <> 'on' then
      raise exception 'This item is on an invoice. Void the invoice first to change it.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists stamp_charge on public.matter_charges;
create trigger stamp_charge before insert or update on public.matter_charges
for each row execute function public.stamp_charge();

-- Invoices are created only through create_invoice(), which numbers them and totals the items.
create or replace function public.create_invoice(p_matter uuid, p_charges uuid[], p_bill_to text, p_due date, p_notes text)
returns uuid language plpgsql security definer set search_path = public as $$
declare fid uuid; seq int; inv uuid; total bigint; lines jsonb;
begin
  if public.my_role() not in ('admin', 'partner', 'associate') then raise exception 'Only counsel can create invoices'; end if;
  select firm_id into fid from matters where id = p_matter and firm_id = public.my_firm_id() and archived_at is null;
  if fid is null then raise exception 'Matter not found'; end if;
  select coalesce(sum(amount_kobo), 0) into total from matter_charges
    where id = any(p_charges) and matter_id = p_matter and invoice_id is null;
  if total <= 0 then raise exception 'Choose at least one fee or expense that is not already invoiced'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'description', description, 'amount_kobo', amount_kobo, 'charged_on', charged_on) order by charged_on, created_at), '[]'::jsonb)
    into lines from matter_charges where id = any(p_charges) and matter_id = p_matter and invoice_id is null;
  update firms set invoice_seq = invoice_seq + 1 where id = fid returning invoice_seq into seq;
  insert into invoices (firm_id, matter_id, number, bill_to, due_on, notes, total_kobo, items, created_by)
  values (fid, p_matter, 'INV-' || lpad(seq::text, 4, '0'), nullif(trim(p_bill_to), ''), p_due, nullif(trim(p_notes), ''), total, lines, auth.uid())
  returning id into inv;
  perform set_config('cdiary.invoicing', 'on', true);
  update matter_charges set invoice_id = inv where id = any(p_charges) and matter_id = p_matter and invoice_id is null;
  perform set_config('cdiary.invoicing', 'off', true);
  perform log_activity(fid, 'created', 'invoice', inv, person_name(auth.uid()) || ' created invoice INV-' || lpad(seq::text, 4, '0'));
  return inv;
end $$;
revoke all on function public.create_invoice(uuid, uuid[], text, date, text) from public, anon;
grant execute on function public.create_invoice(uuid, uuid[], text, date, text) to authenticated;

-- Mark paid / unpaid / void. Voiding releases the items so they can be invoiced again.
create or replace function public.set_invoice_status(p_invoice uuid, p_status text, p_paid_on date)
returns void language plpgsql security definer set search_path = public as $$
declare inv record;
begin
  if public.my_role() not in ('admin', 'partner', 'associate') then raise exception 'Only counsel can change invoices'; end if;
  if p_status not in ('unpaid', 'paid', 'void') then raise exception 'Unknown status'; end if;
  select * into inv from invoices where id = p_invoice and firm_id = public.my_firm_id();
  if not found then raise exception 'Invoice not found'; end if;
  if inv.status = 'void' then raise exception 'This invoice is void'; end if;
  update invoices set status = p_status, paid_on = case when p_status = 'paid' then coalesce(p_paid_on, current_date) else null end where id = p_invoice;
  if p_status = 'void' then
    perform set_config('cdiary.invoicing', 'on', true);
    update matter_charges set invoice_id = null where invoice_id = p_invoice;
    perform set_config('cdiary.invoicing', 'off', true);
  end if;
  perform log_activity(inv.firm_id, p_status, 'invoice', p_invoice,
    person_name(auth.uid()) || ' marked invoice ' || inv.number || ' as ' || p_status);
end $$;
revoke all on function public.set_invoice_status(uuid, text, date) from public, anon;
grant execute on function public.set_invoice_status(uuid, text, date) to authenticated;

alter table public.matter_charges enable row level security;
alter table public.invoices enable row level security;

drop policy if exists charges_read on public.matter_charges;
create policy charges_read on public.matter_charges for select to authenticated
  using (firm_id = public.my_firm_id() and public.my_role() in ('admin', 'partner', 'associate')
         and exists (select 1 from public.matters m where m.id = matter_id));
drop policy if exists charges_insert on public.matter_charges;
create policy charges_insert on public.matter_charges for insert to authenticated
  with check (public.my_role() in ('admin', 'partner', 'associate'));
drop policy if exists charges_update on public.matter_charges;
create policy charges_update on public.matter_charges for update to authenticated
  using (firm_id = public.my_firm_id() and public.my_role() in ('admin', 'partner', 'associate'))
  with check (firm_id = public.my_firm_id());
drop policy if exists charges_delete on public.matter_charges;
create policy charges_delete on public.matter_charges for delete to authenticated
  using (firm_id = public.my_firm_id() and invoice_id is null and public.my_role() in ('admin', 'partner', 'associate'));

drop policy if exists invoices_read on public.invoices;
create policy invoices_read on public.invoices for select to authenticated
  using (firm_id = public.my_firm_id() and public.my_role() in ('admin', 'partner', 'associate'));
-- No insert/update/delete policies: invoices change only through the two functions above.

-- ============================================================
-- 4. Document versions
-- ============================================================
alter table public.documents add column if not exists version_of uuid references public.documents (id) on delete set null;
alter table public.documents add column if not exists version integer not null default 1;
create index if not exists documents_version_idx on public.documents (version_of);

create or replace function public.stamp_document() returns trigger
language plpgsql set search_path = public as $$
declare root uuid;
begin
  new.firm_id := public.my_firm_id();
  new.uploaded_by := auth.uid();
  new.created_at := now();
  new.summary := null;
  new.summary_status := 'none';
  new.version := 1;
  if new.version_of is not null then
    -- Always point at the first version, and only within the same matter.
    select coalesce(d.version_of, d.id) into root from documents d
      where d.id = new.version_of and d.matter_id = new.matter_id and d.firm_id = new.firm_id;
    if root is null then raise exception 'The earlier version was not found on this matter'; end if;
    new.version_of := root;
    select coalesce(max(version), 1) + 1 into new.version from documents where id = root or version_of = root;
  end if;
  return new;
end $$;

-- ============================================================
-- 5. Practice areas on matters
-- ============================================================
alter table public.matters add column if not exists practice_area text not null default 'litigation';
do $$ begin
  alter table public.matters add constraint matters_practice_area_check
    check (practice_area in ('litigation', 'corporate', 'property', 'probate', 'family', 'criminal', 'employment', 'other'));
exception when duplicate_object then null; end $$;

-- ============================================================
-- 6. 30-day free trial (was 14). Firms still on trial get the extra 16 days, once.
-- ============================================================
create table if not exists public.cdiary_updates (name text primary key, ran_at timestamptz not null default now());
alter table public.cdiary_updates enable row level security; -- no policies: only the database itself reads it

do $$ begin
  if not exists (select 1 from public.cdiary_updates where name = 'trial_30_days') then
    update public.firm_subscriptions set trial_ends_at = trial_ends_at + interval '16 days', updated_at = now()
      where status = 'trial' and trial_ends_at is not null;
    insert into public.cdiary_updates (name) values ('trial_30_days');
  end if;
end $$;
