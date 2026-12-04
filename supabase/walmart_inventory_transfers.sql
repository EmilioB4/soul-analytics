-- Run after walmart_inventory.sql. Atomic, owner-scoped moves; no sales/COGS changes.
create or replace function public.transfer_walmart_inventory(p_owner uuid,p_id text,p_version text,p_quantity integer,p_shipment text)
returns void language plpgsql security invoker set search_path=public as $$
declare source public.walmart_inventory_lots%rowtype; moved jsonb; remainder jsonb; new_id text;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text||':walmart-inventory',0));
 select * into source from public.walmart_inventory_lots where owner_id=p_owner and external_id=p_id for update;
 if source.external_id is null or source.updated_at<>p_version::timestamptz then raise exception 'Inventory changed. Refresh before sending again.';end if;
 if source.data->>'stage'<>'received' then raise exception 'Only at-home stock can be sent to WFS.';end if;
 if p_quantity is null or p_quantity<1 or p_quantity>(source.data->>'left')::integer then raise exception 'Quantity exceeds at-home stock.';end if;
 if p_shipment is null or length(trim(p_shipment))=0 or length(p_shipment)>180 then raise exception 'Shipment ID is required.';end if;
 perform set_config('app.inventory_reason','Sent '||p_quantity||' units to WFS shipment '||trim(p_shipment),true);
 if p_quantity=(source.data->>'left')::integer and (source.data->>'sold')::integer=0 then
  update public.walmart_inventory_lots set data=data||jsonb_build_object('stage','sent_to_wfs','wfs_shipment',trim(p_shipment),'location','On the way to WFS'),updated_at=clock_timestamp() where owner_id=p_owner and external_id=p_id;
 else
  new_id:='transfer-'||gen_random_uuid()::text;
  moved:=source.data||jsonb_build_object('id',new_id,'qty',p_quantity::text,'sold','0','left',p_quantity::text,'stage','sent_to_wfs','status','bought','wfs_shipment',trim(p_shipment),'location','On the way to WFS');
  remainder:=source.data||jsonb_build_object('qty',((source.data->>'qty')::integer-p_quantity)::text,'left',((source.data->>'left')::integer-p_quantity)::text);
  update public.walmart_inventory_lots set data=remainder,updated_at=clock_timestamp() where owner_id=p_owner and external_id=p_id;
  insert into public.walmart_inventory_lots(owner_id,external_id,data) values(p_owner,new_id,moved);
 end if;
end $$;
revoke all on function public.transfer_walmart_inventory(uuid,text,text,integer,text) from public,anon,authenticated;
grant execute on function public.transfer_walmart_inventory(uuid,text,text,integer,text) to service_role;
-- Persist confirmed receipt so a later API failure never moves received stock backwards.
create or replace function public.reconcile_walmart_inventory_receipts(p_owner uuid)
returns void language plpgsql security invoker set search_path=public as $$
begin
 if to_regclass('public.wfs_shipments') is null then return;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text||':walmart-inventory',0));
 perform set_config('app.inventory_reason','Walmart confirmed linked WFS shipment fully received',true);
 update public.walmart_inventory_lots l set data=l.data||jsonb_build_object('stage','at_wfs','location','At WFS'),updated_at=clock_timestamp()
 from public.wfs_shipments s where l.owner_id=p_owner and s.owner_id=l.owner_id and l.data->>'stage'='sent_to_wfs' and l.data->>'wfs_shipment'=s.shipment_id
 and (s.data->>'status' in ('RECEIVED','COMPLETED') or (coalesce((s.data->>'units')::numeric,0)>0 and (s.data->>'received')::numeric>=(s.data->>'units')::numeric));
end $$;
revoke all on function public.reconcile_walmart_inventory_receipts(uuid) from public,anon,authenticated;
grant execute on function public.reconcile_walmart_inventory_receipts(uuid) to service_role;
