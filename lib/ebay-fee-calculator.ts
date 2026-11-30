export const EBAY_FEE_SOURCE='https://www.ebay.com/help/selling/fees-credits-invoices/selling-fees?id=4822';
export type EbayFeeInputs={price:number;buyerShipping:number;buyerTax:number;cost:number;label:number;packaging:number;rate:number;threshold:number;excessRate:number;adRate:number;extraRate:number;insertion:number;feeTax:number;other:number;orderFee:number|null};
const round=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
// One item, one domestic USD order. The tax-inclusive fee base is not seller revenue.
export function calculateEbayFees(i:EbayFeeInputs, preset?:{finalValue:number;orderFee:number|null;automaticInsertion:number}){
 if(preset&&[preset.finalValue,preset.automaticInsertion,...(preset.orderFee===null?[]:[preset.orderFee])].some(n=>!Number.isFinite(n)||n<0))throw Error("Invalid fee preset.");
 for(const [key,value] of Object.entries(i)){if(key==='orderFee'&&value===null)continue;if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1e7)throw Error('Enter valid, non-negative amounts.');}
 if(i.price<=0||[i.rate,i.excessRate,i.adRate,i.extraRate].some(n=>n>100))throw Error('Enter a sale price and percentage rates between 0 and 100.');
 const revenue=round(i.price+i.buyerShipping),feeBase=round(revenue+i.buyerTax);
 const automaticInsertion=preset?.automaticInsertion??0;
 const finalValue=round(preset?.finalValue??(Math.min(feeBase,i.threshold)*i.rate/100+Math.max(0,feeBase-i.threshold)*i.excessRate/100)),orderFee=preset?(preset.orderFee??(feeBase<=10?.3:.4)):(i.orderFee??(feeBase<=10?.3:.4)),ads=round(feeBase*i.adRate/100),extra=round(feeBase*i.extraRate/100);
 const sellingFees=round(finalValue+orderFee+ads+extra+i.insertion+automaticInsertion+i.feeTax),expenses=round(sellingFees+i.label+i.packaging+i.other),receive=round(revenue-expenses),profit=round(receive-i.cost);
 return {automaticInsertion,revenue,feeBase,finalValue,orderFee,ads,extra,sellingFees,expenses,receive,profit,roi:i.cost?profit/i.cost*100:null,margin:profit/revenue*100,breakEvenBuy:receive};
}

// Repeat the already-priced single-unit order. Do not apply one fee tier or
// one fixed charge to the combined revenue of independent orders.
export function projectEbayOrders(result:ReturnType<typeof calculateEbayFees>,orders:number){
 if(!Number.isSafeInteger(orders)||orders<1||orders>100000)throw Error('Enter a whole number of orders between 1 and 100,000.');
 const multiply=(amount:number)=>round(amount*orders);
 return {orders,units:orders,revenue:multiply(result.revenue),sellingFees:multiply(result.sellingFees),expenses:multiply(result.expenses),productCost:multiply(round(result.receive-result.profit)),receive:multiply(result.receive),profit:multiply(result.profit)};
}
