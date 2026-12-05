-- Apply after walmart_repricing.sql and walmart_repricing_automation.sql.
-- No messages are sent by this migration. Alerts default off and only future verified live changes queue.
begin;
create table if not exists public.walmart_repricing_alert_settings(
 owner_id uuid primary key references auth.users(id) on delete cascade,enabled boolean not null default false,
 use_sale_webhook boolean not null default true,webhook_encrypted text,enabled_at timestamptz not null default now());
create table if not exists public.walmart_repricing_alert_events(
 history_id bigint primary key references public.walmart_repricing_history(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,sku text not null,payload jsonb not null,
 state text not null default 'pending' check(state in ('pending','sending','sent','uncertain','cancelled')),
 attempts integer not null default 0,delivery_token uuid,retry_at timestamptz,message_id text,last_error text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create index if not exists walmart_repricing_alert_pending on public.walmart_repricing_alert_events(state,retry_at,created_at);
alter table public.walmart_repricing_alert_settings enable row level security;
alter table public.walmart_repricing_alert_events enable row level security;
revoke all on public.walmart_repricing_alert_settings,public.walmart_repricing_alert_events from public,anon,authenticated;
grant all on public.walmart_repricing_alert_settings,public.walmart_repricing_alert_events to service_role;
create or replace function public.queue_walmart_repricing_alert() returns trigger language plpgsql security invoker set search_path=public as $$
declare before_price numeric;after_price numeric;product_name text;
begin
 if new.kind<>'automation_verified' or (new.data->>'mode') is distinct from 'live' then return new;end if;
 if jsonb_typeof(new.data->'previousPrice') is distinct from 'number' or jsonb_typeof(new.data->'newPrice') is distinct from 'number' then return new;end if;
 before_price=(new.data->>'previousPrice')::numeric;after_price=(new.data->>'newPrice')::numeric;
 if before_price<=0 or after_price<=0 or round(before_price,2)=round(after_price,2) then return new;end if;
 -- Lock consent with the event insert, so disabling alerts cannot race a fresh queued event.
 perform 1 from public.walmart_repricing_alert_settings where owner_id=new.owner_id and enabled and enabled_at<=new.created_at for share;
 if not found then return new;end if;
 select coalesce(data->>'name',new.sku) into product_name from public.walmart_wfs_inventory where owner_id=new.owner_id and sku=new.sku;
 insert into public.walmart_repricing_alert_events(history_id,owner_id,sku,payload)
 values(new.id,new.owner_id,new.sku,jsonb_build_object('sku',new.sku,'name',coalesce(product_name,new.sku),'previousPrice',before_price,'newPrice',after_price,'confirmedAt',new.created_at)) on conflict(history_id) do nothing;
 return new;
end $$;
drop trigger if exists walmart_repricing_alert on public.walmart_repricing_history;
create trigger walmart_repricing_alert after insert on public.walmart_repricing_history for each row execute function public.queue_walmart_repricing_alert();
create or replace function public.save_walmart_repricing_alerts(p_owner uuid,p_enabled boolean,p_reuse boolean,p_webhook text)
returns void language plpgsql security invoker set search_path=public as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text||':repricing-alerts',0));
 insert into public.walmart_repricing_alert_settings(owner_id,enabled,use_sale_webhook,webhook_encrypted) values(p_owner,p_enabled,p_reuse,p_webhook)
 on conflict(owner_id) do update set enabled=p_enabled,use_sale_webhook=p_reuse,webhook_encrypted=p_webhook,enabled_at=case when not walmart_repricing_alert_settings.enabled and p_enabled then now() else walmart_repricing_alert_settings.enabled_at end;
 -- Reconfiguration never silently redirects an old pending alert to a different channel.
 update public.walmart_repricing_alert_events set state='cancelled',last_error='Notification settings changed',updated_at=now() where owner_id=p_owner and state='pending';
end $$;
create or replace function public.claim_walmart_repricing_alert(p_token uuid)
returns setof public.walmart_repricing_alert_events language plpgsql security invoker set search_path=public as $$
declare target bigint;
begin
 -- A timed-out send might already be in Discord. Do not blindly send it again.
 update public.walmart_repricing_alert_events set state='uncertain',last_error='Previous delivery timed out; inspect Discord before retrying',updated_at=now() where state='sending' and updated_at<now()-interval '2 minutes';
 select e.history_id into target from public.walmart_repricing_alert_events e join public.walmart_repricing_alert_settings s on s.owner_id=e.owner_id
 where s.enabled and e.state='pending' and (e.retry_at is null or e.retry_at<=now()) order by e.created_at limit 1 for update of e skip locked;
 if target is null then return;end if;
 return query update public.walmart_repricing_alert_events set state='sending',attempts=attempts+1,delivery_token=p_token,updated_at=clock_timestamp() where history_id=target and state='pending' returning *;
end $$;
revoke all on function public.queue_walmart_repricing_alert(),public.save_walmart_repricing_alerts(uuid,boolean,boolean,text),public.claim_walmart_repricing_alert(uuid) from public,anon,authenticated;
grant execute on function public.queue_walmart_repricing_alert(),public.save_walmart_repricing_alerts(uuid,boolean,boolean,text),public.claim_walmart_repricing_alert(uuid) to service_role;
notify pgrst,'reload schema';
commit;
