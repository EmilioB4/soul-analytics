import {loadDailySummaryInput} from './walmart-daily-data';
import {walmartDailyProfit} from './walmart-daily-profit';
import {walmartToday} from './walmart-period';
import type {DailyInput} from './walmart-daily-summary';
import type {WalmartSaleEvent} from './walmart-sale-message';
// Cache only within this owner's cron check. Profit lookups never suppress sales.
export function saleProfitResolver(ownerId:string,deadline:number){
 const cache=new Map<string,Promise<DailyInput>>();
 return async(sale:WalmartSaleEvent):Promise<WalmartSaleEvent>=>{
  const unavailable=(note:string):WalmartSaleEvent=>({...sale,order_profit:{amount:null,notes:[note]}});
  try{
   if(Date.now()>=deadline)return unavailable('Profit lookup timed out');
   if(!sale.sold_at||!Number.isFinite(Date.parse(sale.sold_at)))return unavailable('Order time unavailable');
   const since=walmartToday(new Date(sale.sold_at));
   if(!cache.has(since))cache.set(since,loadDailySummaryInput(ownerId,since,Math.min(deadline,Date.now()+12000)));
   const input=await cache.get(since)!;
   const line=input.sales.find(s=>s.order_id===sale.order_id&&s.line_id===sale.line_id&&s.sku===sale.sku);
   if(!line)return unavailable('Saved order not found');
   if(Number(line.quantity)!==Number(sale.quantity)||Math.round(Number(line.revenue)*100)!==Math.round(Number(sale.revenue)*100))return unavailable('Order changed; review dashboard');
   const estimate=walmartDailyProfit({...input,day:line.order_date,fulfillment:'All',returnsStart:since}).get(sale.order_id);
   if(!estimate)return unavailable('Order profit unavailable');
   const lines=input.sales.filter(s=>s.order_id===sale.order_id&&s.order_date===line.order_date);
   return {...sale,order_profit:{amount:estimate.profit,notes:[...(lines.length>1?['Whole order · '+lines.length+' item lines']:[]),...estimate.notes]}};
  }catch{return unavailable('Profit data unavailable; review saved costs');}
 };
}
