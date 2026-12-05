-- Run after walmart_repricing.sql. Disabled by default. No prices change when this is installed.
create table if not exists public.walmart_repricing_automation(
 owner_id uuid not null references auth.users(id) on delete cascade,sku text not null,enabled boolean not null default false,
 source_data jsonb not null,market_data jsonb,
 mode text not null check(mode in ('sandbox','live')),rule_version timestamptz not null,
 approved_min numeric(12,2) not null,approved_max numeric(12,2) not null,expected_price numeric(12,2) not null,
 expires_at timestamptz not null,last_checked_at timestamptz,last_changed_at timestamptz,
 state text not null default 'idle' check(state in ('idle','checking','prepared','pending','uncertain')),
 token uuid,locked_until timestamptz,pending_price numeric(12,2),pending_at timestamptz,last_reason text,
 primary key(owner_id,sku),check(approved_min>0 and approved_max>=approved_min and expected_price>0));
alter table public.walmart_repricing_automation enable row level security;
revoke all on public.walmart_repricing_automation from public,anon,authenticated;
grant all on public.walmart_repricing_automation to service_role;
create or replace function public.walmart_repricing_sources(p_owner uuid,p_sku text) returns jsonb
language sql security invoker set search_path=public as $$
 select jsonb_build_object('productCost',(select unit_cogs from public.walmart_product_costs where owner_id=p_owner and sku=p_sku),'feeProfile',(select data from public.walmart_fee_assumptions where owner_id=p_owner and sku=p_sku));
$$;
revoke all on function public.walmart_repricing_sources(uuid,text) from public,anon,authenticated;
grant execute on function public.walmart_repricing_sources(uuid,text) to service_role;
create or replace function public.arm_walmart_repricing(p_owner uuid,p_sku text,p_version text,p_mode text,p_min numeric,p_max numeric,p_current numeric,p_expires timestamptz,p_sources jsonb)
returns void language plpgsql security invoker set search_path=public as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text||':walmart-repricing',0));
 if not exists(select 1 from public.profiles where user_id=p_owner) then raise exception 'Account not admitted';end if;
 if not exists(select 1 from public.walmart_repricing_rules where owner_id=p_owner and sku=p_sku and updated_at=p_version::timestamptz) then raise exception 'Rule changed';end if;
 if p_sources is distinct from public.walmart_repricing_sources(p_owner,p_sku) then raise exception 'Cost sources changed';end if;
 if p_mode not in ('sandbox','live') or p_min<=0 or p_max<p_min or p_current<p_min or p_current>p_max or p_expires<=now() or p_expires>now()+interval '7 days 1 minute' then raise exception 'Invalid automation band';end if;
 if exists(select 1 from public.walmart_repricing_automation where owner_id=p_owner and sku=p_sku and (state in ('prepared','pending','uncertain') or locked_until>now())) then raise exception 'Review the pending or uncertain update before rearming';end if;
 insert into public.walmart_repricing_automation(owner_id,sku,enabled,mode,rule_version,approved_min,approved_max,expected_price,expires_at,source_data)
 values(p_owner,p_sku,true,p_mode,p_version::timestamptz,p_min,p_max,p_current,p_expires,p_sources)
 on conflict(owner_id,sku) do update set enabled=true,source_data=excluded.source_data,mode=excluded.mode,rule_version=excluded.rule_version,approved_min=excluded.approved_min,approved_max=excluded.approved_max,expected_price=excluded.expected_price,expires_at=excluded.expires_at,state='idle',token=null,locked_until=null,pending_price=null,pending_at=null,last_reason='Automation armed';
 insert into public.walmart_repricing_history(owner_id,sku,kind,data) values(p_owner,p_sku,'automation_enabled',jsonb_build_object('mode',p_mode,'minimum',p_min,'maximum',p_max,'expiresAt',p_expires));
