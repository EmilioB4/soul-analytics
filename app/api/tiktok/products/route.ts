import {actualTikTokFinance} from '../../../../lib/tiktok-actual-finance';
import {allocateFifo,lineKey} from '../../../../lib/fifo';
import {NextRequest,NextResponse} from 'next/server';
import {db,owner} from '../../../../lib/tiktok';
export const runtime='nodejs';
const money=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
export async function GET(req:NextRequest){
 try{
  const user=await owner(req.headers.get('authorization'));
  if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
  const client=db();
  const [itemsResult,costsResult,ordersResult,finResult]=await Promise.all([
   client.from('tiktok_order_items').select('shop_id,order_id,line_id,sku_id,product_name,sku_name,sku_image,quantity,unit_sale_price,currency').eq('owner_id',user.id).limit(5000),
   client.from('tiktok_product_costs').select('shop_id,sku_id,unit_cogs').eq('owner_id',user.id).limit(5000),
   client.from('tiktok_orders').select('shop_id,order_id,status,created_at').eq('owner_id',user.id).limit(5000),
   client.from('tiktok_order_finance').select('shop_id,order_id,settlement_amount,revenue_amount,fee_and_tax_amount,shipping_cost_amount,currency').eq('owner_id',user.id).limit(5000)
  ]);
  if(itemsResult.error||costsResult.error||ordersResult.error||finResult.error)return NextResponse.json({error:'Product/finance tables unavailable. Run supabase/product_finance.sql first.'},{status:503});
  const costs=new Map((costsResult.data||[]).map(c=>[`${c.shop_id}::${c.sku_id}`,Number(c.unit_cogs)]));
  const {data:lots,error:lotsError}=await client.from('tiktok_inventory_batches').select('id,shop_id,sku_id,acquired_on,quantity,unit_cost').eq('owner_id',user.id).limit(5000);
  if(lotsError)throw Error('Run supabase/fifo_batches.sql first');
  const fifo=allocateFifo(itemsResult.data||[],ordersResult.data||[],lots||[],costs);
  const lotSkus=new Set((lots||[]).map(l=>`${l.shop_id}:${l.sku_id}`));
  const orders=new Map((ordersResult.data||[]).map(o=>[`${o.shop_id}:${o.order_id}`,o]));
  const eligible=(ordersResult.data||[]).filter(o=>!['UNPAID','CANCELLED','CANCELED'].includes(String(o.status).toUpperCase()));
  const actual=actualTikTokFinance(itemsResult.data||[],eligible,finResult.data||[],fifo.allocations);
  const products=new Map<string,any>();
  for(const line of itemsResult.data||[]){
   const order=orders.get(`${line.shop_id}:${line.order_id}`);if(!order||['UNPAID','CANCELLED','CANCELED'].includes(String(order.status).toUpperCase()))continue;
   const value=actual.lines.get(lineKey(line)),allocation=fifo.allocations.get(lineKey(line)),key=`${line.shop_id}:${line.sku_id}`;
   const p=products.get(key)||{shopId:line.shop_id,skuId:line.sku_id,name:line.product_name,variant:line.sku_name||'',image:line.sku_image||null,quantity:0,sales:0,unitCost:lotSkus.has(key)?null:costs.get(`${line.shop_id}::${line.sku_id}`)??null,currency:line.currency,orders:[]};
   p.quantity+=Number(line.quantity);if(line.unit_sale_price==null)p.sales=null;else if(p.sales!==null)p.sales+=Number(line.quantity)*Number(line.unit_sale_price);
   p.orders.push({orderId:line.order_id,date:order.created_at,status:order.status,quantity:Number(line.quantity),unitPrice:line.unit_sale_price,subtotal:value?.sales??null,currency:line.currency,allocatedCogs:allocation?.cost??null,costMethod:allocation?.method||'Missing',estimatedProfit:value?.profit??null,feeAmount:value?.fees??null,feePercent:value?.feePercent??null,feeBasis:value?.feeBasis??null,shippingAmount:value?.shipping??null,netProceeds:value?.net??null,adjustments:value?.adjustments??null,financeStatus:value?.status||'awaiting',feeAllocated:value?.allocated||false});
   products.set(key,p);
  }
  const listing=[...products.values()].map(p=>{
   const covered=p.orders.filter((o:any)=>o.estimatedProfit!==null),sum=(key:string)=>money(covered.reduce((n:number,o:any)=>n+Number(o[key]||0),0));
   return {...p,sales:p.sales===null?null:money(p.sales),avgPrice:p.sales!==null&&p.quantity>0?money(p.sales/p.quantity):null,totalCogs:covered.length?sum('allocatedCogs'):null,estimatedFee:covered.length?sum('feeAmount'):null,estimatedProfit:covered.length?sum('estimatedProfit'):null,coveredSales:sum('subtotal'),coveredLines:covered.length,pendingFinanceOrders:new Set(p.orders.filter((o:any)=>o.financeStatus!=='settled').map((o:any)=>o.orderId)).size,costMethod:lotSkus.has(`${p.shopId}:${p.skuId}`)?'FIFO':'Fixed',fifoRemaining:fifo.remaining.get(`${p.shopId}::${p.skuId}`)??null,orders:p.orders.sort((a:any,b:any)=>String(b.date).localeCompare(String(a.date)))};
  }).sort((a,b)=>b.quantity-a.quantity);
  const summary=actual.summary;
  return NextResponse.json({products:listing,metrics:{feeRate:null,estimatedProductSales:summary.sales,estimatedTikTokFees:summary.fees,estimatedCOGS:summary.cogs,estimatedProfit:summary.profit,shippingExpense:summary.shipping,otherAdjustments:summary.adjustments,financeCoveredLines:summary.coveredLines,pendingFinanceOrders:summary.pendingOrders,profitIsPartial:summary.partial,shippingCoveredOrders:new Set(listing.flatMap(p=>p.orders.filter((o:any)=>o.financeStatus==='settled').map((o:any)=>o.orderId))).size,shippingMissingOrders:summary.pendingOrders,pricedProductCount:listing.filter(p=>p.coveredLines>0).length,missingCostProductCount:listing.filter(p=>p.orders.some((o:any)=>o.allocatedCogs===null)).length,orderItems:(itemsResult.data||[]).length,financeRecords:(finResult.data||[]).length,limitReached:[itemsResult.data,ordersResult.data,finResult.data,lots].some(x=>(x||[]).length===5000)}});
 }catch{return NextResponse.json({error:'Unable to retrieve product profitability'},{status:503});}
}
export async function PUT(req:NextRequest){
 try{
  const user=await owner(req.headers.get('authorization'));
  if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
  const body=await req.json();
  if(typeof body.shopId!=='string'||typeof body.skuId!=='string'||!body.shopId||!body.skuId||body.shopId.length>200||body.skuId.length>200)return NextResponse.json({error:'Invalid product identifier'},{status:400});
  if(typeof body.unitCost!=='number'||!Number.isFinite(body.unitCost)||body.unitCost<0||body.unitCost>1000000||Math.abs(Math.round(body.unitCost*100)-body.unitCost*100)>0.00001)return NextResponse.json({error:'Enter a nonnegative cost with no more than two decimal places'},{status:400});
  const client=db();
  const {data:existing,error:lookupError}=await client.from('tiktok_order_items').select('sku_id').eq('owner_id',user.id).eq('shop_id',body.shopId).eq('sku_id',body.skuId).limit(1);
  if(lookupError)return NextResponse.json({error:'Products table unavailable'},{status:503});
  if(!existing?.length)return NextResponse.json({error:'Product not found in your imported shop orders'},{status:404});
  const {error}=await client.from('tiktok_product_costs').upsert({owner_id:user.id,shop_id:body.shopId,sku_id:body.skuId,unit_cogs:body.unitCost,updated_at:new Date().toISOString()},{onConflict:'owner_id,shop_id,sku_id'});
  if(error)throw Error('Could not save COGS');
  return NextResponse.json({saved:true});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Could not save cost'},{status:500});}
}
