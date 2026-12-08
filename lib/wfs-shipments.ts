// Walmart US inbound shipments. Keep reported status separate from inferred UI progress.
export const WFS_SHIPMENTS_SOURCE='https://developer.walmart.com/us-marketplace/docs/retrieve-inbound-shipment-details';
export type ShipmentMilestone='created'|'arrived'|'checked_in';
export type WfsShipment={id:string;inboundOrderId:string;status:string;warehouse:string;createdAt:string|null;expectedAt:string|null;arrivedAt:string|null;units:number|null;received:number|null;carrier:string;tracking:string[];milestones:ShipmentMilestone[]};
const text=(v:unknown,max=180)=>typeof v==='string'?v.slice(0,max):'';
const date=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(v)&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
const count=(v:unknown)=>v!==null&&v!==undefined&&v!==''&&Number.isSafeInteger(Number(v))&&Number(v)>=0?Number(v):null;
export function normalizeWfsShipment(raw:unknown,now=Date.now()):WfsShipment{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Walmart returned an invalid shipment.');const r=raw as Record<string,any>;
 const id=text(r.shipmentId),status=text(r.status,80).trim().toUpperCase().replace(/[ -]+/g,'_');if(!id||!status)throw Error('Walmart returned a shipment without its ID or status.');
 const createdAt=date(r.createdDate),delivery=date(r.actualDeliveryDate),arrivedAt=delivery&&Date.parse(delivery)<=now&&!['TRANSFER_IN_PROGRESS','MOVED'].includes(status)?delivery:null,received=count(r.receivedUnits);
 const milestones:ShipmentMilestone[]=['created'];
 // ETA is never arrival evidence. TRANSFER_IN_PROGRESS is not arrival at the destination FC.
 if(arrivedAt||['ARRIVED','DELIVERED'].includes(status))milestones.push('arrived');
 // Receiving is a proxy for check-in, not a separately reported dock check-in timestamp.
 if(['CHECKED_IN','RECEIVING_IN_PROGRESS','RECEIVING','RECEIVED','COMPLETED'].includes(status)||(received!==null&&received>0))milestones.push('checked_in');
 return {id,inboundOrderId:text(r.inboundOrderId),status,warehouse:text(r.shipToAddress?.fcName),createdAt,expectedAt:date(r.updatedExpectedDeliveryDate)||date(r.expectedDeliveryDate),arrivedAt,units:count(r.shipmentUnits),received,carrier:text(r.carrierName),tracking:(Array.isArray(r.trackingNo)?r.trackingNo:[]).filter((v:unknown)=>typeof v==='string').slice(0,30).map((v:string)=>v.slice(0,150)),milestones};
}
export async function downloadWfsShipments(read:(path:string)=>Promise<unknown>,since:string,budgetMs=25000){
 const start=Date.now(),rows=new Map<string,WfsShipment>(),limit=50;let expected:number|null=null;
 for(let offset=0;offset<5000;offset+=limit){
  if(Date.now()-start>budgetMs)throw Error('Shipment lookup timed out before all pages arrived; saved shipments were kept.');
  const json=await read('/v3/fulfillment/inbound-shipments?'+new URLSearchParams({offset:String(offset),limit:String(limit),fromCreateDate:since,toCreateDate:new Date().toISOString()}));
  if(!json||typeof json!=='object'||Array.isArray(json))throw Error('Walmart returned an invalid shipment response.');const data=json as {payload?:unknown;headers?:{totalCount?:unknown}};
  if(!Array.isArray(data.payload))throw Error('Walmart shipment payload is missing; no status changes were recorded.');
  if(data.headers?.totalCount!==undefined){const total=Number(data.headers.totalCount);if(!Number.isSafeInteger(total)||total<0)throw Error('Walmart returned an invalid shipment count.');if(expected!==null&&expected!==total)throw Error('Shipment list changed during pagination. Retry the check.');expected=total;}
  for(const raw of data.payload){const row=normalizeWfsShipment(raw);if(rows.has(row.id))throw Error('Walmart repeated a shipment across pages. Retry the check.');rows.set(row.id,row);}
  if(expected!==null&&rows.size>=expected){if(rows.size!==expected)throw Error('Shipment count does not match Walmart pagination.');return [...rows.values()];}
  if(data.payload.length<limit){if(expected!==null&&rows.size!==expected)throw Error('Shipment lookup was incomplete; saved statuses were kept.');return [...rows.values()];}
 }
 throw Error('More than 5,000 recent shipments returned. Shipment check stopped without recording a partial snapshot.');
}
export const shipmentStatusLabel=(status:string)=>status.toLowerCase().replaceAll('_',' ').replace(/^./,s=>s.toUpperCase());
export function shipmentAlertMessage(shipment:WfsShipment,milestone:ShipmentMilestone,siteUrl?:string|null){
 const logo=(siteUrl||'https://soul-analytics.vercel.app').replace(/\/$/,'')+'/soul-iridescent-logo.jpg';
 const title=milestone==='created'?'WFS shipment created':milestone==='arrived'?'WFS shipment arrived':'WFS receiving detected';
 const safe=(v:string)=>v.replace(/[@`*_~|<>]/g,'').slice(0,900)||'Not reported';
 return {username:'WFS shipment alert',avatar_url:logo,allowed_mentions:{parse:[]},embeds:[{title,color:milestone==='created'?0xa68ce9:milestone==='arrived'?0x42c9cf:0x48d5a8,description:milestone==='checked_in'?'Walmart reports receiving activity. This confirms receipt/receiving, not a separate dock check-in timestamp.':milestone==='arrived'?'Walmart reports delivery to the fulfillment center.':'A new inbound shipment was detected after tracking began.',fields:[{name:'Shipment',value:safe(shipment.id),inline:true},{name:'Warehouse',value:safe(shipment.warehouse),inline:true},{name:'Reported status',value:safe(shipmentStatusLabel(shipment.status)),inline:true},{name:'Units received / expected',value:`${shipment.received??'—'} / ${shipment.units??'—'}`,inline:true},{name:'Inbound order',value:safe(shipment.inboundOrderId),inline:true},...(shipment.tracking.length?[{name:'Tracking',value:safe(shipment.tracking.join(', '))}]:[]),{name:'Manage shipment',value:`[Walmart Seller Center](https://seller.walmart.com/)${siteUrl?' · [SOUL dashboard]('+siteUrl+')':''}`}],footer:{text:'SOUL · Walmart-reported shipment milestone',icon_url:logo},timestamp:new Date().toISOString()}]};
}

export type WfsShipmentItem={sku:string;gtin:string;name:string;units:number|null;received:number|null;damaged:number|null;image?:string|null};
export async function downloadWfsShipmentItems(read:(path:string)=>Promise<unknown>,shipmentId:string){
 const rows:WfsShipmentItem[]=[],seen=new Set<string>();let total:number|null=null;
 for(let offset=0;offset<5000;offset+=50){
  const data=await read('/v3/fulfillment/inbound-shipment-items?'+new URLSearchParams({shipmentId,offset:String(offset),limit:'50'})) as {payload?:Record<string,unknown>[];headers?:{totalCount?:unknown}};
  if(!data||!Array.isArray(data.payload))throw Error('Shipment items were not returned by Walmart.');
  if(data.headers?.totalCount!==undefined){const n=count(data.headers.totalCount);if(n===null||total!==null&&total!==n)throw Error('Shipment item count changed. Retry loading.');total=n;}
  for(const item of data.payload){
   if(item.shipmentId!==shipmentId||!text(item.sku))throw Error('Walmart returned an item without a matching shipment and SKU.');
   const key=JSON.stringify([item.sku,item.gtin]);if(seen.has(key))throw Error('Shipment item pages overlapped. Retry loading.');seen.add(key);
   rows.push({sku:text(item.sku),gtin:text(item.gtin),name:text(item.itemDesc,400)||text(item.sku),units:count(item.itemQty),received:count(item.receivedQty),damaged:count(item.damagedQty)});
  }
  if(total!==null&&rows.length>=total){if(rows.length!==total)throw Error('Shipment item count does not match.');return rows;}
  if(data.payload.length<50){if(total!==null&&rows.length!==total)throw Error('Shipment items are incomplete.');return rows;}
 }
 throw Error('Shipment item list exceeded the supported limit.');
}
export function sortWfsShipments<T extends {data:WfsShipment}>(rows:T[]):T[]{
 const closed=(s:string)=>/CANCEL|CLOSED|FAILED|RECEIVED|COMPLETED/.test(s);
 return [...rows].sort((a,b)=>Number(closed(a.data.status))-Number(closed(b.data.status))||(b.data.createdAt||'').localeCompare(a.data.createdAt||'')||b.data.id.localeCompare(a.data.id));
}