end $$;
create or replace function public.stop_walmart_repricing(p_owner uuid,p_sku text default null)
returns void language plpgsql security invoker set search_path=public as $$
begin
 update public.walmart_repricing_automation set enabled=false,last_reason='Stopped by owner' where owner_id=p_owner and (p_sku is null or sku=p_sku);
 insert into public.walmart_repricing_history(owner_id,sku,kind,data) values(p_owner,coalesce(p_sku,'*'),'automation_stopped','{}');
end $$;
create or replace function public.claim_walmart_repricing_jobs(p_mode text)
returns setof public.walmart_repricing_automation language plpgsql security invoker set search_path=public as $$
declare job record;lease uuid;
begin
 -- A prepared request may already have reached Walmart. Never replay it after a crash.
 update public.walmart_repricing_automation set enabled=false,state='uncertain',last_reason='An earlier price request has an uncertain outcome; review in Walmart.' where state='prepared' and locked_until<now();
 update public.walmart_repricing_automation a set enabled=false,last_reason='Expired approval, mode, cost sources or rules changed; rearm after review' where enabled and (expires_at<=now() or mode<>p_mode or source_data is distinct from public.walmart_repricing_sources(a.owner_id,a.sku) or not exists(select 1 from public.walmart_repricing_rules r where r.owner_id=a.owner_id and r.sku=a.sku and r.updated_at=a.rule_version));
 -- At most one due SKU per owner and two owners per invocation. Oldest checks run first.
 for job in select * from (select distinct on(a.owner_id) a.owner_id,a.sku,a.last_checked_at from public.walmart_repricing_automation a where a.enabled and a.mode=p_mode and (a.locked_until is null or a.locked_until<now()) and a.state<>'prepared' and (a.last_checked_at is null or a.last_checked_at<now()-interval '5 minutes') and (a.state='pending' or a.last_changed_at is null or a.last_changed_at<now()-interval '30 minutes') order by a.owner_id,a.last_checked_at nulls first,a.sku) q order by q.last_checked_at nulls first,q.owner_id limit 2 loop
  if not pg_try_advisory_xact_lock(hashtextextended(job.owner_id::text||':walmart-repricing',0)) then continue;end if;
  if exists(select 1 from public.walmart_repricing_checks where owner_id=job.owner_id and last_attempt_at>now()-interval '32 seconds') then continue;end if;
  lease:=gen_random_uuid();
  insert into public.walmart_repricing_checks(owner_id,last_attempt_at) values(job.owner_id,clock_timestamp()) on conflict(owner_id) do update set last_attempt_at=excluded.last_attempt_at;
  return query update public.walmart_repricing_automation set token=lease,locked_until=now()+interval '2 minutes',last_checked_at=now(),state=case when state='pending' then 'pending' else 'checking' end where owner_id=job.owner_id and sku=job.sku and enabled and (locked_until is null or locked_until<now()) returning *;
 end loop;
end $$;
create or replace function public.prepare_walmart_repricing_write(p_owner uuid,p_sku text,p_token uuid,p_mode text,p_price numeric,p_data jsonb)
returns boolean language plpgsql security invoker set search_path=public as $$
begin
 update public.walmart_repricing_automation a set state='prepared',pending_price=p_price,pending_at=clock_timestamp()
 where owner_id=p_owner and sku=p_sku and token=p_token and locked_until>now() and enabled and mode=p_mode and state='checking' and expires_at>now() and p_price between approved_min and approved_max and p_price>0 and p_price=round(p_price,2)
 and source_data=public.walmart_repricing_sources(p_owner,p_sku)
 and exists(select 1 from public.profiles where user_id=p_owner)
 and exists(select 1 from public.walmart_repricing_rules r where r.owner_id=a.owner_id and r.sku=a.sku and r.updated_at=a.rule_version);
 if not found then return false;end if;
 insert into public.walmart_repricing_history(owner_id,sku,kind,data) values(p_owner,p_sku,'price_prepared',p_data||jsonb_build_object('price',p_price,'mode',p_mode));
 return true;
