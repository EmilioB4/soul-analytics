-- Platform webhook center: run this whole file once after the existing account/payout setup.
-- Keeps current Walmart webhook settings and existing payout history.

-- platform_sale_alerts.sql
-- Independent TikTok, eBay, Amazon and Whatnot sale destinations and delivery queues.
-- Walmart keeps its existing authoritative settings/worker. Run once; safe to rerun.
begin;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net;
create extension if not exists supabase_vault;
create table if not exists public.platform_sale_alert_settings (
 owner_id uuid not null references auth.users(id) on delete cascade,
 platform text not null check(platform in('tiktok','ebay','amazon','whatnot')),
 webhook_encrypted text not null,
 enabled boolean not null default false,
 enabled_at timestamptz not null default now(),
 initialized_at timestamptz,last_attempt_at timestamptz,last_checked_at timestamptz,last_source_sync_at timestamptz,last_error text,
 check_token uuid,locked_until timestamptz,
 primary key(owner_id,platform)
);
alter table public.platform_sale_alert_settings add column if not exists last_source_sync_at timestamptz;
create table if not exists public.platform_sale_alert_events (
 owner_id uuid not null,
 platform text not null,
 source_id text not null,
 payload jsonb not null,
 activation_at timestamptz not null,
 sold_at timestamptz,
 state text not null check(state in('baseline','pending','sending','sent','uncertain','cancelled')),
 attempts integer not null default 0,
 retry_at timestamptz,delivery_token uuid,locked_until timestamptz,
 message_id text,last_error text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(owner_id,platform,source_id),
 foreign key(owner_id,platform) references public.platform_sale_alert_settings(owner_id,platform) on delete cascade
);
create index if not exists platform_sales_pending on public.platform_sale_alert_events(owner_id,platform,state,retry_at);
create table if not exists public.platform_sale_alert_dispatches(request_id bigint primary key,created_at timestamptz not null default now());
alter table public.platform_sale_alert_settings enable row level security;
alter table public.platform_sale_alert_events enable row level security;
alter table public.platform_sale_alert_dispatches enable row level security;
-- The browser never receives ciphertext, raw webhook URLs or scheduler secrets.
revoke all on public.platform_sale_alert_settings,public.platform_sale_alert_events,public.platform_sale_alert_dispatches from public,anon,authenticated;
grant all on public.platform_sale_alert_settings,public.platform_sale_alert_events,public.platform_sale_alert_dispatches to service_role;
create or replace function public.save_platform_sale_alerts(p_owner uuid,p_platform text,p_webhook text,p_enabled boolean) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare previous public.platform_sale_alert_settings; reset_activation boolean;
begin
 if p_platform is null or p_platform not in('tiktok','ebay','amazon','whatnot') or p_enabled is null or p_webhook is null or length(p_webhook)<1 or not exists(select 1 from public.profiles where user_id=p_owner) then raise exception 'Invalid sale alert settings';end if;
 perform pg_advisory_xact_lock(hashtextextended('soul:platform-sales:'||p_owner::text||':'||p_platform,0));
 select * into previous from public.platform_sale_alert_settings where owner_id=p_owner and platform=p_platform for update;
 reset_activation:=p_enabled and (not coalesce(previous.enabled,false) or previous.webhook_encrypted is distinct from p_webhook);
 insert into public.platform_sale_alert_settings(owner_id,platform,webhook_encrypted,enabled) values(p_owner,p_platform,p_webhook,p_enabled)
 on conflict(owner_id,platform) do update set webhook_encrypted=excluded.webhook_encrypted,enabled=excluded.enabled,
 enabled_at=case when reset_activation then now() else platform_sale_alert_settings.enabled_at end,
 initialized_at=case when reset_activation then null else platform_sale_alert_settings.initialized_at end,
 check_token=case when reset_activation or not p_enabled then null else platform_sale_alert_settings.check_token end,
 locked_until=case when reset_activation or not p_enabled then null else platform_sale_alert_settings.locked_until end,last_error=null;
 if reset_activation or not p_enabled then
  update public.platform_sale_alert_events set state='cancelled',last_error='Alerts disabled or destination activation changed',updated_at=now() where owner_id=p_owner and platform=p_platform and state='pending';
  update public.platform_sale_alert_events set state='uncertain',last_error='Settings changed during delivery; inspect Discord',updated_at=now() where owner_id=p_owner and platform=p_platform and state='sending';
 end if;
