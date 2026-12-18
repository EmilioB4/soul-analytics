import {enrichPlatformSaleImage} from './platform-sale-image';
import {db} from './tiktok';
import {decrypt} from './tiktok-orders';
import {sendDiscord} from './payout-alerts';
import {payoutSiteUrl} from './payout-brand';
import {collectPlatformSales,platformSaleSourceStatus} from './platform-sale-sources';
import {platformSaleMessage,type PlatformSale} from './platform-sale-message';
import {syncPlatformSaleOrders} from './platform-sale-sync';
type Platform='tiktok'|'ebay'|'amazon'|'whatnot';
export async function checkPlatformSaleAlerts(ownerId:string,platform:Platform){
 const client=db(),token=crypto.randomUUID(),started=Date.now();
 const claim=await client.rpc('claim_platform_sale_check',{p_owner:ownerId,p_platform:platform,p_token:token});if(claim.error)return {error:'Could not claim this platform sale check.'};if(!claim.data)return {skipped:true};
 const errors:string[]=[];let sent=0,processed=0,sourceReady=false;
 const settings=()=>client.from('platform_sale_alert_settings').select('enabled,enabled_at,check_token,locked_until,webhook_encrypted').eq('owner_id',ownerId).eq('platform',platform).maybeSingle();
 try{
  const stored=await settings();if(stored.error||!stored.data?.enabled||stored.data.check_token!==token)return {skipped:true};
  const status=await platformSaleSourceStatus(ownerId,platform);sourceReady=status.ready;
  if(status.ready){
   try{await syncPlatformSaleOrders(ownerId,platform,token);}catch{errors.push('Automatic source refresh failed; available imported orders are still checked.');}
   const source=await collectPlatformSales(ownerId,platform,{since:stored.data.enabled_at});
   if(source.limited){errors.push('Source import is incomplete or exceeds its reporting limit; no new notification batch was committed.');}
   else if(source.ready){const recorded=await client.rpc('record_platform_sale_events',{p_owner:ownerId,p_platform:platform,p_token:token,p_rows:source.sales});if(recorded.error)throw Error('record');}
  }
  // Each loop rechecks consent, ownership admission and the current destination before send.
  for(let i=0;i<3&&Date.now()-started<45000;i++){
   const consent=await settings();if(consent.error||!consent.data?.enabled||consent.data.check_token!==token||Date.parse(consent.data.locked_until)<=Date.now())break;
   const admitted=await client.from('profiles').select('user_id').eq('user_id',ownerId).maybeSingle();if(admitted.error)throw Error('admission');if(!admitted.data){await client.from('platform_sale_alert_events').update({state:'cancelled',last_error:'Account access removed',updated_at:new Date().toISOString()}).eq('owner_id',ownerId).eq('platform',platform).eq('state','pending');break;}
   const deliveryToken=crypto.randomUUID(),next=await client.rpc('claim_platform_sale_delivery',{p_owner:ownerId,p_platform:platform,p_check_token:token,p_delivery_token:deliveryToken});if(next.error)throw Error('delivery claim');const event=next.data?.[0];if(!event)break;processed++;
   const current=await settings(),currentAdmission=await client.from('profiles').select('user_id').eq('user_id',ownerId).maybeSingle();
   if(current.error||currentAdmission.error||!current.data?.enabled||current.data.check_token!==token||!currentAdmission.data||Date.parse(current.data.enabled_at)!==Date.parse(event.activation_at)){
    await client.from('platform_sale_alert_events').update({state:current.error||currentAdmission.error?'uncertain':'cancelled',last_error:'Consent or account access changed before delivery',updated_at:new Date().toISOString()}).eq('owner_id',ownerId).eq('platform',platform).eq('source_id',event.source_id).eq('state','sending').eq('delivery_token',deliveryToken);break;
   }
   let delivery;try{const payload=await enrichPlatformSaleImage(ownerId,platform,event.payload as PlatformSale,started+45000);const latest=await settings(),admission=await client.from('profiles').select('user_id').eq('user_id',ownerId).maybeSingle();if(latest.error||admission.error||!admission.data||!latest.data?.enabled||latest.data.check_token!==token||Date.parse(latest.data.locked_until)<=Date.now()||latest.data.webhook_encrypted!==current.data.webhook_encrypted)throw Error('Destination changed');delivery=await sendDiscord(decrypt(latest.data.webhook_encrypted),platformSaleMessage(platform,payload,payoutSiteUrl()));}catch{delivery={state:'uncertain' as const};}
   const retry=delivery.state==='retry'&&'rateLimited' in delivery&&delivery.rateLimited===true&&event.attempts<5,state=delivery.state==='sent'?'sent':retry?'pending':'uncertain';
   const seconds='retrySeconds' in delivery&&Number.isFinite(delivery.retrySeconds)?Math.min(86400,Math.max(1,Number(delivery.retrySeconds))):60;
   const saved=await client.from('platform_sale_alert_events').update({state,message_id:delivery.state==='sent'?delivery.messageId:null,retry_at:retry?new Date(Date.now()+seconds*1000).toISOString():null,last_error:state==='sent'?null:retry?'Discord rate limited; retry queued':'Delivery uncertain; inspect Discord before retrying',updated_at:new Date().toISOString()}).eq('owner_id',ownerId).eq('platform',platform).eq('source_id',event.source_id).eq('state','sending').eq('delivery_token',deliveryToken);
   if(saved.error){errors.push('Delivery confirmation could not be saved; inspect Discord before retrying.');break;}
   if(state==='sent')sent++;else{if(!retry)errors.push('Discord delivery is uncertain. Review the saved webhook and channel.');break;}
  }
 }catch{errors.push('Sale notification processing failed. Check this platform’s imported orders and delivery history.');}
 finally{await client.from('platform_sale_alert_settings').update({last_error:errors.length?errors.join(' ').slice(0,500):null,check_token:null,locked_until:null}).eq('owner_id',ownerId).eq('platform',platform).eq('check_token',token);}
 return {sent,processed,sourceReady,...(errors.length?{errors}:{})};
}
