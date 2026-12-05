// Recommendation mode only. No function in this module publishes prices.
export const PRICING_INSIGHTS_SOURCE='https://developer.walmart.com/us-marketplace/docs/get-pricing-insights';
export type RepricingRule={cogs:number;referralPct:number;referralMin:number;fulfillment:number;storage:number;inbound:number;prep:number;other:number;bufferPct:number;minMargin:number;minProfit:number;minPrice:number;maxPrice:number;undercut:number;maxChangePct:number;minROI:number;premiumPct:number;strategy:'adaptive'|'compete'|'patient'|'event';eventStart:string;eventEnd:string;eventLabel:string;confirmedAt:string};
export type PricingInsight={sku:string;current:number|null;buyBoxBase:number|null;buyBoxTotal:number|null;external:number|null;suggested:number|null;available:number|null;fulfillment:string;promotion:boolean;nativeRepricer:boolean;seenAt:string;trend?:'rising'|'stable'|'falling'|'unknown';trendAt?:string;baselinePrice?:number|null;baselineAt?:string};
export type RepricingStock={available:number;stale:boolean;seenAt:string;condition:string;daysSupply?:number|null;agingUnits?:number|null;units30Days?:number|null};
export type RepricingDecision={status:'hold'|'raise'|'lower'|'keep';reason:string;floor:number|null;price:number|null;profit:number|null;margin:number|null;roi:number|null;fees:{referral:number;fulfillment:number;storage:number;inbound:number;prep:number;other:number;buffer:number}|null};
const money=(n:number)=>Math.round(n*100)/100;
const keys=['cogs','referralPct','referralMin','fulfillment','storage','inbound','prep','other','bufferPct','minMargin','minProfit','minPrice','maxPrice','undercut','maxChangePct','minROI','premiumPct'] as const;
export function validateRepricingRule(value:unknown,confirmedAt:string):RepricingRule{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Enter complete cost and pricing rules.');
 const raw=value as Record<string,unknown>,out={} as RepricingRule;
 for(const key of keys){const n=raw[key];if(typeof n!=='number'||!Number.isFinite(n)||n<0||n>1000000)throw Error('Enter a valid nonnegative '+key+'.');if(!['referralPct','bufferPct','minMargin','maxChangePct','minROI','premiumPct'].includes(key)&&Math.abs(n*100-Math.round(n*100))>0.00001)throw Error('Use dollars and cents for '+key+'.');out[key]=n;}
 if(out.minROI>500||out.premiumPct>10||out.cogs===0&&out.minROI>0)throw Error('ROI needs a positive product cost; ROI is limited to 500% and premium to 10%.');
 if(out.referralPct>100||out.bufferPct>100||out.minMargin>=100||out.maxChangePct<=0||out.maxChangePct>20||out.referralPct*(1+out.bufferPct/100)+out.minMargin>=100)throw Error('Check percentage limits; maximum suggested change is 20%.');
 if(out.minPrice<=0||out.maxPrice<out.minPrice||out.maxPrice>100000||out.undercut>10)throw Error('Check your price range and undercut amount.');
 if(!Number.isFinite(Date.parse(confirmedAt)))throw Error('Confirm the cost review date.');
 const strategy=raw.strategy??'adaptive';if(!['adaptive','compete','patient','event'].includes(String(strategy)))throw Error('Choose a supported strategy.');
 const eventStart=typeof raw.eventStart==='string'?raw.eventStart:'',eventEnd=typeof raw.eventEnd==='string'?raw.eventEnd:'',eventLabel=typeof raw.eventLabel==='string'?raw.eventLabel.trim().slice(0,140):'';
 const validDate=(d:string)=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 if(strategy==='event'&&(!validDate(eventStart)||!validDate(eventEnd)||eventStart>eventEnd||!eventLabel||(Date.parse(eventEnd)-Date.parse(eventStart))/86400000>365))throw Error('Enter an event name and valid start/end dates within one year.');
 return {...out,strategy:strategy as RepricingRule['strategy'],eventStart,eventEnd,eventLabel,confirmedAt};
}
function number(value:unknown):number|null{if(typeof value!=='number'&&typeof value!=='string'||value==='')return null;const n=Number(value);return Number.isFinite(n)&&n>=0&&n<=1e7&&Math.abs(n*100-Math.round(n*100))<.00001?n:null;}
const inactive=new Set(['','INACTIVE','NOT_ENROLLED','UNENROLLED','ELIGIBLE','INELIGIBLE','NOT_ELIGIBLE']);
export function parsePricingInsight(value:unknown,sku:string,seenAt:string):PricingInsight{
 const root=value as {data?:{pricingInsightsResponseList?:unknown[]}};
 const list=root?.data?.pricingInsightsResponseList;
 if(!Array.isArray(list)||list.length>1)throw Error('Unrecognized or ambiguous pricing insight response.');
 const row=list[0] as Record<string,unknown>|undefined;
 if(!row||row.sku!==sku)throw Error('Walmart returned no exact SKU match.');
 if(row.currency!=null&&row.currency!=='USD')throw Error('Only Walmart US dollar pricing is supported.');
 if(row.promoDetails!=null&&(typeof row.promoDetails!=='object'||Array.isArray(row.promoDetails)))throw Error('Unrecognized promotion details.');
 const promotion=!inactive.has(String(row.promoStatus??'').toUpperCase())||!inactive.has(String(row.walmartFundedStatus??'').toUpperCase())||!inactive.has(String(row.reducedReferralStatus??'').toUpperCase())||(row.promoDetails!=null&&typeof row.promoDetails==='object'&&Object.keys(row.promoDetails).length>0);
 const nativeRepricer=!inactive.has(String(row.repricerStatus??'').toUpperCase())||Boolean(row.repricerStrategyName||row.repricerStrategyType);
 return {sku,current:number(row.currentPrice),buyBoxBase:number(row.buyBoxBasePrice),buyBoxTotal:number(row.buyBoxTotalPrice),external:number(row.competitorPrice),suggested:number(row.suggestedPrice),available:number(row.inventoryCount),fulfillment:String(row.fulfillment??''),promotion,nativeRepricer,seenAt};
}
function cents(n:number){return Math.round(n*100);}
export type RepricingCosts=Pick<RepricingRule,'cogs'|'referralPct'|'referralMin'|'fulfillment'|'storage'|'inbound'|'prep'|'other'|'bufferPct'>;
export function repricingEconomics(price:number,r:RepricingCosts){
 const p=cents(price),referral=Math.max(Math.round(p*r.referralPct/100),cents(r.referralMin)),fulfillment=cents(r.fulfillment)+(p<1000?100:0),storage=cents(r.storage),inbound=cents(r.inbound),prep=cents(r.prep),other=cents(r.other);
 const fees=referral+fulfillment+storage+inbound+prep+other,buffer=Math.ceil(fees*r.bufferPct/100),profit=p-cents(r.cogs)-fees-buffer;
 return {profit:profit/100,roi:r.cogs?profit/cents(r.cogs)*100:null,margin:p?profit/p*100:0,fees:{referral:referral/100,fulfillment:fulfillment/100,storage:storage/100,inbound:inbound/100,prep:prep/100,other:other/100,buffer:buffer/100}};
}
export function repricingBreakEven(r:RepricingCosts):number|null{
 let lo=1,hi=10000000;if(repricingEconomics(hi/100,r).profit<0)return null;
 while(lo<hi){const mid=Math.floor((lo+hi)/2);if(repricingEconomics(mid/100,r).profit>=0)hi=mid;else lo=mid+1;}return lo/100;
}
export function recommendWalmartPrice(rule:RepricingRule|null,insight:PricingInsight|null,stock:RepricingStock|null,now=Date.now()):RepricingDecision{
 const hold=(reason:string,floor:number|null=null):RepricingDecision=>({status:'hold',reason,floor,price:null,profit:null,margin:null,roi:null,fees:null});
 if(!rule)return hold('Review and confirm the product costs and fee rules.');
 let r:RepricingRule;try{r=validateRepricingRule(rule,rule.confirmedAt);}catch{return hold('Cost or pricing rules are incomplete.');}
 const age=(date:string,max:number)=>{const at=Date.parse(date);return Number.isFinite(at)&&now-at>=-60000&&now-at<=max;};
 if(!age(r.confirmedAt,30*86400000))return hold('Review costs again; the last confirmation is over 30 days old.');
 const satisfies=(p:number)=>{const e=repricingEconomics(p/100,r);return cents(e.profit)>=cents(r.minProfit)&&cents(e.profit)>=Math.ceil(p*r.minMargin/100)&&cents(e.profit)>=Math.ceil(cents(r.cogs)*r.minROI/100);};
 let lo=cents(r.minPrice),hi=cents(r.maxPrice);
 if(!satisfies(hi))return hold('The maximum price cannot meet the minimum profit, margin and ROI.');
 while(lo<hi){const mid=Math.floor((lo+hi)/2);if(satisfies(mid))hi=mid;else lo=mid+1;}
 while(lo<=cents(r.maxPrice)&&!satisfies(lo))lo++;
 const floor=lo/100;
 if(!stock||stock.stale!==false||!age(stock.seenAt,86400000))return hold('Refresh WFS stock; current availability is not confirmed.',floor);
 if(!Number.isFinite(stock.available)||stock.available<=0)return hold('No confirmed WFS units available to sell.',floor);
 if(!/^(NEW|BRAND_NEW|BRAND NEW)$/i.test(stock.condition))return hold('Confirm the listing is new condition before comparing Buy Box prices.',floor);
 if(!insight||!age(insight.seenAt,15*60000))return hold('Refresh Walmart pricing insights; the benchmark is missing or older than 15 minutes.',floor);
 if(insight.fulfillment!=='WALMART_FULFILLED'||insight.available===null||insight.available<=0)return hold('Walmart has not confirmed this as an available WFS offer.',floor);
 if(insight.promotion)return hold('A promotion or pricing incentive needs review before suggesting a price.',floor);
 if(insight.nativeRepricer)return hold('Walmart already reports a native repricer strategy. Review it before using SOUL suggestions.',floor);
 const current=insight.current;
 if(current===null||current<=0)return hold('The seller price is unavailable.',floor);
 const stepLo=Math.ceil(cents(current)*(1-r.maxChangePct/100)),stepHi=Math.floor(cents(current)*(1+r.maxChangePct/100));
 const min=Math.max(lo,stepLo),max=Math.min(cents(r.maxPrice),stepHi);
 if(min>max)return hold('Meeting the floor would exceed your maximum suggested change. Review the price manually.',floor);
 let target:number,reason:string;
 if(cents(current)<lo){target=min;reason='Raise to the cost-based floor to restore the required profit.';}
 else{
  if(insight.buyBoxBase===null||insight.buyBoxTotal===null||insight.buyBoxBase<=0||Math.abs(insight.buyBoxBase-insight.buyBoxTotal)>.005)return hold('A comparable Buy Box price with no additional buyer shipping is unavailable.',floor);
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
  const adaptivePremium=r.strategy==='adaptive'&&stock.daysSupply!=null&&stock.daysSupply>0&&stock.daysSupply<=14&&stock.agingUnits===0&&(stock.units30Days??0)>=10&&insight.trend==='rising'&&!!insight.trendAt&&age(insight.trendAt,3600000);
  const patient=adaptivePremium||r.strategy==='patient'||r.strategy==='event'&&r.eventStart<=today&&today<=r.eventEnd;
  if(patient){
   if(stock.daysSupply==null||stock.agingUnits==null||!Number.isFinite(stock.daysSupply)||!Number.isFinite(stock.agingUnits))return hold('Stock age or days of supply is unavailable. Review before holding a premium.',floor);
   if((stock.daysSupply!=null&&stock.daysSupply>60)||(stock.agingUnits!=null&&stock.agingUnits>0))return hold('Slow-moving or aging stock needs review before holding a premium.',floor);
   const premium=Math.floor(cents(insight.buyBoxBase)*(1+r.premiumPct/100));
   if(cents(current)>premium||min>premium)return hold('Your current price or cost floor exceeds the selected premium. Review the event/ROI strategy instead of chasing a lower offer.',floor);
   // A user-selected scenario, not a claim about another seller selling out.
   target=Math.max(min,Math.min(max,premium));
   reason=(adaptivePremium?'Adaptive: limited own supply, recorded sales and an observed Buy Box rise. ':r.strategy==='event'?'Event scenario: '+r.eventLabel+'. ':'Patient ROI strategy. ')+'Preserve a premium within your limits; competitor stock and future demand are not verified.';
  }
  else if(Math.abs(current-insight.buyBoxBase)<.011){target=cents(current);reason='Your price matches the reported Buy Box. Hold instead of undercutting yourself.';}
  else{
   const benchmark=cents(insight.buyBoxBase)-cents(r.undercut);
   if(benchmark<lo)return hold('The competing price is below your floor. Do not chase it.',floor);
   target=Math.max(min,Math.min(max,benchmark));reason=target<cents(current)?'Move toward the Buy Box while protecting your profit floor.':'Competition leaves room for a higher price within your limits.';
  }
 }
 if(target<lo||target>cents(r.maxPrice)||target<stepLo||target>stepHi||!satisfies(target))return hold('The suggested price does not meet all profit and movement limits.',floor);
 const price=target/100,e=repricingEconomics(price,r);
 return {status:target===cents(current)?'keep':target>cents(current)?'raise':'lower',reason,floor,price:money(price),...e};
}