end $$;
create or replace function public.claim_platform_sale_check(p_owner uuid,p_platform text,p_token uuid) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if p_token is null then return false;end if;
 if not exists(select 1 from public.profiles where user_id=p_owner) then
  update public.platform_sale_alert_settings set enabled=false,last_error='Account access removed',check_token=null,locked_until=null where owner_id=p_owner and platform=p_platform;
  update public.platform_sale_alert_events set state=case when state='sending' then 'uncertain' else 'cancelled' end,last_error='Account access removed',updated_at=now() where owner_id=p_owner and platform=p_platform and state in('pending','sending');
  return false;
 end if;
 update public.platform_sale_alert_settings set check_token=p_token,locked_until=now()+interval '2 minutes',last_attempt_at=now()
 where owner_id=p_owner and platform=p_platform and enabled and (locked_until is null or locked_until<now())
 and (last_attempt_at is null or last_attempt_at<now()-interval '50 seconds') and exists(select 1 from public.profiles where user_id=p_owner);
 return found;
end $$;
create or replace function public.record_platform_sale_events(p_owner uuid,p_platform text,p_token uuid,p_rows jsonb) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare settings public.platform_sale_alert_settings;item jsonb;sold timestamptz;
begin
 select * into settings from public.platform_sale_alert_settings where owner_id=p_owner and platform=p_platform and enabled and check_token=p_token and locked_until>now() for update;
 if not found or not exists(select 1 from public.profiles where user_id=p_owner) then raise exception 'Sale check lease expired';end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>10000 then raise exception 'Invalid sale batch';end if;
 if (select count(distinct value->>'id') from jsonb_array_elements(p_rows))<>jsonb_array_length(p_rows) then raise exception 'Duplicate sale ids';end if;
 for item in select value from jsonb_array_elements(p_rows) loop
  if jsonb_typeof(item) is distinct from 'object' or coalesce(length(item->>'id'),0) not between 1 and 500 or coalesce(length(item->>'orderId'),0) not between 1 and 200 or coalesce(length(item->>'name'),0) not between 1 and 4000 or jsonb_typeof(item->'quantity') is distinct from 'number' or (item->>'quantity')::numeric<=0 or trunc((item->>'quantity')::numeric)<>(item->>'quantity')::numeric or jsonb_typeof(item->'price') is distinct from 'number' or (item->>'price')::numeric<0 or abs((item->>'price')::numeric)>1000000000 or (item->'profit' is not null and item->'profit'<>'null'::jsonb and jsonb_typeof(item->'profit')<>'number') then raise exception 'Invalid sale payload';end if;
  sold:=nullif(item->>'soldAt','')::timestamptz;
  -- Undated and pre-activation imports are silent. Future-dated source rows are invalid.
  if sold>now()+interval '5 minutes' then raise exception 'Sale timestamp is in the future';end if;
  insert into public.platform_sale_alert_events(owner_id,platform,source_id,payload,activation_at,sold_at,state)
  values(p_owner,p_platform,item->>'id',item,settings.enabled_at,sold,case when sold>=settings.enabled_at then 'pending' else 'baseline' end)
  on conflict(owner_id,platform,source_id) do update set payload=excluded.payload,updated_at=now()
  where platform_sale_alert_events.state='pending' and platform_sale_alert_events.activation_at=excluded.activation_at;
 end loop;
 update public.platform_sale_alert_settings set initialized_at=coalesce(initialized_at,now()),last_checked_at=now(),last_error=null where owner_id=p_owner and platform=p_platform and check_token=p_token;
