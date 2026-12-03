-- Run once after the existing Walmart/account setup. No inventory balances or costs are changed.
begin;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net;
create extension if not exists supabase_vault;
create table if not exists public.wfs_shipment_settings(
 owner_id uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default false, alerts_enabled boolean not null default false,
 webhook_encrypted text, enabled_at timestamptz not null default now(), initialized_at timestamptz,
 last_attempt_at timestamptz,last_success_at timestamptz,last_error text,lock_token uuid,locked_until timestamptz,
 check(not alerts_enabled or (enabled and webhook_encrypted is not null))
);
create table if not exists public.wfs_shipments(
 owner_id uuid not null references auth.users(id) on delete cascade,shipment_id text not null,data jsonb not null,
 milestones jsonb not null default '[]',last_seen_at timestamptz not null default now(),primary key(owner_id,shipment_id)
);
create table if not exists public.wfs_shipment_events(
 owner_id uuid not null references auth.users(id) on delete cascade,shipment_id text not null,
 milestone text not null check(milestone in ('created','arrived','checked_in')),payload jsonb not null,
 state text not null check(state in ('baseline','pending','sending','sent','uncertain')),attempts int not null default 0,
 retry_at timestamptz,message_id text,delivery_token uuid,updated_at timestamptz not null default now(),
 primary key(owner_id,shipment_id,milestone)
);
create index if not exists wfs_shipments_pending_idx on public.wfs_shipment_events(owner_id,state,retry_at);
create table if not exists public.wfs_shipment_dispatches(request_id bigint primary key,created_at timestamptz not null default now());
alter table public.wfs_shipment_settings enable row level security;
alter table public.wfs_shipments enable row level security;
alter table public.wfs_shipment_events enable row level security;
alter table public.wfs_shipment_dispatches enable row level security;
revoke all on public.wfs_shipment_settings,public.wfs_shipments,public.wfs_shipment_events,public.wfs_shipment_dispatches from public,anon,authenticated;
grant all on public.wfs_shipment_settings,public.wfs_shipments,public.wfs_shipment_events,public.wfs_shipment_dispatches to service_role;
create or replace function public.save_wfs_shipment_settings(p_owner uuid,p_enabled boolean,p_alerts boolean,p_webhook text) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare old public.wfs_shipment_settings;
begin
 if not exists(select 1 from profiles where user_id=p_owner) then raise exception 'Account not admitted';end if;
 select * into old from wfs_shipment_settings where owner_id=p_owner for update;
 if p_alerts and (not p_enabled or p_webhook is null) then raise exception 'Enable tracking and save a webhook first';end if;
 insert into wfs_shipment_settings(owner_id,enabled,alerts_enabled,webhook_encrypted) values(p_owner,p_enabled,p_alerts,p_webhook)
 on conflict(owner_id) do update set enabled=excluded.enabled,alerts_enabled=excluded.alerts_enabled,webhook_encrypted=excluded.webhook_encrypted,
 enabled_at=case when excluded.alerts_enabled and not wfs_shipment_settings.alerts_enabled then now() else wfs_shipment_settings.enabled_at end,
 initialized_at=case when excluded.alerts_enabled and not wfs_shipment_settings.alerts_enabled then null else wfs_shipment_settings.initialized_at end,
 lock_token=null,locked_until=null;
 if not p_alerts or not coalesce(old.alerts_enabled,false) or old.webhook_encrypted is distinct from p_webhook then
  update wfs_shipment_events set state='baseline',updated_at=now() where owner_id=p_owner and state='pending';
 end if;
end $$;
create or replace function public.claim_wfs_shipment_check(p_owner uuid,p_token uuid,p_manual boolean default false) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not exists(select 1 from profiles where user_id=p_owner) then update wfs_shipment_settings set enabled=false,alerts_enabled=false where owner_id=p_owner;return false;end if;
 insert into wfs_shipment_settings(owner_id) values(p_owner) on conflict do nothing;
 update wfs_shipment_settings set lock_token=p_token,locked_until=now()+interval '3 minutes',last_attempt_at=now()
 where owner_id=p_owner and (enabled or p_manual) and (locked_until is null or locked_until<now())
 and (last_attempt_at is null or last_attempt_at<now()-interval '50 seconds');
 return found;
