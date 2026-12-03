import {calculateWfs,type WfsInputs} from './walmart-wfs-calculator';
import type {inventorySummary} from './walmart-inventory';
export type InventoryProduct=ReturnType<typeof inventorySummary>['products'][number];
export type InventoryPlan={mode:'quoted'|'dimensions';price:number|null;referral:number;fulfillment:number|null;monthlyStorage:number|null;inbound:number|null;sfShipping:number|null;prep:number;other:number;weight:number|null;length:number|null;width:number|null;height:number|null;storageRate:number;inboundRate:number;months:number};
export const emptyInventoryPlan:InventoryPlan={mode:'quoted',price:null,referral:15,fulfillment:null,monthlyStorage:null,inbound:null,sfShipping:null,prep:0,other:0,weight:null,length:null,width:null,height:null,storageRate:.75,inboundRate:.3,months:1};
const round=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
export function inventoryCostBasis(p:InventoryProduct){
 if(p.left>0)return p.missingCost?null:p.costValue/p.left;
 const lots=p.lots.filter(l=>Number(l.qty)>0);if(!lots.length||lots.some(l=>l.unit_cost===''))return null;
 return lots.reduce((n,l)=>n+Number(l.qty)*Number(l.unit_cost),0)/lots.reduce((n,l)=>n+Number(l.qty),0);
}
export function validateInventoryPlan(raw:unknown):InventoryPlan{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid planning settings.');
 const p={...emptyInventoryPlan,...Object.fromEntries(Object.keys(emptyInventoryPlan).filter(k=>k in raw).map(k=>[k,(raw as Record<string,unknown>)[k]]))} as InventoryPlan;
 if(!['quoted','dimensions'].includes(p.mode))throw Error('Choose quoted fees or packaged dimensions.');
 for(const [key,v] of Object.entries(p)){if(key==='mode')continue;if(v===null&&emptyInventoryPlan[key as keyof InventoryPlan]===null)continue;if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1e7)throw Error('Use valid, non-negative planning amounts.');}
 if(p.referral>=100)throw Error('Referral rate must be below 100%.');
 if(!Number.isInteger(p.months)||p.months<1||p.months>12)throw Error('Choose 1–12 storage months.');
 return p;
}
export function calculateInventoryPlan(cost:number|null,left:number,raw:InventoryPlan){
 const p=validateInventoryPlan(raw);
 if(cost===null||!Number.isFinite(cost)||cost<0)throw Error('Add landed costs to every remaining purchase lot.');
 if(!Number.isInteger(left)||left<0)throw Error('Invalid remaining quantity.');
 const fees=(price:number,months:number)=>{
  if(p.mode==='quoted'){
   if(p.fulfillment===null||p.monthlyStorage===null||p.inbound===null)throw Error('Enter fulfillment, monthly storage and inbound shipping costs, including any confirmed zero costs.');
   const referral=round(price*p.referral/100),storage=round(p.monthlyStorage*months),fulfillment=p.fulfillment,inbound=p.inbound;
   return {referral,storage,fulfillment,inbound,total:round(referral+fulfillment+storage+inbound+p.prep+p.other),shippingWeight:null as number|null};
  }
  if([p.weight,p.length,p.width,p.height].some(v=>v===null||v<=0))throw Error('Enter packaged weight and all three dimensions.');
  const input:WfsInputs={price,cost,weight:p.weight!,length:p.length!,width:p.width!,height:p.height!,referral:p.referral,months,storageRate:p.storageRate,inbound:p.inboundRate,inboundMode:'shipping-pound',freeInbound:p.inboundRate===0,prep:p.prep,other:p.other,apparel:false,hazmat:false};
  const f=calculateWfs(input);return {referral:f.referral,storage:f.storage,fulfillment:f.fulfillment,inbound:f.inbound,total:f.fees,shippingWeight:f.shippingWeight};
 };
 // Search sale-price cents using the same rounded fee engine as the calculator.
 // This also handles the fulfillment surcharge on prices below $10.
 const minimum=(profit:(price:number)=>number)=>{let low=0,high=100;while(profit(high/100)<0&&high<1e11)high*=2;if(high>=1e11)throw Error('Break-even price exceeds the supported range.');while(low<high){const mid=Math.floor((low+high)/2);if(profit(mid/100)>=0)high=mid;else low=mid+1;}return low/100;};
 const breakeven=(months:number)=>minimum(price=>{const f=fees(Math.max(.01,price),months);return Math.min(price-f.total-cost,price*(1-p.referral/100)-(f.total-f.referral)-cost)+1e-8;});
 const sfBreakEven=p.sfShipping===null?null:minimum(price=>Math.min(price-round(price*p.referral/100)-p.sfShipping!-p.prep-p.other-cost,price*(1-p.referral/100)-p.sfShipping!-p.prep-p.other-cost)+1e-8);
 const one=breakeven(1),three=breakeven(3),six=breakeven(6),basis=fees(p.price??one,p.months);
 const unitProfit=p.price===null?null:round(p.price-basis.total-cost);
 return {...basis,one,three,six,sfBreakEven,cost,unitProfit,remainingProfit:unitProfit===null?null:round((p.price!-basis.total-cost)*left),roi:unitProfit===null||cost===0?null:unitProfit/cost*100};
}
