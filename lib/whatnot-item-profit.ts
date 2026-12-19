type Cost={identifier_type:string;identifier:string;unit_cogs:number};
export function whatnotItemProfit(raw:Record<string,any>,quantity:number,earnings:any[],costs:Cost[],related:any[]){
 const fail=(note:string)=>({profit:null as number|null,note});
 if(!earnings.length||earnings.some(e=>e.currency!=='USD'||e.amount==null||String(e.amount).trim()===''||!Number.isFinite(Number(e.amount))))return fail('Awaiting recorded Whatnot order earnings after fees.');
 if(related.some(r=>r.transaction_type!=='ORDER_EARNINGS'))return fail('Order adjustments or refunds need reconciliation before profit is available.');
 const parts=Array.isArray(raw.line_items)&&raw.line_items.length?raw.line_items:Array.isArray(raw.items)&&raw.items.length?raw.items:[{...raw,...(raw.product||{}),quantity}];let units=0,cogs=0;
 if(!raw.line_items?.length&&!raw.items?.length&&raw.quantity!=null&&Number(raw.quantity)!==quantity)return fail('Product quantities do not match the sold units.');
 for(const part of parts){const qty=Number(part.quantity);if(!Number.isSafeInteger(qty)||qty<=0)return fail('Product quantities are incomplete.');units+=qty;const sku=typeof part.sku==='string'?part.sku:'',id=typeof part.product_id==='string'?part.product_id:typeof part.product?.id==='string'?part.product.id:typeof raw.product?.id==='string'&&!raw.line_items?.length&&!raw.items?.length?raw.product.id:'';const cost=costs.find(c=>c.identifier_type==='product_id'&&c.identifier===id&&id)||costs.find(c=>c.identifier_type==='sku'&&c.identifier===sku&&sku);if(!cost||!Number.isFinite(Number(cost.unit_cogs))||Number(cost.unit_cogs)<0)return fail('Add per-item COGS for every exact SKU or product ID before this sale.');cogs+=Number(cost.unit_cogs)*qty;}
 if(units!==quantity)return fail('Product quantities do not match the sold units.');
 return {profit:Math.round((earnings.reduce((n,e)=>n+Number(e.amount),0)-cogs)*100)/100,note:'Recorded net order earnings minus per-item COGS. Stream COGS are not deducted again; outside expenses may still apply.'};
}