end $$;
create or replace function public.record_wfs_shipment_snapshot(p_owner uuid,p_token uuid,p_rows jsonb) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare cfg public.wfs_shipment_settings;previous public.wfs_shipments;item jsonb;stage text;baseline boolean;created timestamptz;arrival timestamptz;
begin
 select * into cfg from wfs_shipment_settings where owner_id=p_owner and lock_token=p_token and locked_until>now() for update;
 if not found or not exists(select 1 from profiles where user_id=p_owner) then raise exception 'Shipment lease expired';end if;
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>5010 then raise exception 'Invalid shipment batch';end if;
 for item in select value from jsonb_array_elements(p_rows) loop
  if coalesce(length(item->>'id'),0)<1 or length(item->>'id')>180 or jsonb_typeof(item->'milestones') is distinct from 'array' then raise exception 'Invalid shipment';end if;
  if exists(select 1 from jsonb_array_elements_text(item->'milestones') x where x not in ('created','arrived','checked_in')) then raise exception 'Invalid milestone';end if;
  select * into previous from wfs_shipments where owner_id=p_owner and shipment_id=item->>'id' for update;
  created:=nullif(item->>'createdAt','')::timestamptz;arrival:=nullif(item->>'arrivedAt','')::timestamptz;
  for stage in select value from jsonb_array_elements_text(item->'milestones') loop
   baseline:=not cfg.alerts_enabled or cfg.initialized_at is null or
    (previous.shipment_id is null and (created is null or created<cfg.enabled_at)) or
    (stage='created' and (created is null or created<cfg.enabled_at)) or (stage='arrived' and arrival<cfg.enabled_at);
   insert into wfs_shipment_events(owner_id,shipment_id,milestone,payload,state)
   values(p_owner,item->>'id',stage,item,case when baseline then 'baseline' else 'pending' end)
   on conflict(owner_id,shipment_id,milestone) do nothing;
  end loop;
  insert into wfs_shipments(owner_id,shipment_id,data,milestones) values(p_owner,item->>'id',item,item->'milestones')
  on conflict(owner_id,shipment_id) do update set data=excluded.data||jsonb_build_object('createdAt',coalesce(nullif(excluded.data->'createdAt','null'::jsonb),wfs_shipments.data->'createdAt','null'::jsonb),'arrivedAt',coalesce(nullif(excluded.data->'arrivedAt','null'::jsonb),wfs_shipments.data->'arrivedAt','null'::jsonb)),milestones=(select coalesce(jsonb_agg(distinct value),'[]') from jsonb_array_elements(wfs_shipments.milestones||excluded.milestones) as entries(value)),last_seen_at=now();
 end loop;
 update wfs_shipment_settings set initialized_at=coalesce(initialized_at,now()),last_success_at=now(),last_error=null where owner_id=p_owner and lock_token=p_token;
end $$;
create or replace function public.claim_wfs_shipment_delivery(p_owner uuid,p_token uuid) returns setof public.wfs_shipment_events
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not exists(select 1 from wfs_shipment_settings where owner_id=p_owner and enabled and alerts_enabled and lock_token=p_token and locked_until>now()) or not exists(select 1 from profiles where user_id=p_owner) then return;end if;
 update wfs_shipment_events set state='uncertain',updated_at=now() where owner_id=p_owner and state='sending' and updated_at<now()-interval '3 minutes';
 return query update wfs_shipment_events set state='sending',attempts=attempts+1,delivery_token=p_token,updated_at=now()
 where (owner_id,shipment_id,milestone) in (select owner_id,shipment_id,milestone from wfs_shipment_events where owner_id=p_owner and state='pending' and (retry_at is null or retry_at<=now()) order by updated_at,shipment_id,case milestone when 'created' then 0 when 'arrived' then 1 else 2 end for update skip locked limit 1) returning *;
