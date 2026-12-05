import type {WalmartTransaction} from './walmart-finance';
import type {WalmartOrderPricing} from './walmart-order-pricing';
type Sale={order_id:string;line_id:string;sku:string;revenue:number;pricing?:WalmartOrderPricing|null};
const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
function field(row:WalmartTransaction,name:string){return Object.entries(row.raw||{}).find(([key])=>norm(key)===norm(name))?.[1];}
export function isWalmartFundedSavings(row:WalmartTransaction){
 const type=field(row,'Amount Type');
 return /^total walmart funded savings$/i.test(String(type??row.fee_type).trim());
}
// Order and reconciliation APIs can number the same SKU differently. Resolve only
// a one-to-one PO/SKU relationship, with a single settlement line and no competing
// saved line. Apply the alias to every settlement component, not just funding.
export function alignWalmartSettlementLines(sales:Sale[],rows:WalmartTransaction[]):WalmartTransaction[]{
 const byOrder=new Map<string,Sale[]>();
 for(const sale of sales){const group=byOrder.get(sale.order_id)||[];group.push(sale);byOrder.set(sale.order_id,group);}
 const sourceLines=new Map<string,Set<string>>();
 for(const row of rows){if(!row.order_id||!row.sku||!row.line_id)continue;const key=JSON.stringify([row.order_id,row.sku]);const lines=sourceLines.get(key)||new Set<string>();lines.add(row.line_id);sourceLines.set(key,lines);}
 return rows.map(row=>{
  if(!row.order_id||!row.sku||!row.line_id)return {...row};
  const order=byOrder.get(row.order_id)||[],sameSku=order.filter(s=>s.sku===row.sku);
  if(sameSku.length!==1||order.some(s=>s.line_id===row.line_id)||sourceLines.get(JSON.stringify([row.order_id,row.sku]))?.size!==1)return {...row};
  const sale=sameSku[0];
  return {...row,source_line_id:row.source_line_id??row.line_id,line_id:sale.line_id};
 });
}
// Reconcile read-time copies; never mutate stored reports or assume a catalog price.
export function reconcileWalmartFundedSavings(sales:Sale[],rows:WalmartTransaction[]):WalmartTransaction[]{
 rows=alignWalmartSettlementLines(sales,rows);
 const result=rows.map(row=>({...row})),groups=new Map<string,{sale:Sale;indices:number[]}>();
 const byOrder=new Map<string,Sale[]>();for(const sale of sales){const lines=byOrder.get(sale.order_id)||[];lines.push(sale);byOrder.set(sale.order_id,lines);}
 const matches=(row:WalmartTransaction)=>row.order_id?(byOrder.get(row.order_id)||[]).filter(s=>(!row.line_id||s.line_id===row.line_id)&&(!row.sku||s.sku===row.sku)):[];
 const mark=(indices:number[],status:'included'|'credit'|'review',reason:string,resolvesPricing=false)=>{for(const i of indices)result[i]={...result[i],kind:status==='included'?'transfer':'fee',funding_status:status,funding_reason:reason,funding_resolves_pricing:resolvesPricing};};
 rows.forEach((row,i)=>{
  if(!isWalmartFundedSavings(row)||row.funding_status)return;
  const program=String(field(row,'Total Walmart Funded Savings Program')??'');
  // An explicitly identified commission discount is a signed fee credit, not price funding.
  if(/commission|reduced[\s_-]*referral/i.test(program)&&!/pricing[\s_-]*incentive/i.test(program)){mark([i],'credit','Walmart identified a commission/referral saving.');return;}
  const selected=matches(row);
  if(selected.length!==1){mark([i],'review','Funding has no unique purchase-order/line/SKU match.');return;}
  const sale=selected[0],key=JSON.stringify([sale.order_id,sale.line_id,sale.sku]);const group=groups.get(key)||{sale,indices:[]};group.indices.push(i);groups.set(key,group);
 });
 const cents=(n:number)=>Math.round(Number(n)*100);
 for(const {sale,indices} of groups.values()){
  if(indices.some(i=>!Number.isFinite(Number(rows[i].amount))||Number(rows[i].amount)<0||/refund|return/i.test(String(field(rows[i],'Transaction Type')||'')))){mark(indices,'review','A funding reversal needs refund reconciliation before it can affect profit.');continue;}
  const funding=indices.reduce((n,i)=>n+cents(rows[i].amount),0),seller=cents(sale.revenue),p=sale.pricing;
  const productRows=rows.filter(row=>row.kind==='sale'&&/^product price$/i.test(String(field(row,'Amount Type')??row.fee_type).trim())&&matches(row).length===1&&matches(row)[0]===sale);
  const product=productRows.length?productRows.reduce((n,row)=>n+cents(row.amount),0):null;
  if(funding===0){mark(indices,'included','Zero funding has no financial effect.');continue;}
  if(!Number.isFinite(seller)||seller<0){mark(indices,'review','The seller revenue is invalid.');continue;}
  // Order-time evidence already restored the original seller price. The settlement
  // credit confirms it; adding it again would overstate both proceeds and profit.
  if(p?.status==='walmart_funded'&&cents(p.walmartFunded)===funding&&p.originalProduct!=null&&cents(p.originalProduct)===seller&&cents(p.buyerProduct)+funding===seller&&(product===null||product===cents(p.buyerProduct)||product===seller)){
   mark(indices,'included','Already included in the reconciled order-time seller revenue.');continue;
  }
  if(p?.status==='walmart_funded'){mark(indices,'review','Settlement savings do not match the order-time funding amount.');continue;}
  if(product!==null&&product+funding===seller){mark(indices,'included','Settlement product price plus funding already equals recorded seller revenue.',true);continue;}
  if(product!==null&&product===seller){mark(indices,'credit','Separate settlement credit not included in the recorded product price.',true);continue;}
  mark(indices,'review','Cannot establish whether the funding is already included in seller revenue.');
 }
 return result;
}
