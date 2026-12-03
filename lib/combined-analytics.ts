export type ChannelId='tiktok'|'whatnot'|'walmart'|'ebay';
export type ChannelSummary={id:ChannelId;name:string;available:boolean;active:boolean;sales:number|null;orders:number|null;cogs:number|null;deductions:number|null;profit:number|null;profitSales?:number|null;profitCogs?:number|null;partial:boolean;notes:string[];series:{date:string;amount:number}[]};
export const channelNames:Record<ChannelId,string>={tiktok:'TikTok Shop',whatnot:'Whatnot',walmart:'Walmart',ebay:'eBay'};
const round=(v:number)=>Math.round((v+Number.EPSILON)*100)/100;
export function combinedTotals(channels:ChannelSummary[]){
 const included=channels.filter(c=>c.available&&c.active);
 const sum=(key:'sales'|'orders'|'cogs'|'deductions'|'profit')=>included.length&&included.every(c=>c[key]!==null)?round(included.reduce((n,c)=>n+c[key]!,0)):null;
 const sales=sum('sales'),cogs=sum('cogs'),priced=included.filter(c=>c.profit!==null);
 const profit=priced.length?round(priced.reduce((n,c)=>n+c.profit!,0)):null;
 const profitSales=priced.length&&priced.every(c=>(c.profitSales??c.sales)!==null)?round(priced.reduce((n,c)=>n+(c.profitSales??c.sales)!,0)):null;
 const profitCogs=priced.length&&priced.every(c=>(c.profitCogs??c.cogs)!==null)?round(priced.reduce((n,c)=>n+(c.profitCogs??c.cogs)!,0)):null;
 const partial=channels.some(c=>!c.available||c.active&&c.partial)||priced.length!==included.length;
 return {sales,orders:sum('orders'),cogs,deductions:sum('deductions'),profit,profitSales,profitIncluded:priced.map(c=>c.name),profitExcluded:included.filter(c=>c.profit===null).map(c=>c.name),margin:profit!==null&&profitSales!==null&&profitSales>0?profit/profitSales*100:null,roi:profit!==null&&profitCogs!==null&&profitCogs>0?profit/profitCogs*100:null,partial,included:included.map(c=>c.name)};
}
export function reportingRange(start:string|null,end:string|null,today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())){
 const valid=(v:string|null):v is string=>!!v&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(!valid(start)||!valid(end)||start>end||end>today||(Date.parse(end)-Date.parse(start))/86400000>=730)throw Error('Choose valid dates spanning at most 730 days, ending today or earlier.');
 return {start,end,label:`${start} – ${end}`};
}
export type TikTokCombined={start:string;end:string;total:number;paidOrders:number;limited:boolean;bins:{key:string;label:string;value:number}[];profitEstimate?:{profit:number|null;cogs:number;fees:number;shipping:number;partial:boolean;pricedSales:number;unpricedSkuCount?:number;shippingMissingOrders?:number}};
export function tiktokChannel(data:TikTokCombined|null,connected:boolean):ChannelSummary{
 const p=data?.profitEstimate,hasSales=!!data&&(data.paidOrders>0||data.total!==0),partial=!!data?.limited||hasSales&&(!p||p.profit===null||!!p.partial);
 const dates=new Map<string,number>();for(const b of data?.bins||[]){const date=b.key.length===2?data!.start:b.key;dates.set(date,(dates.get(date)||0)+b.value);}
 return {id:'tiktok',name:channelNames.tiktok,available:!!data,active:connected||!!data?.paidOrders,sales:data?.total??null,orders:data?.paidOrders??null,cogs:data&&!hasSales?0:p?.cogs??null,deductions:data&&!hasSales?0:p?p.fees+p.shipping:null,profit:data&&!hasSales?0:p?.profit??null,profitSales:data&&!hasSales?0:p?.pricedSales??null,partial,notes:partial?[...(!p||p.profit===null?['No profit estimate is available for this range. Review product cost coverage in TikTok Shop.']:[]),`Profit covers $${(p?.pricedSales??0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})} in sales with assigned product costs.`,...(p?.unpricedSkuCount?[`${p.unpricedSkuCount} SKU lines need product costs.`]:[]),...(p?.shippingMissingOrders?[`${p.shippingMissingOrders} priced orders lack recorded shipping; those shipping costs are excluded.`]:[]),'Uses the existing 6% fee estimate and available recorded shipping; unpriced sales and unrecorded costs are excluded.']:['Uses the existing 6% fee estimate and recorded shipping.'],series:[...dates].map(([date,amount])=>({date,amount}))};
}
export type WhatnotCombined={ledgerEntries:number;streams:{id:string;firstSaleAt:string|null;gross:number;earnings:number;cogs:number|null;profit:number|null;orders?:number}[]};
export function whatnotChannel(data:WhatnotCombined,start:string,end:string):ChannelSummary{
 const day=(date:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(date));
 const streams=data.streams.filter(s=>s.id!=='unassigned'&&s.firstSaleAt&&Number.isFinite(Date.parse(s.firstSaleAt))&&day(s.firstSaleAt)>=start&&day(s.firstSaleAt)<=end);
 const priced=streams.filter(s=>Number.isFinite(s.cogs)&&Number.isFinite(s.profit)),costed=priced.length===streams.length,hasEstimate=costed||priced.length>0,sales=round(streams.reduce((n,s)=>n+s.gross,0));const dates=new Map<string,number>();for(const s of streams){const date=day(s.firstSaleAt!);dates.set(date,(dates.get(date)||0)+s.gross);}
 return {id:'whatnot',name:channelNames.whatnot,available:true,active:data.ledgerEntries>0,sales,orders:streams.every(s=>s.orders!==undefined)?streams.reduce((n,s)=>n+s.orders!,0):null,cogs:costed?round(streams.reduce((n,s)=>n+s.cogs!,0)):null,deductions:round(sales-streams.reduce((n,s)=>n+s.earnings,0)),profit:hasEstimate?round(priced.reduce((n,s)=>n+s.profit!,0)):null,profitSales:hasEstimate?round(priced.reduce((n,s)=>n+s.gross,0)):null,profitCogs:hasEstimate?round(priced.reduce((n,s)=>n+s.cogs!,0)):null,partial:!costed||data.streams.some(s=>!s.firstSaleAt&&s.gross!==0||s.id==='unassigned'&&s.earnings!==0),notes:['Dated streams use their first sale date; undated/unassigned entries are excluded.',...(!costed?[`${streams.length-priced.length} streams need COGS. Profit includes only the ${priced.length} streams with saved costs.`]:[])],series:[...dates].map(([date,amount])=>({date,amount}))};
}
export function unavailableChannel(id:ChannelId,note='Loading…'):ChannelSummary{return {id,name:channelNames[id],available:false,active:false,sales:null,orders:null,cogs:null,deductions:null,profit:null,partial:true,notes:[note],series:[]};}