end $$;
create or replace function public.invoke_wfs_shipment_checks() returns bigint
language plpgsql security definer set search_path=public,pg_temp as $$
declare target text;secret text;bypass text;request bigint;
begin
 select decrypted_secret into target from vault.decrypted_secrets where name='soul_wfs_shipments_url';
 select decrypted_secret into secret from vault.decrypted_secrets where name='soul_wfs_shipments_secret';
 select decrypted_secret into bypass from vault.decrypted_secrets where name='soul_wfs_shipments_bypass';
 if target is null or secret is null then raise exception 'Shipment scheduler not configured';end if;
 request:=net.http_get(url:=target,headers:=jsonb_build_object('Authorization','Bearer '||secret)||case when bypass is not null then jsonb_build_object('x-vercel-protection-bypass',bypass) else '{}'::jsonb end,timeout_milliseconds:=55000);
 insert into wfs_shipment_dispatches(request_id) values(request);
 delete from wfs_shipment_dispatches where created_at<now()-interval '2 days';
 return request;
end $$;
create or replace function public.configure_wfs_shipment_checks(p_origin text,p_secret text,p_bypass text default null) returns bigint
language plpgsql security definer set search_path=public,pg_temp as $$
declare pair record;existing uuid;job bigint;
begin
 if p_origin is null or p_origin !~ '^https://[a-zA-Z0-9.-]+$' or p_secret is null or length(p_secret)<16 then raise exception 'Invalid scheduler configuration';end if;
 perform pg_advisory_xact_lock(hashtextextended('soul:wfs-shipments-config',0));
 for pair in select * from (values ('soul_wfs_shipments_url',p_origin||'/api/walmart/shipments/cron'),('soul_wfs_shipments_secret',p_secret),('soul_wfs_shipments_bypass',p_bypass)) as x(name,value) loop
  select id into existing from vault.secrets where name=pair.name;
  if existing is not null and pair.value is null then delete from vault.secrets where id=existing;
  elsif existing is null and pair.value is not null then perform vault.create_secret(pair.value,pair.name);
  elsif pair.value is not null then perform vault.update_secret(existing,pair.value);end if;
 end loop;
 select cron.schedule('soul-wfs-shipments-five-minutes','*/5 * * * *','select public.invoke_wfs_shipment_checks();') into job;
 return job;
end $$;
create or replace function public.wfs_shipment_schedule_status() returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare response record;queued timestamptz;
begin
 select max(created_at) into queued from wfs_shipment_dispatches;
 select r.status_code,r.created,r.timed_out into response from net._http_response r join wfs_shipment_dispatches d on d.request_id=r.id order by d.created_at desc limit 1;
 return jsonb_build_object('scheduled',exists(select 1 from cron.job where jobname='soul-wfs-shipments-five-minutes' and active),'queuedAt',queued,'responseAt',response.created,'httpStatus',response.status_code,'timedOut',response.timed_out);
end $$;
revoke all on function public.save_wfs_shipment_settings(uuid,boolean,boolean,text),public.claim_wfs_shipment_check(uuid,uuid,boolean),public.record_wfs_shipment_snapshot(uuid,uuid,jsonb),public.claim_wfs_shipment_delivery(uuid,uuid),public.invoke_wfs_shipment_checks(),public.configure_wfs_shipment_checks(text,text,text),public.wfs_shipment_schedule_status() from public,anon,authenticated;
grant execute on function public.save_wfs_shipment_settings(uuid,boolean,boolean,text),public.claim_wfs_shipment_check(uuid,uuid,boolean),public.record_wfs_shipment_snapshot(uuid,uuid,jsonb),public.claim_wfs_shipment_delivery(uuid,uuid),public.invoke_wfs_shipment_checks(),public.configure_wfs_shipment_checks(text,text,text),public.wfs_shipment_schedule_status() to service_role;
notify pgrst,'reload schema';
commit;
