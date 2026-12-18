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