end $$;
create or replace function public.claim_platform_sale_delivery(p_owner uuid,p_platform text,p_check_token uuid,p_delivery_token uuid) returns setof public.platform_sale_alert_events
language plpgsql security definer set search_path=public,pg_temp as $$
declare settings public.platform_sale_alert_settings;selected_id text;
begin
 select * into settings from public.platform_sale_alert_settings where owner_id=p_owner and platform=p_platform and enabled and check_token=p_check_token and locked_until>now() for update;
 if not found or not exists(select 1 from public.profiles where user_id=p_owner) then
  update public.platform_sale_alert_events set state='cancelled',updated_at=now(),last_error='Account access removed or alerts disabled' where owner_id=p_owner and platform=p_platform and state='pending' and not exists(select 1 from public.profiles where user_id=p_owner);
  return;
 end if;
 update public.platform_sale_alert_events set state='uncertain',last_error='Delivery lease expired; inspect Discord before retrying',updated_at=now() where owner_id=p_owner and platform=p_platform and state='sending' and locked_until<now();
 update public.platform_sale_alert_events set state='cancelled',last_error='Activation changed',updated_at=now() where owner_id=p_owner and platform=p_platform and state='pending' and activation_at<>settings.enabled_at;
 select source_id into selected_id from public.platform_sale_alert_events where owner_id=p_owner and platform=p_platform and state='pending' and activation_at=settings.enabled_at and (retry_at is null or retry_at<=now()) order by sold_at,source_id for update skip locked limit 1;
 if selected_id is null or p_delivery_token is null then return;end if;
 return query update public.platform_sale_alert_events set state='sending',attempts=attempts+1,delivery_token=p_delivery_token,locked_until=now()+interval '60 seconds',updated_at=now() where owner_id=p_owner and platform=p_platform and source_id=selected_id returning *;
end $$;
create or replace function public.invoke_platform_sale_alerts() returns bigint
language plpgsql security definer set search_path=public,pg_temp as $$
declare target text;secret text;bypass text;request bigint;
begin
 select decrypted_secret into target from vault.decrypted_secrets where name='soul_platform_sales_url';
 select decrypted_secret into secret from vault.decrypted_secrets where name='soul_platform_sales_secret';
 select decrypted_secret into bypass from vault.decrypted_secrets where name='soul_platform_sales_bypass';
 if target is null or secret is null then raise exception 'Platform sale scheduler not configured';end if;
 request:=net.http_get(url:=target,headers:=jsonb_build_object('Authorization','Bearer '||secret)||case when bypass is not null then jsonb_build_object('x-vercel-protection-bypass',bypass) else '{}'::jsonb end,timeout_milliseconds:=55000);
 insert into public.platform_sale_alert_dispatches(request_id) values(request);
 delete from public.platform_sale_alert_dispatches where created_at<now()-interval '2 days';return request;
end $$;
create or replace function public.configure_platform_sale_alerts(p_origin text,p_secret text,p_bypass text default null) returns bigint
language plpgsql security definer set search_path=public,pg_temp as $$
declare pair record;existing uuid;job bigint;
begin
 if p_origin is null or p_origin !~ '^https://[a-zA-Z0-9.-]+$' or p_secret is null or length(p_secret)<16 then raise exception 'Invalid scheduler configuration';end if;
 perform pg_advisory_xact_lock(hashtextextended('soul:platform-sales-config',0));
 for pair in select * from (values('soul_platform_sales_url',p_origin||'/api/notifications/platform-sales/cron'),('soul_platform_sales_secret',p_secret),('soul_platform_sales_bypass',p_bypass)) as x(name,value) loop
  select id into existing from vault.secrets where name=pair.name;
  if existing is not null and pair.value is null then delete from vault.secrets where id=existing;
  elsif existing is null and pair.value is not null then perform vault.create_secret(pair.value,pair.name);
  elsif pair.value is not null then perform vault.update_secret(existing,pair.value);end if;
 end loop;
 select cron.schedule('soul-platform-sales-minute','* * * * *','select public.invoke_platform_sale_alerts();') into job;return job;
