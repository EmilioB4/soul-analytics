import type {EbayTransaction} from './ebay-finances';
export type SaleFee={amount:number|null;basis:number|null;effectivePercent:number|null;breakdown:{type:string;amount:number}[]};
// Only provider-reported original SALE fees. Calculator preferences never enter this path.
export function reportedSaleFees(transactions:EbayTransaction[]):Record<string,SaleFee>{
 const groups=new Map<string,EbayTransaction[]>();
 for(const t of transactions)if(t.type==='SALE'&&t.orderId){const group=groups.get(t.orderId)||[];group.push(t);groups.set(t.orderId,group);}
 const result:Record<string,SaleFee>=Object.create(null);
 for(const [id,rows] of groups){
  const amount=rows.every(t=>t.feeCents!==null)?rows.reduce((s,t)=>s+t.feeCents!,0)/100:null;
  // A whole-order basis may repeat across split payments. Never invent a denominator.
  const basis=rows.length===1&&Number.isSafeInteger(rows[0].feeBasisCents)&&rows[0].feeBasisCents!>0?rows[0].feeBasisCents!/100:null;
  const fees=new Map<string,number>();for(const row of rows)for(const fee of row.fees)fees.set(fee.type,(fees.get(fee.type)||0)+fee.cents);
  result[id]={amount,basis,effectivePercent:amount!==null&&basis!==null?amount/basis*100:null,breakdown:[...fees].map(([type,cents])=>({type,amount:cents/100}))};
 }
 return result;
}