end $$;
create or replace function public.finish_walmart_repricing_job(p_owner uuid,p_sku text,p_token uuid,p_outcome text,p_reason text,p_data jsonb)
returns void language plpgsql security invoker set search_path=public as $$
declare previous public.walmart_repricing_automation;
begin
 select * into previous from public.walmart_repricing_automation where owner_id=p_owner and sku=p_sku and token=p_token for update;
 if not found then raise exception 'Automation lease changed';end if;
 if p_outcome not in ('hold','accepted','verified','uncertain','paused') then raise exception 'Invalid outcome';end if;
 if p_outcome='accepted' and previous.state<>'prepared' then raise exception 'Price was not prepared';end if;
 if p_outcome='verified' and previous.state<>'pending' then raise exception 'No pending price';end if;
 if previous.state='pending' and p_outcome not in ('verified','uncertain','hold') then raise exception 'Pending price must be verified or reviewed';end if;
 if previous.state='prepared' and p_outcome not in ('accepted','uncertain') then raise exception 'Prepared price requires outcome review';end if;
 update public.walmart_repricing_automation set enabled=case when p_outcome in ('uncertain','paused') then false else enabled end,state=case p_outcome when 'accepted' then 'pending' when 'uncertain' then 'uncertain' else case when previous.state='pending' and p_outcome='hold' then 'pending' else 'idle' end end,
 market_data=coalesce(p_data->'insight',market_data),
 expected_price=case when p_outcome='verified' then pending_price else expected_price end,
 pending_price=case when p_outcome in ('accepted','uncertain') or previous.state='pending' and p_outcome='hold' then pending_price else null end,pending_at=case when p_outcome in ('accepted','uncertain') or previous.state='pending' and p_outcome='hold' then pending_at else null end,
 last_changed_at=case when p_outcome='accepted' then now() else last_changed_at end,last_reason=left(p_reason,500),token=null,locked_until=null where owner_id=p_owner and sku=p_sku and token=p_token;
 insert into public.walmart_repricing_history(owner_id,sku,kind,data) values(p_owner,p_sku,'automation_'||p_outcome,p_data||jsonb_build_object('reason',left(p_reason,500),'mode',previous.mode));
