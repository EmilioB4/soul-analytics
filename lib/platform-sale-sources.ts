import {whatnotItemProfit} from './whatnot-item-profit';
import {db} from './tiktok';
import {allocateFifo,lineKey,type SaleLine} from './fifo';
import {actualTikTokFinance} from './tiktok-actual-finance';
import {summarizeFinances,type AccountingOrder,type EbayTransaction} from './ebay-finances';
import {amazonSummary,type AmazonTransaction} from './amazon-finance';
import type {PlatformSale,PlatformName} from './platform-sale-message';
export type {PlatformSale,PlatformName} from './platform-sale-message';
export type PlatformSourceResult={sales:PlatformSale[];events:PlatformSale[];ready:boolean;note?:string;limited:boolean;complete:boolean};
const round=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
const valid=(value:unknown):value is number=>(typeof value==='number'||typeof value==='string'&&value.trim()!=='')&&Number.isFinite(Number(value));
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
const stamp=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
const qty=(v:unknown)=>valid(v)&&Number.isSafeInteger(Number(v))&&Number(v)>0?Number(v):null;
const asObject=(v:unknown):Record<string,any>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,any>:{};
const statusPaid=(status:unknown)=>!/(?:UNPAID|CANCEL|FAILED|PENDING_PAYMENT|ON_HOLD)/i.test(String(status));
const sinceMatch=(soldAt:string,since?:string)=>!since||Date.parse(soldAt)>=Date.parse(since);
function result(sales:PlatformSale[],limited:boolean,note?:string,ready=true):PlatformSourceResult{return {sales,events:sales,ready,note,limited,complete:!limited};}
function joined(lines:{sku?:string;name?:string;quantity?:number}[]){return {sku:lines.map(l=>l.sku||'Unavailable').join(', ').slice(0,500),name:(lines[0]?.name||'Product')+(lines.length>1?` + ${lines.length-1} more item${lines.length===2?'':'s'}`:'')};}
// Source readiness is intentionally cheap. It never fetches provider credentials or calls providers.
export async function platformSaleSourceStatus(ownerId:string,platform:PlatformName):Promise<{ready:boolean;note:string}>{
 const client=db();try{
  if(platform==='ebay'){const response=await client.from('ebay_connections').select('account_id').eq('owner_id',ownerId).maybeSingle();return {ready:!response.error&&!!response.data?.account_id,note:response.error?'Install eBay accounting setup first.':response.data?.account_id?'Uses imported eBay orders and financial transactions.':'Connect eBay and import paid orders first.'};}
  if(platform==='whatnot'){const [orders,ledger,connection]=await Promise.all([client.from('whatnot_orders').select('external_id').eq('owner_id',ownerId).limit(1),client.from('whatnot_ledger').select('ledger_transaction_id').eq('owner_id',ownerId).limit(1),client.from('whatnot_connections').select('owner_id').eq('owner_id',ownerId).maybeSingle()]);return {ready:!orders.error&&!ledger.error&&!!(connection.data||orders.data?.length||ledger.data?.length),note:orders.error||ledger.error?'Install Whatnot order and financial report setup first.':'Uses recorded earnings and per-item COGS when exact product identifiers are available.'};}
  if(platform==='tiktok'){const [orders,connection]=await Promise.all([client.from('tiktok_orders').select('order_id').eq('owner_id',ownerId).limit(1),client.from('tiktok_connections').select('owner_id').eq('owner_id',ownerId).maybeSingle()]);return {ready:!orders.error&&!!(connection.data||orders.data?.length),note:orders.error?'Install TikTok order setup first.':connection.data?'TikTok orders refresh in the background about every five minutes.':'Connect TikTok Shop to refresh new sales.'};}
  const table='amazon_transactions',column='id';
  const response=await client.from(table).select(column).eq('owner_id',ownerId).limit(1);return {ready:!response.error&&!!response.data?.length,note:response.error?'Install this platform’s data setup first.':response.data?.length?'Alerts describe imported Amazon posted order activity; the live API connection is still pending.':'Amazon API connection is pending. You can prepare its channel now.'};
 }catch{return {ready:false,note:'The platform’s imported sales are unavailable.'};}
}
export async function collectPlatformSales(ownerId:string,platform:PlatformName,options:{since?:string}={}):Promise<PlatformSourceResult>{
 if(options.since&&!stamp(options.since))throw Error('Invalid sale activation date.');
 const client=db(),started=Date.now();let limited=false;
 async function read(table:string,columns:string,keys:string[],accountId?:string){const records:any[]=[];for(let offset=0;offset<20000;offset+=1000){if(Date.now()-started>18000){limited=true;break;}let query=client.from(table).select(columns).eq('owner_id',ownerId);if(accountId)query=query.eq('account_id',accountId);for(const key of keys)query=query.order(key);const response=await query.range(offset,offset+999);if(response.error)throw Error('Could not read complete '+platform+' sale data. Import/setup may be required.');records.push(...response.data||[]);if((response.data||[]).length<1000)return records;if(offset===19000)limited=true;}return records;}
 if(platform==='tiktok'){
  const [orders,lines,finance,costs,lots]=await Promise.all([read('tiktok_orders','shop_id,order_id,status,created_at,currency,product_subtotal',['shop_id','order_id']),read('tiktok_order_items','shop_id,order_id,line_id,sku_id,product_id,product_name,sku_image,quantity,currency,unit_sale_price',['shop_id','order_id','line_id']),read('tiktok_order_finance','shop_id,order_id,currency,revenue_amount,fee_and_tax_amount,shipping_cost_amount,settlement_amount',['shop_id','order_id']),read('tiktok_product_costs','shop_id,sku_id,unit_cogs',['shop_id','sku_id']),read('tiktok_inventory_batches','id,shop_id,sku_id,acquired_on,quantity,unit_cost',['id'])]);
  const allocations=allocateFifo(lines,orders,lots,new Map(costs.map(c=>[c.shop_id+'::'+c.sku_id,Number(c.unit_cogs)]))).allocations,actual=actualTikTokFinance(lines,orders,finance,allocations),byOrder=new Map<string,any[]>();
  for(const line of lines){const key=line.shop_id+':'+line.order_id;byOrder.set(key,[...(byOrder.get(key)||[]),line]);}
  const sales:PlatformSale[]=[];
  for(const order of orders){if(!statusPaid(order.status)||!['AWAITING_SHIPMENT','AWAITING_COLLECTION','IN_TRANSIT','DELIVERED','COMPLETED','PARTIALLY_SHIPPING','PARTIALLY_SHIPPED','SHIPPED'].includes(String(order.status).toUpperCase()))continue;const soldAt=stamp(order.created_at);if(soldAt&&!sinceMatch(soldAt,options.since))continue;const key=order.shop_id+':'+order.order_id,items=byOrder.get(key)||[];
   if(!soldAt||!items.length||items.some(l=>l.currency!=='USD'||!qty(l.quantity)||!valid(l.unit_sale_price)||Number(l.unit_sale_price)<0)){limited=true;continue;}
   const quantity=items.reduce((n,l)=>n+Number(l.quantity),0),price=order.currency==='USD'&&valid(order.product_subtotal)?Number(order.product_subtotal):items.reduce((n,l)=>n+Number(l.unit_sale_price)*Number(l.quantity),0),rows=items.map(l=>actual.lines.get(lineKey(l as SaleLine))),hasProfit=rows.every(r=>r?.profit!=null),profit=hasProfit?round(rows.reduce((n,r)=>n+r!.profit!,0)):null,first=items[0];
   sales.push({id:'tiktok:'+key,orderId:order.order_id,...joined(items.map(l=>({sku:l.sku_id,name:l.product_name}))),quantity,price:round(price),fulfillment:'Not reported',soldAt,image:items.length===1?first.sku_image:null,productUrl:items.length===1&&/^\d+$/.test(first.product_id||'')?'https://www.tiktok.com/view/product/'+first.product_id:null,profit,profitNotes:hasProfit?['Posted order settlement minus FIFO/saved product costs. External expenses may still change profit.']:['Awaiting complete actual order charges or product costs.'],manageUrl:'https://seller-us.tiktok.com/order'});
  }
  return result(sales,limited,limited?'TikTok sales are incomplete; no alert cutoff was advanced.':orders.length?'Uses imported TikTok orders and actual statements.':'Import TikTok orders first.',orders.length>0);
 }
 if(platform==='ebay'){
  const connection=await client.from('ebay_connections').select('account_id').eq('owner_id',ownerId).maybeSingle();if(connection.error)throw Error('Could not read eBay source connection.');const accountId=connection.data?.account_id;if(!accountId)return result([],false,'Connect eBay first.',false);
  const [orders,costs,financial]=await Promise.all([read('ebay_orders','order_id,data,shipping_cost,shipping_mode,packaging_cost',['order_id'],accountId),read('ebay_product_costs','sku,unit_cost',['sku'],accountId),read('ebay_transactions','data',['transaction_type','transaction_id'],accountId)]),transactions=financial.map(r=>r.data as EbayTransaction),sales:PlatformSale[]=[];
  for(const order of orders as AccountingOrder[]){const value=order.data;if(!value||value.cancelled||!['PAID','PARTIALLY_REFUNDED','FULLY_REFUNDED'].includes(value.status))continue;const soldAt=stamp(value.createdAt);if(soldAt&&!sinceMatch(soldAt,options.since))continue;
   if(!soldAt||value.currency!=='USD'||!valid(value.revenue)||Number(value.revenue)<0||!Array.isArray(value.lines)||!value.lines.length||value.lines.some(l=>!qty(l.quantity))){limited=true;continue;}
   const linked=transactions.filter(t=>t.orderId===order.order_id),accounting=summarizeFinances(linked,[order],costs,'1970-01-01','9999-12-31',true),profit=accounting.profit,first=value.lines[0],listing=first.listingId||/^item:(\d{1,30})$/.exec(first.sku)?.[1],extra=first as typeof first&{image?:string;imageUrl?:string};
   sales.push({id:'ebay:'+accountId+':'+order.order_id,orderId:order.order_id,...joined(value.lines.map(l=>({sku:l.sku,name:l.title}))),quantity:value.lines.reduce((n,l)=>n+l.quantity,0),price:round(value.revenue),fulfillment:'Seller fulfilled',soldAt,image:value.lines.length===1?extra.image||extra.imageUrl||null:null,productUrl:value.lines.length===1&&/^\d{1,30}$/.test(listing||'')?'https://www.ebay.com/itm/'+listing:null,profit,profitNotes:[...(profit===null?accounting.issues:[]),...accounting.warnings,...(profit!==null?['Actual posted order proceeds minus COGS, labels and entered packaging; account-wide charges excluded.']:[])].slice(0,5),manageUrl:'https://www.ebay.com/sh/ord/?filter=status:ALL_ORDERS'});
  }
  return result(sales,limited,limited?'eBay imports exceed a safe read limit; no alert cutoff was advanced.':'Uses imported paid eBay orders; images appear only when saved native images are available.');
 }
 if(platform==='amazon'){
  const [raw,costs,expenses,inventory]=await Promise.all([read('amazon_transactions','id,data',['posted_date','id']),read('amazon_product_costs','sku,unit_cogs',['sku']),read('amazon_order_expenses','transaction_id,label_cost',['transaction_id']),read('amazon_inventory','sku,fulfillment,data',['sku','fulfillment'])]);
  const transactions=raw.map(r=>r.data as AmazonTransaction),costMap=Object.fromEntries(costs.map(c=>[c.sku,Number(c.unit_cogs)])),expenseMap=Object.fromEntries(expenses.map(e=>[e.transaction_id,Number(e.label_cost)])),groups=new Map<string,AmazonTransaction[]>(),sales:PlatformSale[]=[];
  for(const transaction of transactions)if(transaction.kind==='order'){if(!transaction.order_id){limited=true;continue;}const group=groups.get(transaction.order_id)||[];group.push(transaction);groups.set(transaction.order_id,group);}
  for(const [orderId,items] of groups){const soldAt=stamp(items.map(i=>i.posted_at).sort()[0]);if(soldAt&&!sinceMatch(soldAt,options.since))continue;if(!soldAt||items.some(i=>i.currency!=='USD'||!qty(i.quantity)||!valid(i.sales))){limited=true;continue;}
   const summary=amazonSummary(transactions.filter(t=>t.order_id===orderId),costMap,expenseMap,'1970-01-01','9999-12-31'),first=items[0],stock=asObject(inventory.find(r=>r.sku===first.sku&&r.fulfillment===first.fulfillment)?.data),image=asObject(first).image||stock.image||null,asin=first.asin||text(stock.asin);
   sales.push({id:'amazon:'+orderId,orderId,...joined(items.map(i=>({sku:i.sku,name:i.name}))),quantity:items.reduce((n,i)=>n+i.quantity,0),price:round(items.reduce((n,i)=>n+i.sales,0)),fulfillment:[...new Set(items.map(i=>i.fulfillment))].join(' + '),soldAt,image:items.length===1?image:null,productUrl:items.length===1&&/^[A-Z0-9]{10}$/.test(asin)?'https://www.amazon.com/dp/'+asin:null,profit:summary.profit,profitNotes:[...(summary.missingCosts?['Product costs are missing.']:[]),...(summary.missingShipping?['FBM postage is not entered.']:[]),...(summary.unknown?['An order transaction needs classification.']:[]),'Imported posted order charges; account-wide fees and future adjustments are excluded.'],manageUrl:'https://sellercentral.amazon.com/orders-v3/order/'+encodeURIComponent(orderId)});
  }
  return result(sales,limited,limited?'Amazon imported financial history is incomplete; no alert cutoff was advanced.':raw.length?'Uses imported Amazon posted orders; SP-API automatic order polling is not connected.':'Import Amazon financial orders first.',raw.length>0);
 }
 const [orders,ledger]=await Promise.all([read('whatnot_orders','external_id,status,created_at,raw_record',['external_id']),read('whatnot_ledger','ledger_transaction_id,order_id,transaction_type,currency,amount,sale_price,quantity_sold,completed_at',['ledger_transaction_id'])]);
 let itemCosts:any[]=[];try{itemCosts=await read('whatnot_product_costs','identifier_type,identifier,unit_cogs',['identifier_type','identifier']);}catch{/* Missing per-item setup keeps profit unknown, not zero. */}
 const rawOrders=new Map(orders.map(o=>[o.external_id,o])),groups=new Map<string,any[]>(),sales:PlatformSale[]=[];
 for(const row of ledger)if(row.transaction_type==='ORDER_EARNINGS'){if(!row.order_id){limited=true;continue;}groups.set(row.order_id,[...(groups.get(row.order_id)||[]),row]);}
 for(const order of orders){if(groups.has(order.external_id)||!/(?:PAID|COMPLETED|SHIPPED|DELIVERED)/i.test(order.status)||!statusPaid(order.status))continue;const raw=asObject(order.raw_record);if(raw.currency==='USD'&&valid(raw.sale_price)&&qty(raw.quantity)){groups.set(order.external_id,[{currency:'USD',sale_price:Number(raw.sale_price),quantity_sold:Number(raw.quantity),completed_at:order.created_at}]);}}
 // Whatnot raw orders often omit their final price/quantity. Only a complete earnings
 // row or explicit raw line values are usable; a row is never assumed to equal one unit.
 for(const [orderId,earnings] of groups){const saved=rawOrders.get(orderId),raw=asObject(saved?.raw_record);if(saved&&!statusPaid(saved.status))continue;const soldAt=stamp(saved?.created_at)||stamp(earnings.map(r=>r.completed_at).filter(Boolean).sort()[0]);if(soldAt&&!sinceMatch(soldAt,options.since))continue;
  const rawItems=Array.isArray(raw.line_items)?raw.line_items:Array.isArray(raw.items)?raw.items:[],quantity=earnings.every(r=>qty(r.quantity_sold))?earnings.reduce((n,r)=>n+Number(r.quantity_sold),0):rawItems.length&&rawItems.every((l:any)=>qty(l.quantity))?rawItems.reduce((n:number,l:any)=>n+Number(l.quantity),0):qty(raw.quantity);
  if(!soldAt||!quantity||earnings.some(r=>r.currency!=='USD'||!valid(r.sale_price)||Number(r.sale_price)<0)){limited=true;continue;}
  const first=asObject(rawItems[0]||raw.product),name=text(raw.product_name)||text(raw.title)||text(raw.name)||text(first.title)||text(first.name)||'Whatnot order '+orderId,sku=text(raw.sku)||text(first.sku)||'Unavailable',image=text(raw.image_url)||text(first.image_url)||text(asObject(first.image).url)||null;
  const itemProfit=whatnotItemProfit(raw,quantity,earnings,itemCosts,ledger.filter(r=>r.order_id===orderId));
  sales.push({id:'whatnot:'+orderId,orderId,sku,name,quantity,price:round(earnings.reduce((n,r)=>n+Number(r.sale_price),0)),fulfillment:'Whatnot shipping',soldAt,image,productUrl:text(raw.product_url)||text(first.url)||null,profit:itemProfit.profit,profitNotes:[itemProfit.note],manageUrl:'https://www.whatnot.com/dashboard/orders'});
 }
 return result(sales,limited,limited?'Whatnot imported sale quantities or timestamps are incomplete; no alert cutoff was advanced.':groups.size?'Uses recorded order earnings and exact per-item COGS; stream totals stay separate.':'Import Whatnot earnings reports with quantities first.',groups.size>0);
}
