import {db} from './tiktok';
import {decrypt} from './tiktok-orders';
import {walmartAccessToken,walmartReport} from './walmart-api';
import {downloadWfsShipments,normalizeWfsShipment,shipmentAlertMessage,type WfsShipment,type ShipmentMilestone} from './wfs-shipments';
import {sendDiscord} from './payout-alerts';
import {payoutSiteUrl} from './payout-brand';
export async function syncWfsShipments(ownerId:string,manual=false){
 const client=db(),lease=crypto.randomUUID(),started=Date.now();
 const claim=await client.rpc('claim_wfs_shipment_check',{p_owner:ownerId,p_token:lease,p_manual:manual});
 if(claim.error)throw Error('Install supabase/wfs_shipments.sql to enable shipment tracking.');
 if(!claim.data)return {skipped:true,message:'Shipments were checked recently, tracking is disabled, or another check is running.'};
 const errors:string[]=[];let sent=0,checked=0,processed=0;
 const refresh=async()=>{
 try{
  const pending=await client.from('wfs_shipments').select('data').eq('owner_id',ownerId).not('data->>status','in','(RECEIVED,CLOSED,CANCELED,CANCELLED,CANCELLED_GDM,CANCELLED_INIT,FAILED_AND_CANCELED)').order('last_seen_at',{ascending:true}).limit(10);
  if(pending.error)throw Error('Could not load saved active shipments.');
  const token=await walmartAccessToken(ownerId,10000),since=new Date(Date.now()-180*86400000).toISOString();
  const read=(path:string)=>walmartReport(path,token,'WFS shipments',Math.max(1000,Math.min(8000,30000-(Date.now()-started))));
  const rows=await downloadWfsShipments(read,since,Math.max(1000,28000-(Date.now()-started))),ids=new Set(rows.map(r=>r.id));
  for(const saved of pending.data||[]){
   if(Date.now()-started>30000)break;const old=saved.data as WfsShipment;if(ids.has(old.id))continue;
   try{const data=await read('/v3/fulfillment/inbound-shipments?'+new URLSearchParams({shipmentId:old.id}));if(!Array.isArray(data.payload))throw Error();const matches=data.payload.filter((r:any)=>r.shipmentId===old.id);if(matches.length!==1)throw Error();rows.push(normalizeWfsShipment(matches[0]));ids.add(old.id);}catch{errors.push('Some saved active shipments could not be refreshed; their previous statuses were kept.');}
  }
  const saved=await client.rpc('record_wfs_shipment_snapshot',{p_owner:ownerId,p_token:lease,p_rows:rows});if(saved.error)throw Error('Could not record shipment changes safely.');checked=rows.length;
 }catch(e){errors.push(e instanceof Error?e.message:'Shipment source unavailable.');}
 };
 // Pending events survive a Walmart outage. Configuration is rechecked before every send.
 const deliver=async()=>{
 try{for(let n=0;n<3&&Date.now()-started<43000;n++){
  const settings=await client.from('wfs_shipment_settings').select('enabled,alerts_enabled,webhook_encrypted,lock_token').eq('owner_id',ownerId).maybeSingle();
  if(settings.error)throw Error('Could not verify shipment notification settings.');
  if(!settings.data?.enabled||!settings.data.alerts_enabled||settings.data.lock_token!==lease)break;
  const event=await client.rpc('claim_wfs_shipment_delivery',{p_owner:ownerId,p_token:lease});if(event.error)throw Error('Could not claim a shipment notification.');const row=event.data?.[0];if(!row)break;processed++;
  let delivery;try{delivery=await sendDiscord(decrypt(settings.data.webhook_encrypted),shipmentAlertMessage(row.payload as WfsShipment,row.milestone as ShipmentMilestone,payoutSiteUrl()));}catch{delivery={state:'uncertain' as const};}
  const retry=delivery.state==='retry'&&row.attempts<5,state=delivery.state==='sent'?'sent':retry?'pending':'uncertain';
  const saved=await client.from('wfs_shipment_events').update({state,message_id:delivery.state==='sent'?delivery.messageId:null,retry_at:retry?new Date(Date.now()+('retrySeconds' in delivery?delivery.retrySeconds||300:300)*1000).toISOString():null,updated_at:new Date().toISOString()}).eq('owner_id',ownerId).eq('shipment_id',row.shipment_id).eq('milestone',row.milestone).eq('state','sending').eq('delivery_token',lease);
  if(saved.error)throw Error('Delivery confirmation could not be saved. Inspect Discord before resending.');
  if(state==='sent')sent++;else{errors.push(retry?'Discord delivery was rate-limited or temporarily failed; retry queued.':'Discord delivery is uncertain or rejected; inspect the channel and webhook. This event will not be automatically resent.');break;}
 }}catch(e){errors.push(e instanceof Error?e.message:'Shipment notification processing failed.');}
 };
 // Discovery must not wait behind notification backlog or a broken webhook.
 await refresh();
 await deliver();
 const release=await client.from('wfs_shipment_settings').update({last_error:errors.length?[...new Set(errors)].join(' ').slice(0,1000):null,lock_token:null,locked_until:null}).eq('owner_id',ownerId).eq('lock_token',lease);
 if(release.error)throw Error('Could not finish the shipment check. Inspect shipment status before retrying.');
 return {checked,sent,...(errors.length?{errors:[...new Set(errors)]}:{})};
}