end $$;
revoke all on function public.arm_walmart_repricing(uuid,text,text,text,numeric,numeric,numeric,timestamptz,jsonb),public.stop_walmart_repricing(uuid,text),public.claim_walmart_repricing_jobs(text),public.prepare_walmart_repricing_write(uuid,text,uuid,text,numeric,jsonb),public.finish_walmart_repricing_job(uuid,text,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.arm_walmart_repricing(uuid,text,text,text,numeric,numeric,numeric,timestamptz,jsonb),public.stop_walmart_repricing(uuid,text),public.claim_walmart_repricing_jobs(text),public.prepare_walmart_repricing_write(uuid,text,uuid,text,numeric,jsonb),public.finish_walmart_repricing_job(uuid,text,uuid,text,text,jsonb) to service_role;
create table if not exists public.walmart_repricing_dispatches(request_id bigint primary key,created_at timestamptz not null default now());
alter table public.walmart_repricing_dispatches enable row level security;
revoke all on public.walmart_repricing_dispatches from public,anon,authenticated;
grant all on public.walmart_repricing_dispatches to service_role;
create or replace function public.invoke_walmart_repricing_checks() returns bigint
language plpgsql security definer set search_path=public,pg_temp as $$
declare target text;secret text;bypass text;request bigint;
begin
 select decrypted_secret into target from vault.decrypted_secrets where name='soul_repricing_url';
 select decrypted_secret into secret from vault.decrypted_secrets where name='soul_repricing_secret';
 select decrypted_secret into bypass from vault.decrypted_secrets where name='soul_repricing_bypass';
 if target is null or secret is null then raise exception 'Repricing scheduler is not configured';end if;
 request:=net.http_get(url:=target,headers:=jsonb_build_object('Authorization','Bearer '||secret)||case when bypass is not null then jsonb_build_object('x-vercel-protection-bypass',bypass) else '{}'::jsonb end,timeout_milliseconds:=55000);
 insert into walmart_repricing_dispatches(request_id) values(request);delete from walmart_repricing_dispatches where created_at<now()-interval '2 days';return request;
end $$;
create or replace function public.configure_walmart_repricing_checks(p_origin text,p_secret text,p_bypass text default null) returns bigint
language plpgsql security definer set search_path=public,pg_temp as $$
declare pair record;existing uuid;job bigint;
begin
 if p_origin is null or p_origin !~ '^https://[a-zA-Z0-9.-]+$' or p_secret is null or length(p_secret)<16 then raise exception 'Invalid scheduler configuration';end if;
 perform pg_advisory_xact_lock(hashtextextended('soul:repricing-config',0));
 for pair in select * from (values ('soul_repricing_url',p_origin||'/api/walmart/repricing/cron'),('soul_repricing_secret',p_secret),('soul_repricing_bypass',p_bypass)) as x(name,value) loop
  select id into existing from vault.secrets where name=pair.name;
  if existing is not null and pair.value is null then delete from vault.secrets where id=existing;
  elsif existing is null and pair.value is not null then perform vault.create_secret(pair.value,pair.name);
  elsif pair.value is not null then perform vault.update_secret(existing,pair.value);end if;
 end loop;
 select cron.schedule('soul-walmart-repricing-minute','* * * * *','select public.invoke_walmart_repricing_checks();') into job;
 return job;
end $$;
revoke all on function public.invoke_walmart_repricing_checks(),public.configure_walmart_repricing_checks(text,text,text) from public,anon,authenticated;
grant execute on function public.invoke_walmart_repricing_checks(),public.configure_walmart_repricing_checks(text,text,text) to service_role;
notify pgrst,'reload schema';
create or replace function public.review_walmart_repricing_outcome(p_owner uuid,p_sku text,p_mode text,p_current numeric)
returns void language plpgsql security invoker set search_path=public as $$
declare previous public.walmart_repricing_automation;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text||':walmart-repricing',0));
 select * into previous from public.walmart_repricing_automation where owner_id=p_owner and sku=p_sku for update;
 if not found or previous.mode<>p_mode or previous.state not in ('prepared','pending','uncertain') or previous.locked_until>now() or previous.pending_at is null or previous.pending_at>now()-interval '15 minutes' or p_current<=0 then raise exception 'Wait for the update window and review the current price in Walmart';end if;
 update public.walmart_repricing_automation set enabled=false,state='idle',expected_price=p_current,pending_price=null,pending_at=null,token=null,locked_until=null,last_reason='Current price checked after manual review. Rearm separately to resume.' where owner_id=p_owner and sku=p_sku;
 insert into public.walmart_repricing_history(owner_id,sku,kind,data) values(p_owner,p_sku,'automation_reviewed',jsonb_build_object('current',p_current,'mode',p_mode));
end $$;
revoke all on function public.review_walmart_repricing_outcome(uuid,text,text,numeric) from public,anon,authenticated;
grant execute on function public.review_walmart_repricing_outcome(uuid,text,text,numeric) to service_role;

create or replace function public.walmart_repricing_schedule_status() returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare response record;queued timestamptz;
begin
 select max(created_at) into queued from walmart_repricing_dispatches;
 select r.status_code,r.created,r.timed_out into response from net._http_response r join walmart_repricing_dispatches d on d.request_id=r.id order by d.created_at desc limit 1;
 return jsonb_build_object('scheduled',exists(select 1 from cron.job where jobname='soul-walmart-repricing-minute' and active),'queuedAt',queued,'responseAt',response.created,'httpStatus',response.status_code,'timedOut',response.timed_out);
end $$;
revoke all on function public.walmart_repricing_schedule_status() from public,anon,authenticated;
grant execute on function public.walmart_repricing_schedule_status() to service_role;