// Observed benchmark history, not an inventory or demand forecast.
export function pricingTrend(current:PricingInsight,previous:PricingInsight|null):PricingInsight{
 const now=Date.parse(current.seenAt),baseline=previous?.baselinePrice??previous?.buyBoxBase,at=previous?.baselineAt??previous?.seenAt,elapsed=at?now-Date.parse(at):NaN;
 if(baseline==null||baseline<=0||current.buyBoxBase==null||!Number.isFinite(elapsed)||elapsed<0||elapsed>86400000)return {...current,trend:'unknown',baselinePrice:current.buyBoxBase,baselineAt:current.seenAt};
 if(elapsed>=1800000){const change=current.buyBoxBase/baseline-1;return {...current,trend:change>=.01?'rising':change<=-.01?'falling':'stable',trendAt:current.seenAt,baselinePrice:current.buyBoxBase,baselineAt:current.seenAt};}
 if(current.buyBoxBase/baseline-1<=-.01)return {...current,baselinePrice:baseline,baselineAt:at,trend:'falling',trendAt:current.seenAt};
 const trendAge=previous?.trendAt?now-Date.parse(previous.trendAt):NaN;
 return {...current,baselinePrice:baseline,baselineAt:at,trend:Number.isFinite(trendAge)&&trendAge>=0&&trendAge<=3600000?previous?.trend??'unknown':'unknown',trendAt:previous?.trendAt};
}
