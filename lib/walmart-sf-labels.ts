import type {WalmartFee,WalmartSale} from './walmart-finance';
export const SF_LABEL_TYPE='Seller shipping label';
export function sfLabelId(order:string,line:string){return 'soul-sf-label:'+encodeURIComponent(order)+':'+encodeURIComponent(line);}
export function manualWalmartFees<T extends WalmartFee&{transaction_id?:string}>(fees:T[]):(T&{line_id?:string|null})[]{
 return fees.map(f=>{if(f.fee_type!==SF_LABEL_TYPE||!f.transaction_id?.startsWith('soul-sf-label:'))return f;try{const parts=f.transaction_id.split(':');if(parts.length!==3||decodeURIComponent(parts[1])!==f.order_id)return f;const line=decodeURIComponent(parts[2]);return line?{...f,line_id:line}:f;}catch{return f;}});
}
export function isSellerLabel(f:Pick<WalmartFee,'fee_type'>){return /shipping label|postage|ship with walmart/i.test(f.fee_type)&&!/return|refund|tax|fulfill/i.test(f.fee_type);}
export function matchingSellerLabels(sale:Pick<WalmartSale,'order_id'|'line_id'|'sku'>,fees:WalmartFee[]){return fees.filter(f=>isSellerLabel(f)&&f.order_id===sale.order_id&&(!f.line_id||f.line_id===sale.line_id)&&(!f.line_id||!f.sku||f.sku===sale.sku));}
export function missingSfLabels(sales:WalmartSale[],fees:WalmartFee[]){return sales.filter(s=>s.fulfillment==='SF'&&!matchingSellerLabels(s,fees).length).length;}
// A later imported carrier charge replaces the manual estimate for that sale.
export function effectiveManualWalmartFees<T extends WalmartFee&{transaction_id?:string}>(manual:T[],posted:WalmartFee[]){return manualWalmartFees(manual).filter(f=>!(f.fee_type===SF_LABEL_TYPE&&f.transaction_id?.startsWith('soul-sf-label:')&&f.order_id&&f.line_id&&matchingSellerLabels({order_id:f.order_id,line_id:f.line_id,sku:f.sku||''},posted).length));}
