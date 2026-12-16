import {db} from './tiktok';
import {decrypt} from './tiktok-orders';
import {sendDiscord} from './payout-alerts';
import {payoutSiteUrl} from './payout-brand';
import {saleImageResolver} from './walmart-sale-image';
import {walmartStockMessage} from './walmart-stock-message';
import type {WfsItem} from './walmart-wfs';
export async function deliverWalmartStockAlert(ownerId:string){try{return await deliver(ownerId);}catch{return {state:'unavailable'};}}
async function deliver(ownerId:string){
 const client=db(),token=crypto.randomUUID();
 const claim=await client.rpc('claim_walmart_stock_alert',{p_owner:ownerId,p_token:token});
 if(claim.error)return {state:'setupRequired'};const event=claim.data?.[0];if(!event)return {state:'idle'};
 const finish=async(values:Record<string,unknown>)=>client.from('walmart_stock_alert_events').update({...values,updated_at:new Date().toISOString()}).eq('owner_id',ownerId).eq('change_id',event.change_id).eq('state','sending').eq('delivery_token',token);
 try{
  const item=event.payload as WfsItem;
  let image:string|null=null,productUrl:string|null=null;
  try{const product=await saleImageResolver(ownerId,Date.now()+2500)({sku:event.sku,product_name:item.name,order_id:'',line_id:'',quantity:0,revenue:0,fulfillment:'WFS',sold_at:null});image=product.image||null;productUrl=product.product_url||null;}catch{/* An unavailable image does not suppress a stock alert. */}
  const settings=await client.from('walmart_sale_alert_settings').select('enabled,enabled_at,webhook_encrypted').eq('owner_id',ownerId).maybeSingle();
  if(settings.error)throw Error('Settings unavailable');
  if(!settings.data?.enabled||Date.parse(settings.data.enabled_at)>Date.parse(event.created_at)){await finish({state:'cancelled'});return {state:'cancelled'};}
  if(!settings.data.webhook_encrypted)throw Error('Destination unavailable');
  const delivery=await sendDiscord(decrypt(settings.data.webhook_encrypted),walmartStockMessage(item,image,productUrl,event.created_at,payoutSiteUrl()));
  const retry=delivery.state==='retry'&&'rateLimited' in delivery&&delivery.rateLimited===true&&event.attempts<5;
  const state=delivery.state==='sent'?'sent':retry?'pending':'uncertain';
  const saved=await finish({state,message_id:delivery.state==='sent'?delivery.messageId:null,retry_at:retry?new Date(Date.now()+delivery.retrySeconds*1000).toISOString():null,last_error:state==='sent'?null:retry?'Discord rate limited; retry queued':'Delivery uncertain; inspect Discord before retrying'});
  return {state:saved.error?'uncertain':state};
 }catch{await finish({state:'uncertain',last_error:'Notification failed; review the saved sale webhook'});return {state:'uncertain'};}
}
