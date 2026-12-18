-- Per-item costs for Whatnot sale alerts. Existing stream COGS are retained.
create table if not exists public.whatnot_product_costs (
 owner_id uuid not null references auth.users(id) on delete cascade,
 identifier_type text not null check(identifier_type in('sku','product_id')),
 identifier text not null check(length(identifier) between 1 and 200),
 unit_cogs numeric(16,2) not null check(unit_cogs>=0 and unit_cogs<=1000000),
 updated_at timestamptz not null default now(),
 primary key(owner_id,identifier_type,identifier)
);
alter table public.whatnot_product_costs enable row level security;
drop policy if exists whatnot_product_costs_read on public.whatnot_product_costs;
create policy whatnot_product_costs_read on public.whatnot_product_costs for select to authenticated using(auth.uid()=owner_id);
revoke all on public.whatnot_product_costs from public,anon,authenticated;
grant select on public.whatnot_product_costs to authenticated;
grant all on public.whatnot_product_costs to service_role;
