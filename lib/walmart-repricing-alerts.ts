import {db} from './tiktok';
import {decrypt} from './tiktok-orders';
import {sendDiscord} from './payout-alerts';
import {payoutSiteUrl} from './payout-brand';
import {saleImageResolver} from './walmart-sale-image';
import {inventorySetImage,inventorySetNumber} from './inventory-product-images';
import {repricingMessage,type PriceChange} from './walmart-repricing-message';
export async function deliverRepricingAlert(){
 const client=db(),token=crypto.randomUUID();
 const claim=await client.rpc('claim_walmart_repricing_alert',{p_token:token});
 if(claim.error)return {state:'unavailable'};const event=claim.data?.[0];if(!event)return {state:'idle'};
 try{
  const payload=event.payload as PriceChange,item={sku:event.sku,name:payload.name};
  let image=inventorySetImage(item);
  try{const resolved=await saleImageResolver(event.owner_id,Date.now()+3500)({sku:event.sku,product_name:payload.name,order_id:'',line_id:'',quantity:0,revenue:0,fulfillment:'WFS',sold_at:null},inventorySetNumber(item)??undefined);image=resolved.image||image;}catch{/* Photos cannot block a confirmed change notification. */}
  // Read consent and the encrypted destination immediately before delivery.
  const settings=await client.from('walmart_repricing_alert_settings').select('enabled,use_sale_webhook,webhook_encrypted,enabled_at').eq('owner_id',event.owner_id).maybeSingle();
  let encrypted=settings.data?.webhook_encrypted;
  if(settings.error)throw Error('settings');
  if(!settings.data?.enabled||Date.parse(settings.data.enabled_at)>Date.parse(event.created_at)){
   await client.from('walmart_repricing_alert_events').update({state:'cancelled',last_error:'Alerts disabled or activation changed',updated_at:new Date().toISOString()}).eq('history_id',event.history_id).eq('owner_id',event.owner_id).eq('state','sending').eq('delivery_token',token);return {state:'cancelled'};
  }
  if(settings.data.use_sale_webhook){const sale=await client.from('walmart_sale_alert_settings').select('webhook_encrypted').eq('owner_id',event.owner_id).maybeSingle();if(sale.error)throw Error('destination');encrypted=sale.data?.webhook_encrypted;}
  if(!encrypted)throw Error('destination');
  const delivery=await sendDiscord(decrypt(encrypted),repricingMessage({...payload,image},payoutSiteUrl()));
  // Only an explicit rate limit is retried. Network timeouts / 5xx can be ambiguous.
  const retry=delivery.state==='retry'&&'rateLimited' in delivery&&delivery.rateLimited===true&&event.attempts<5;
  const state=delivery.state==='sent'?'sent':retry?'pending':'uncertain';
  const result=await client.from('walmart_repricing_alert_events').update({state,message_id:delivery.state==='sent'?delivery.messageId:null,retry_at:retry?new Date(Date.now()+delivery.retrySeconds*1000).toISOString():null,last_error:state==='sent'?null:retry?'Discord rate limited; retry queued':'Delivery uncertain; inspect Discord before retrying',updated_at:new Date().toISOString()}).eq('history_id',event.history_id).eq('owner_id',event.owner_id).eq('state','sending').eq('delivery_token',token);
  return {state:result.error?'uncertain':state};
 }catch{
  await client.from('walmart_repricing_alert_events').update({state:'uncertain',last_error:'Notification could not be delivered; review the saved webhook',updated_at:new Date().toISOString()}).eq('history_id',event.history_id).eq('owner_id',event.owner_id).eq('state','sending').eq('delivery_token',token);
  return {state:'uncertain'};
 }
}
