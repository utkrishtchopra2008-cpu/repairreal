-- RepairPassport schema: products, documents, service history, quotes,
-- saved assessments, ownership transfers and a server-only search cache.
-- Every user-facing table is protected by Row Level Security.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- products
create table public.products (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  brand            text not null check (char_length(brand) between 1 and 80),
  model            text not null check (char_length(model) between 1 and 80),
  variant          text check (variant is null or char_length(variant) <= 80),
  variant_unknown  boolean not null default false,
  category         text not null check (category in (
                     'washing_machine','dishwasher','refrigerator','dryer','oven',
                     'microwave','television','laptop','smartphone','other')),
  catalog_id       text check (catalog_id is null or char_length(catalog_id) <= 80),
  serial_number    text check (serial_number is null or char_length(serial_number) <= 80),
  purchase_date    date,
  retailer         text check (retailer is null or char_length(retailer) <= 120),
  warranty_until   date,
  notes            text check (notes is null or char_length(notes) <= 2000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index products_owner_idx on public.products(owner_id);

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create trigger products_touch before update on public.products
for each row execute function public.touch_updated_at();

-- Ownership can only change through accept_transfer().
create or replace function public.guard_product_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.owner_id is distinct from old.owner_id
     and coalesce(current_setting('repairpassport.transfer', true), '') <> 'on' then
    raise exception 'owner_id can only change through an ownership transfer';
  end if;
  return new;
end $$;
create trigger products_owner_guard before update on public.products
for each row execute function public.guard_product_owner();

create or replace function public.owns_product(p_product uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.products p
                 where p.id = p_product and p.owner_id = auth.uid());
$$;
revoke all on function public.owns_product(uuid) from public;
grant execute on function public.owns_product(uuid) to authenticated;

alter table public.products enable row level security;
create policy products_select on public.products for select to authenticated
  using (owner_id = auth.uid());
create policy products_insert on public.products for insert to authenticated
  with check (owner_id = auth.uid());
create policy products_update on public.products for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy products_delete on public.products for delete to authenticated
  using (owner_id = auth.uid());

-- ------------------------------------------------------- service records
-- record_type keeps suspected faults apart from completed repairs.
-- Records are always owner-reported; nothing here is technician-verified.
create table public.service_records (
  id                   uuid primary key default gen_random_uuid(),
  product_id           uuid not null references public.products(id) on delete cascade,
  record_type          text not null check (record_type in ('suspected_fault','completed_repair')),
  service_date         date not null,
  reported_problem     text not null check (char_length(reported_problem) between 1 and 2000),
  repair_performed     text check (repair_performed is null or char_length(repair_performed) <= 2000),
  components_replaced  text[] not null default '{}',
  cost                 numeric(12,2) check (cost is null or cost >= 0),
  currency             text not null default 'GBP' check (char_length(currency) = 3),
  provider_name        text check (provider_name is null or char_length(provider_name) <= 160),
  created_at           timestamptz not null default now(),
  check (record_type = 'suspected_fault' or repair_performed is not null)
);
create index service_records_product_idx on public.service_records(product_id);
alter table public.service_records enable row level security;
create policy service_records_all on public.service_records for all to authenticated
  using (public.owns_product(product_id)) with check (public.owns_product(product_id));

-- --------------------------------------------------------------- documents
-- Files live in the private "passport-documents" bucket at <product_id>/<file>.
create table public.product_documents (
  id                 uuid primary key default gen_random_uuid(),
  product_id         uuid not null references public.products(id) on delete cascade,
  service_record_id  uuid references public.service_records(id) on delete set null,
  kind               text not null check (kind in ('invoice','photo','warranty','manual','repair_receipt','other')),
  title              text not null check (char_length(title) between 1 and 160),
  storage_path       text not null unique,
  mime_type          text not null,
  size_bytes         integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at         timestamptz not null default now(),
  check (split_part(storage_path, '/', 1) = product_id::text)
);
create index product_documents_product_idx on public.product_documents(product_id);
alter table public.product_documents enable row level security;
create policy product_documents_all on public.product_documents for all to authenticated
  using (public.owns_product(product_id)) with check (public.owns_product(product_id));

-- ------------------------------------------------------------------ quotes
create table public.repair_quotes (
  id                     uuid primary key default gen_random_uuid(),
  product_id             uuid not null references public.products(id) on delete cascade,
  provider_name          text not null check (char_length(provider_name) between 1 and 160),
  quote_date             date not null default current_date,
  currency               text not null default 'GBP' check (char_length(currency) = 3),
  labour                 numeric(12,2) not null default 0 check (labour >= 0),
  parts                  numeric(12,2) not null default 0 check (parts >= 0),
  taxes                  numeric(12,2) not null default 0 check (taxes >= 0),
  other_charges          numeric(12,2) not null default 0 check (other_charges >= 0),
  total                  numeric(12,2) generated always as (labour + parts + taxes + other_charges) stored,
  parts_replaced         text[] not null default '{}',
  description            text check (description is null or char_length(description) <= 2000),
  repair_warranty        text check (repair_warranty is null or char_length(repair_warranty) <= 160),
  created_at             timestamptz not null default now()
);
create index repair_quotes_product_idx on public.repair_quotes(product_id);
alter table public.repair_quotes enable row level security;
create policy repair_quotes_all on public.repair_quotes for all to authenticated
  using (public.owns_product(product_id)) with check (public.owns_product(product_id));

-- ------------------------------------------------------------ assessments
-- Private assessment notes stay with the person who created them; they do
-- not move to a new owner when a product is transferred.
create table public.assessments (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  product_id  uuid references public.products(id) on delete set null,
  mode        text not null check (mode in ('live','demo')),
  payload     jsonb not null,
  created_at  timestamptz not null default now()
);
create index assessments_owner_idx on public.assessments(owner_id);
alter table public.assessments enable row level security;
create policy assessments_all on public.assessments for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ------------------------------------------------------ ownership transfer
create table public.ownership_transfers (
  id               uuid primary key default gen_random_uuid(),
  product_id       uuid not null references public.products(id) on delete cascade,
  from_owner_id    uuid not null references auth.users(id) on delete cascade,
  recipient_email  text not null check (recipient_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  token_hash       text not null unique,
  status           text not null default 'pending' check (status in ('pending','accepted','revoked')),
  expires_at       timestamptz not null,
  created_at       timestamptz not null default now(),
  accepted_at      timestamptz,
  accepted_by      uuid references auth.users(id)
);
create index ownership_transfers_product_idx on public.ownership_transfers(product_id);
alter table public.ownership_transfers enable row level security;
-- Owners see their outgoing transfers. All writes go through the functions below.
create policy ownership_transfers_select on public.ownership_transfers for select to authenticated
  using (from_owner_id = auth.uid());

create or replace function public.create_transfer(p_product uuid, p_recipient_email text, p_hours integer default 72)
returns table (transfer_id uuid, token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare v_token text; v_id uuid; v_exp timestamptz;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not public.owns_product(p_product) then raise exception 'product not found' using errcode = 'P0002'; end if;
  if p_hours is null or p_hours < 1 or p_hours > 720 then raise exception 'expiry must be between 1 and 720 hours'; end if;
  if lower(trim(p_recipient_email)) = lower(coalesce(auth.jwt() ->> 'email', '')) then
    raise exception 'you cannot transfer a product to yourself';
  end if;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  v_exp := now() + make_interval(hours => p_hours);
  insert into public.ownership_transfers(product_id, from_owner_id, recipient_email, token_hash, expires_at)
  values (p_product, auth.uid(), lower(trim(p_recipient_email)),
          encode(extensions.digest(v_token, 'sha256'), 'hex'), v_exp)
  returning id into v_id;
  return query select v_id, v_token, v_exp;
end $$;

create or replace function public.revoke_transfer(p_transfer uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.ownership_transfers set status = 'revoked'
  where id = p_transfer and from_owner_id = auth.uid() and status = 'pending';
  if not found then raise exception 'pending transfer not found' using errcode = 'P0002'; end if;
end $$;

-- The buyer summary is the only view of a product a link holder gets: no
-- documents, no costs, no assessment notes, no previous-owner details.
create or replace function public.transfer_summary(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t public.ownership_transfers; p public.products; v_status text; v_email text;
begin
  select * into t from public.ownership_transfers
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  v_status := case when t.status = 'pending' and t.expires_at <= now() then 'expired' else t.status end;
  if v_status <> 'pending' then return jsonb_build_object('status', v_status); end if;
  select * into p from public.products where id = t.product_id;
  v_email := t.recipient_email;
  return jsonb_build_object(
    'status', 'pending',
    'expires_at', t.expires_at,
    'recipient_hint', left(split_part(v_email, '@', 1), 1) || '***@' || split_part(v_email, '@', 2),
    'product', jsonb_build_object(
      'brand', p.brand, 'model', p.model, 'variant', p.variant,
      'category', p.category,
      'purchase_year', extract(year from p.purchase_date)::int,
      'warranty_until', p.warranty_until),
    'completed_repairs', coalesce((
      select jsonb_agg(jsonb_build_object(
               'service_date', s.service_date,
               'repair_performed', s.repair_performed,
               'components_replaced', s.components_replaced) order by s.service_date desc)
      from public.service_records s
      where s.product_id = p.id and s.record_type = 'completed_repair'), '[]'::jsonb),
    'document_counts', coalesce((
      select jsonb_object_agg(kind, n) from (
        select d.kind, count(*) n from public.product_documents d
        where d.product_id = p.id group by d.kind) x), '{}'::jsonb),
    'records_are_owner_reported', true);
end $$;

create or replace function public.accept_transfer(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t public.ownership_transfers;
begin
  if auth.uid() is null then raise exception 'sign in to accept this transfer' using errcode = '28000'; end if;
  select * into t from public.ownership_transfers
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
  for update;
  if not found then raise exception 'transfer not found' using errcode = 'P0002'; end if;
  if t.status <> 'pending' then raise exception 'this transfer is %', t.status; end if;
  if t.expires_at <= now() then raise exception 'this transfer link has expired'; end if;
  if lower(coalesce(auth.jwt() ->> 'email', '')) <> t.recipient_email then
    raise exception 'this transfer is addressed to a different email address' using errcode = '42501';
  end if;
  perform set_config('repairpassport.transfer', 'on', true);
  update public.products set owner_id = auth.uid() where id = t.product_id;
  perform set_config('repairpassport.transfer', 'off', true);
  update public.ownership_transfers set status = 'accepted', accepted_at = now(), accepted_by = auth.uid()
  where id = t.id;
  update public.ownership_transfers set status = 'revoked'
  where product_id = t.product_id and status = 'pending' and id <> t.id;
  -- The previous owner's private assessment notes stay with them, unlinked.
  update public.assessments set product_id = null where product_id = t.product_id and owner_id <> auth.uid();
  return t.product_id;
end $$;

revoke all on function public.create_transfer(uuid, text, integer) from public;
revoke all on function public.revoke_transfer(uuid) from public;
revoke all on function public.transfer_summary(text) from public;
revoke all on function public.accept_transfer(text) from public;
grant execute on function public.create_transfer(uuid, text, integer) to authenticated;
grant execute on function public.revoke_transfer(uuid) to authenticated;
grant execute on function public.transfer_summary(text) to anon, authenticated;
grant execute on function public.accept_transfer(text) to authenticated;

-- -------------------------------------------------- server-only search cache
create table public.search_cache (
  cache_key   text primary key,
  payload     jsonb not null,
  created_at  timestamptz not null default now()
);
alter table public.search_cache enable row level security;
-- No policies: only the service role (Edge Functions) can read or write.
revoke all on public.search_cache from anon, authenticated;

-- ----------------------------------------------------------------- storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('passport-documents', 'passport-documents', false, 10485760,
        array['application/pdf','image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do nothing;

create or replace function public.owns_storage_path(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  begin v_id := split_part(p_name, '/', 1)::uuid;
  exception when others then return false; end;
  return public.owns_product(v_id);
end $$;
revoke all on function public.owns_storage_path(text) from public;
grant execute on function public.owns_storage_path(text) to authenticated;

create policy passport_docs_select on storage.objects for select to authenticated
  using (bucket_id = 'passport-documents' and public.owns_storage_path(name));
create policy passport_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'passport-documents' and public.owns_storage_path(name));
create policy passport_docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'passport-documents' and public.owns_storage_path(name));
