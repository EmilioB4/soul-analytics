-- SOUL Amazon report-backed profit tracker. Run once in Supabase SQL Editor.
-- Rerunnable; no API credentials are required, and no other platform is changed.
create table if not exists public.amazon_transactions (
 owner_id uuid not null references auth.users(id) on delete cascade,
 id text not null,
 posted_date date not null,
 sku text not null,
 fulfillment text not null check(fulfillment in('FBA','FBM','Unknown')),
 data jsonb not null,
 created_at timestamptz not null default now(),
 primary key(owner_id,id),
 check(data->>'id'=id and data->>'currency'='USD')
);
create index if not exists amazon_transactions_owner_date on public.amazon_transactions(owner_id,posted_date,id);
create table if not exists public.amazon_inventory (
 owner_id uuid not null references auth.users(id) on delete cascade,
 sku text not null,
 fulfillment text not null check(fulfillment in('FBA','FBM','Unknown')),
 data jsonb not null,
 imported_at timestamptz not null default now(),
 primary key(owner_id,sku,fulfillment),
 check(data->>'sku'=sku and data->>'fulfillment'=fulfillment)
);
create table if not exists public.amazon_product_costs (
 owner_id uuid not null references auth.users(id) on delete cascade,
 sku text not null,
 unit_cogs numeric(16,2) not null check(unit_cogs>=0 and unit_cogs<=1000000),
 updated_at timestamptz not null default now(),
 primary key(owner_id,sku)
);
create table if not exists public.amazon_order_expenses (
 owner_id uuid not null,
 transaction_id text not null,
 label_cost numeric(16,2) not null check(label_cost>=0 and label_cost<=1000000),
 updated_at timestamptz not null default now(),
 primary key(owner_id,transaction_id),
 foreign key(owner_id,transaction_id) references public.amazon_transactions(owner_id,id) on delete cascade
);
create table if not exists public.amazon_report_imports (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in('transactions','inventory')),
 report_hash text not null,
 row_count integer not null check(row_count>=0),
 warnings jsonb not null default '[]',
 created_at timestamptz not null default now(),
 unique(owner_id,kind,report_hash)
);
alter table public.amazon_transactions enable row level security;
alter table public.amazon_inventory enable row level security;
alter table public.amazon_product_costs enable row level security;
alter table public.amazon_order_expenses enable row level security;
alter table public.amazon_report_imports enable row level security;
drop policy if exists amazon_transactions_read on public.amazon_transactions;
create policy amazon_transactions_read on public.amazon_transactions for select to authenticated using(auth.uid()=owner_id);
drop policy if exists amazon_inventory_read on public.amazon_inventory;
create policy amazon_inventory_read on public.amazon_inventory for select to authenticated using(auth.uid()=owner_id);
drop policy if exists amazon_product_costs_read on public.amazon_product_costs;
create policy amazon_product_costs_read on public.amazon_product_costs for select to authenticated using(auth.uid()=owner_id);
drop policy if exists amazon_order_expenses_read on public.amazon_order_expenses;
create policy amazon_order_expenses_read on public.amazon_order_expenses for select to authenticated using(auth.uid()=owner_id);
drop policy if exists amazon_report_imports_read on public.amazon_report_imports;
create policy amazon_report_imports_read on public.amazon_report_imports for select to authenticated using(auth.uid()=owner_id);
revoke all on public.amazon_transactions,public.amazon_inventory,public.amazon_product_costs,public.amazon_order_expenses,public.amazon_report_imports from anon,authenticated;
grant select on public.amazon_transactions,public.amazon_inventory,public.amazon_product_costs,public.amazon_order_expenses,public.amazon_report_imports to authenticated;
grant all on public.amazon_transactions,public.amazon_inventory,public.amazon_product_costs,public.amazon_order_expenses,public.amazon_report_imports to service_role;
create or replace function public.import_amazon_report(p_owner uuid,p_kind text,p_hash text,p_rows jsonb,p_warnings jsonb default '[]') returns integer
language plpgsql security invoker set search_path=public as $$
declare item jsonb;counted integer:=0;written integer;field text;
begin
 if p_owner is null or not exists(select 1 from public.profiles where user_id=p_owner) then raise exception 'Account access required';end if;
 if p_kind not in('transactions','inventory') or p_kind is null or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)<1 or jsonb_array_length(p_rows)>5000 or jsonb_typeof(p_warnings) is distinct from 'array' or jsonb_array_length(p_warnings)>100 then raise exception 'Invalid Amazon report';end if;
 -- One owner's imports serialize so concurrent overlapping reports cannot race.
 perform pg_advisory_xact_lock(hashtextextended('soul:amazon:'||p_owner::text,0));
 if exists(select 1 from public.amazon_report_imports where owner_id=p_owner and kind=p_kind and report_hash=p_hash) then return 0;end if;
 if p_kind='transactions' and (select count(distinct value->>'id') from jsonb_array_elements(p_rows))<>jsonb_array_length(p_rows) then raise exception 'Duplicate Amazon transaction ids';end if;
 if p_kind='inventory' and (select count(distinct (value->>'sku',value->>'fulfillment')) from jsonb_array_elements(p_rows))<>jsonb_array_length(p_rows) then raise exception 'Duplicate Amazon inventory keys';end if;
 for item in select value from jsonb_array_elements(p_rows) loop
  if jsonb_typeof(item) is distinct from 'object' or item->>'sku' is null or length(item->>'sku')>200 or item->>'fulfillment' is null or item->>'fulfillment' not in('FBA','FBM','Unknown') then raise exception 'Invalid Amazon SKU or fulfillment';end if;
  if p_kind='transactions' then
   if item->>'id' is null or length(item->>'id')<1 or length(item->>'id')>200 or item->>'currency' is distinct from 'USD' or item->>'kind' is null or item->>'kind' not in('order','refund','fee','adjustment','transfer','unknown') or item->>'date' is null or item->>'date' !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Invalid Amazon transaction';end if;
   foreach field in array array['quantity','sales','refunds','fees','shipping','tax','other','net'] loop
    if jsonb_typeof(item->field) is distinct from 'number' or abs((item->>field)::numeric)>100000000000 then raise exception 'Invalid Amazon financial amount';end if;
   end loop;
   if (item->>'quantity')::numeric<0 or trunc((item->>'quantity')::numeric)<>(item->>'quantity')::numeric then raise exception 'Invalid Amazon quantity';end if;
   insert into public.amazon_transactions(owner_id,id,posted_date,sku,fulfillment,data) values(p_owner,item->>'id',(item->>'date')::date,item->>'sku',item->>'fulfillment',item) on conflict(owner_id,id) do nothing;
   get diagnostics written=row_count;counted:=counted+written;
  else
   if item->>'sku'='' or jsonb_typeof(item->'available') is distinct from 'number' or (item->>'available')::numeric<0 or (item->>'available')::numeric>1000000000 or trunc((item->>'available')::numeric)<>(item->>'available')::numeric then raise exception 'Invalid Amazon available quantity';end if;
   -- Reports are merged, never treated as a complete replacement for another scope.
   insert into public.amazon_inventory(owner_id,sku,fulfillment,data) values(p_owner,item->>'sku',item->>'fulfillment',item) on conflict(owner_id,sku,fulfillment) do update set data=excluded.data,imported_at=now();
   counted:=counted+1;
  end if;
 end loop;
 insert into public.amazon_report_imports(owner_id,kind,report_hash,row_count,warnings) values(p_owner,p_kind,p_hash,jsonb_array_length(p_rows),p_warnings);
 return counted;
end $$;
revoke all on function public.import_amazon_report(uuid,text,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.import_amazon_report(uuid,text,text,jsonb,jsonb) to service_role;
