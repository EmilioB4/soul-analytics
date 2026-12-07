import {summarizeFinances,type AccountingOrder,type EbayTransaction} from './ebay-finances';
export function ebayTransactionProfitRows(transactions:EbayTransaction[],orders:AccountingOrder[],costs:{sku:string;unit_cost:number}[],start:string,end:string){
 const day=(date:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(date));
 const inRange=(date:string)=>day(date)>=start&&day(date)<=end;
 const groups=new Map<string,{order:AccountingOrder|null;orderId:string|null;transactions:EbayTransaction[]}>();
 const byOrder=new Map(orders.map(o=>[o.order_id,o]));
 for(const transaction of transactions){
  if(transaction.type==='TRANSFER'||!inRange(transaction.date))continue;
  const key=transaction.orderId?'order:'+transaction.orderId:'account:'+transaction.type+':'+transaction.id;
  const group=groups.get(key)||{order:transaction.orderId?byOrder.get(transaction.orderId)||null:null,orderId:transaction.orderId,transactions:[]};
  group.transactions.push(transaction);groups.set(key,group);
 }
 for(const order of orders){
  if(!order.data.cancelled&&['PAID','PARTIALLY_REFUNDED','FULLY_REFUNDED'].includes(order.data.status)&&inRange(order.data.createdAt)&&!groups.has('order:'+order.order_id))groups.set('order:'+order.order_id,{order,orderId:order.order_id,transactions:[]});
 }
 return [...groups].map(([key,group])=>{
  // Retain outside-period labels as shipping evidence, but the shared calculation
  // counts only financial activity posted within this reporting period.
  const history=group.orderId?transactions.filter(t=>t.orderId===group.orderId):group.transactions;
  const summary=summarizeFinances(history,group.order?[group.order]:[],costs,start,end,true);
  const posted=group.transactions.map(t=>t.date).sort().at(-1)||group.order?.data.createdAt||'';
  return {key,...group,posted,summary};
 }).sort((a,b)=>b.posted.localeCompare(a.posted)||a.key.localeCompare(b.key));
}