end $$;
revoke all on function public.save_platform_sale_alerts(uuid,text,text,boolean),public.claim_platform_sale_check(uuid,text,uuid),public.record_platform_sale_events(uuid,text,uuid,jsonb),public.claim_platform_sale_delivery(uuid,text,uuid,uuid),public.invoke_platform_sale_alerts(),public.configure_platform_sale_alerts(text,text,text) from public,anon,authenticated;
grant execute on function public.save_platform_sale_alerts(uuid,text,text,boolean),public.claim_platform_sale_check(uuid,text,uuid),public.record_platform_sale_events(uuid,text,uuid,jsonb),public.claim_platform_sale_delivery(uuid,text,uuid,uuid),public.invoke_platform_sale_alerts(),public.configure_platform_sale_alerts(text,text,text) to service_role;
commit;

-- platform_payout_destinations.sql
-- Run after payout_notifications.sql and the existing multiuser/profile setup.
-- Keeps legacy preferences, baseline history and pending events intact.
create table if not exists public.platform_payout_destinations (
 owner_id uuid not null references auth.users(id) on delete cascade,
 platform text not null check(platform in('tiktok','walmart')),
 enabled boolean not null default false,
 webhook_encrypted text,
 updated_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,platform),
 check(not enabled or webhook_encrypted is not null)
);
alter table public.platform_payout_destinations enable row level security;
revoke all on public.platform_payout_destinations from public,anon,authenticated;
grant all on public.platform_payout_destinations to service_role;
create or replace function public.save_platform_payout_destination(p_owner uuid,p_platform text,p_enabled boolean,p_webhook text default null) returns void
language plpgsql security invoker set search_path=public as $$
declare previous public.payout_alert_settings;override_row public.platform_payout_destinations;destination text;other_platform text;other_enabled boolean;
begin
 if p_owner is null or not exists(select 1 from public.profiles where user_id=p_owner) or p_platform is null or p_platform not in('tiktok','walmart') or p_enabled is null then raise exception 'Invalid platform payout preferences';end if;
 perform pg_advisory_xact_lock(hashtextextended('soul:payout-destination:'||p_owner::text,0));
 select * into previous from public.payout_alert_settings where owner_id=p_owner for update;
 select * into override_row from public.platform_payout_destinations where owner_id=p_owner and platform=p_platform for update;
 destination:=coalesce(nullif(p_webhook,''),override_row.webhook_encrypted,previous.webhook_encrypted);
 if p_enabled and destination is null then raise exception 'Payout webhook required';end if;
 other_platform:=case when p_platform='tiktok' then 'walmart' else 'tiktok' end;
 other_enabled:=case when p_platform='tiktok' then coalesce(previous.walmart_enabled,false) else coalesce(previous.tiktok_enabled,false) end;
 -- Enabling a single platform must not silently revive a second platform that was
 -- paused by the old global switch. Preserve its prior effective disabled state.
 if p_enabled and previous.owner_id is not null and not previous.enabled and other_enabled then
  insert into public.platform_payout_destinations(owner_id,platform,enabled,webhook_encrypted)
  values(p_owner,other_platform,false,previous.webhook_encrypted)
  on conflict(owner_id,platform) do update set enabled=false,updated_at=clock_timestamp();
 end if;
 insert into public.platform_payout_destinations(owner_id,platform,enabled,webhook_encrypted)
 values(p_owner,p_platform,p_enabled,destination)
 on conflict(owner_id,platform) do update set enabled=excluded.enabled,webhook_encrypted=excluded.webhook_encrypted,updated_at=clock_timestamp();
 if previous.owner_id is null then
  if p_enabled then
   insert into public.payout_alert_settings(owner_id,webhook_encrypted,enabled,tiktok_enabled,walmart_enabled)
   values(p_owner,destination,true,p_platform='tiktok',p_platform='walmart');
  end if;
 else
  update public.payout_alert_settings set
   enabled=case when p_enabled then true when not other_enabled then false else enabled end,
   tiktok_enabled=case when p_platform='tiktok' then p_enabled else tiktok_enabled end,
   walmart_enabled=case when p_platform='walmart' then p_enabled else walmart_enabled end
  where owner_id=p_owner;
 end if;
end $$;
revoke all on function public.save_platform_payout_destination(uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.save_platform_payout_destination(uuid,text,boolean,text) to service_role;
