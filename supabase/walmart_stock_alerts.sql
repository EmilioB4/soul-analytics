-- Run after walmart_sale_alerts.sql and walmart_wfs_inventory.sql.
-- Existing stock is a baseline: this trigger only records future positive-to-zero changes.
create table if not exists public.walmart_stock_alert_events (
 change_id bigint primary key references public.walmart_wfs_changes(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 sku text not null,payload jsonb not null,created_at timestamptz not null default now(),
 state text not null default 'pending' check(state in('pending','sending','sent','uncertain','cancelled')),
 attempts integer not null default 0,delivery_token uuid,locked_until timestamptz,retry_at timestamptz,
 message_id text,last_error text,updated_at timestamptz not null default now()
);
alter table public.walmart_stock_alert_events enable row level security;
drop policy if exists walmart_stock_alerts_read on public.walmart_stock_alert_events;
create policy walmart_stock_alerts_read on public.walmart_stock_alert_events for select to authenticated using(auth.uid()=owner_id);
grant select on public.walmart_stock_alert_events to authenticated;
grant all on public.walmart_stock_alert_events to service_role;
create or replace function public.queue_walmart_stock_alert() returns trigger
language plpgsql security invoker set search_path=public as $$
begin
 if new.before_data is not null and (new.before_data->>'available')::numeric>0 and (new.after_data->>'available')::numeric=0
 and exists(select 1 from public.walmart_wfs_inventory where owner_id=new.owner_id and sku=new.sku and not stale)
 and exists(select 1 from public.walmart_sale_alert_settings s join public.profiles p on p.user_id=s.owner_id where s.owner_id=new.owner_id and s.enabled and s.webhook_encrypted is not null and s.enabled_at<=new.changed_at) then
 insert into public.walmart_stock_alert_events(change_id,owner_id,sku,payload,created_at) values(new.id,new.owner_id,new.sku,new.after_data,new.changed_at) on conflict do nothing;
 end if;return new;
end $$;
drop trigger if exists walmart_stock_alert_change on public.walmart_wfs_changes;
create trigger walmart_stock_alert_change after insert on public.walmart_wfs_changes for each row execute function public.queue_walmart_stock_alert();
create or replace function public.claim_walmart_stock_alert(p_owner uuid,p_token uuid) returns setof public.walmart_stock_alert_events
language plpgsql security invoker set search_path=public as $$
declare selected_id bigint;
begin
 -- An expired send may already have reached Discord. Do not automatically resend it.
 update public.walmart_stock_alert_events set state='uncertain',last_error='Delivery lease expired; inspect Discord before retrying',updated_at=now() where owner_id=p_owner and state='sending' and locked_until<now();
 update public.walmart_stock_alert_events e set state='cancelled',updated_at=now() where e.owner_id=p_owner and e.state='pending' and not exists(select 1 from public.walmart_sale_alert_settings s join public.profiles p on p.user_id=s.owner_id where s.owner_id=e.owner_id and s.enabled and s.enabled_at<=e.created_at);
 select change_id into selected_id from public.walmart_stock_alert_events where owner_id=p_owner and state='pending' and (retry_at is null or retry_at<=now()) order by created_at,change_id for update skip locked limit 1;
 if selected_id is null then return;end if;
 return query update public.walmart_stock_alert_events set state='sending',attempts=attempts+1,delivery_token=p_token,locked_until=now()+interval '60 seconds',updated_at=now() where change_id=selected_id returning *;
end $$;
revoke all on function public.queue_walmart_stock_alert(),public.claim_walmart_stock_alert(uuid,uuid) from public,anon,authenticated;
grant execute on function public.queue_walmart_stock_alert(),public.claim_walmart_stock_alert(uuid,uuid) to service_role;
create index if not exists walmart_stock_alert_pending on public.walmart_stock_alert_events(owner_id,created_at) where state='pending';
-- Reuse the sale channel's private scheduler configuration, never put its secret in cron text.
create or replace function public.invoke_walmart_stock_checks() returns bigint
language plpgsql security definer set search_path=public,pg_temp as $$
declare target text;secret text;bypass text;
begin
 select decrypted_secret into target from vault.decrypted_secrets where name='soul_sales_url';
 select decrypted_secret into secret from vault.decrypted_secrets where name='soul_sales_secret';
 select decrypted_secret into bypass from vault.decrypted_secrets where name='soul_sales_bypass';
 if target is null or secret is null or target !~ '^https://[a-zA-Z0-9.-]+/api/notifications/sales/cron$' then return null;end if;
 target:=replace(target,'/api/notifications/sales/cron','/api/walmart/inventory/wfs/cron');
 return net.http_get(url:=target,headers:=jsonb_build_object('Authorization','Bearer '||secret)||case when bypass is not null then jsonb_build_object('x-vercel-protection-bypass',bypass) else '{}'::jsonb end,timeout_milliseconds:=55000);
end $$;
revoke all on function public.invoke_walmart_stock_checks() from public,anon,authenticated;
grant execute on function public.invoke_walmart_stock_checks() to service_role;
select cron.schedule('soul-walmart-stock-five-minutes','*/5 * * * *','select public.invoke_walmart_stock_checks();');
