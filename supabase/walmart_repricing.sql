-- Recommendation-only settings and read snapshots. No live price changes.
create table if not exists public.walmart_repricing_rules(
 owner_id uuid not null references auth.users(id) on delete cascade,sku text not null,data jsonb not null,
 updated_at timestamptz not null default now(),primary key(owner_id,sku),check(jsonb_typeof(data)='object'));
create table if not exists public.walmart_repricing_insights(
 owner_id uuid not null references auth.users(id) on delete cascade,sku text not null,data jsonb not null,
 seen_at timestamptz not null default now(),primary key(owner_id,sku),check(jsonb_typeof(data)='object'));
create table if not exists public.walmart_repricing_checks(
 owner_id uuid primary key references auth.users(id) on delete cascade,last_attempt_at timestamptz);
create table if not exists public.walmart_repricing_history(
 id bigint generated always as identity primary key,owner_id uuid not null references auth.users(id) on delete cascade,
 sku text not null,kind text not null,data jsonb not null,created_at timestamptz not null default now());
create index if not exists walmart_repricing_history_owner on public.walmart_repricing_history(owner_id,created_at desc);
alter table public.walmart_repricing_rules enable row level security;
alter table public.walmart_repricing_insights enable row level security;
alter table public.walmart_repricing_checks enable row level security;
alter table public.walmart_repricing_history enable row level security;
revoke all on public.walmart_repricing_rules,public.walmart_repricing_insights,public.walmart_repricing_checks,public.walmart_repricing_history from public,anon,authenticated;
grant all on public.walmart_repricing_rules,public.walmart_repricing_insights,public.walmart_repricing_checks,public.walmart_repricing_history to service_role;
grant usage,select on sequence public.walmart_repricing_history_id_seq to service_role;
create or replace function public.save_walmart_repricing_rule(p_owner uuid,p_sku text,p_data jsonb,p_version text default null)
returns void language plpgsql security invoker set search_path=public as $$
declare current_version timestamptz;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text||':walmart-repricing',0));
 if not exists(select 1 from public.walmart_wfs_inventory where owner_id=p_owner and sku=p_sku) then raise exception 'Import this WFS SKU first';end if;
 select updated_at into current_version from public.walmart_repricing_rules where owner_id=p_owner and sku=p_sku;
 if (current_version is not null and (p_version is null or current_version<>p_version::timestamptz)) or (current_version is null and p_version is not null) then raise exception 'Rule changed. Refresh before saving again';end if;
 insert into public.walmart_repricing_rules(owner_id,sku,data) values(p_owner,p_sku,p_data)
 on conflict(owner_id,sku) do update set data=excluded.data,updated_at=clock_timestamp();
 insert into public.walmart_repricing_history(owner_id,sku,kind,data) values(p_owner,p_sku,'rule_saved',p_data);
end $$;
create or replace function public.claim_walmart_repricing_check(p_owner uuid)
returns boolean language plpgsql security invoker set search_path=public as $$
declare last_attempt timestamptz;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text||':walmart-repricing',0));
 select last_attempt_at into last_attempt from public.walmart_repricing_checks where owner_id=p_owner;
 if last_attempt>now()-interval '32 seconds' then return false;end if;
 insert into public.walmart_repricing_checks(owner_id,last_attempt_at) values(p_owner,clock_timestamp())
 on conflict(owner_id) do update set last_attempt_at=excluded.last_attempt_at;
 return true;
end $$;
create or replace function public.record_walmart_repricing_insight(p_owner uuid,p_sku text,p_data jsonb)
returns void language plpgsql security invoker set search_path=public as $$
begin
 if not exists(select 1 from public.walmart_wfs_inventory where owner_id=p_owner and sku=p_sku) then raise exception 'WFS SKU not found';end if;
 insert into public.walmart_repricing_insights(owner_id,sku,data) values(p_owner,p_sku,p_data)
 on conflict(owner_id,sku) do update set data=excluded.data,seen_at=clock_timestamp();
 insert into public.walmart_repricing_history(owner_id,sku,kind,data) values(p_owner,p_sku,'insight_checked',p_data);
end $$;
revoke all on function public.save_walmart_repricing_rule(uuid,text,jsonb,text),public.claim_walmart_repricing_check(uuid),public.record_walmart_repricing_insight(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.save_walmart_repricing_rule(uuid,text,jsonb,text),public.claim_walmart_repricing_check(uuid),public.record_walmart_repricing_insight(uuid,text,jsonb) to service_role;
