import {db} from '../../../lib/tiktok';
import {amazonSummary,type AmazonTransaction,type AmazonStock} from '../../../lib/amazon-finance';
import {reportingRange} from '../../../lib/combined-analytics';
export type AmazonFulfillment='All'|'FBA'|'FBM';
export function amazonRange(params:URLSearchParams){const range=reportingRange(params.get('start'),params.get('end'));const fulfillment=params.get('fulfillment')||'All';if(!['All','FBA','FBM'].includes(fulfillment))throw Error('Choose All, FBA or FBM fulfillment.');return {...range,fulfillment:fulfillment as AmazonFulfillment};}
const missing=(error:{code?:string})=>['42P01','PGRST205'].includes(error.code||'');
export async function amazonData(ownerId:string,range:ReturnType<typeof amazonRange>){
 const client=db();let limited=false,setupRequired=false;
 async function read(table:string,columns:string,keys:string[],period=false){const result:any[]=[];for(let offset=0;offset<50000;offset+=1000){let q=client.from(table).select(columns).eq('owner_id',ownerId);if(period)q=q.gte('posted_date',range.start).lte('posted_date',range.end);for(const key of keys)q=q.order(key);const response=await q.range(offset,offset+999);if(response.error){if(missing(response.error)){setupRequired=true;return [];}throw Error('Could not load Amazon imports. Please refresh.');}result.push(...response.data||[]);if((response.data||[]).length<1000)return result;if(offset===49000)limited=true;}return result;}
 const [transactionRows,inventoryRows,costRows,expenseRows,imports]=await Promise.all([read('amazon_transactions','id,data',['posted_date','id'],true),read('amazon_inventory','sku,fulfillment,data,imported_at',['sku','fulfillment']),read('amazon_product_costs','sku,unit_cogs',['sku']),read('amazon_order_expenses','transaction_id,label_cost',['transaction_id']),read('amazon_report_imports','id,kind,row_count,warnings,created_at',['created_at','id'])]);
 const costs:Record<string,number>=Object.fromEntries(costRows.map(r=>[r.sku,Number(r.unit_cogs)])),expenses:Record<string,number>=Object.fromEntries(expenseRows.map(r=>[r.transaction_id,Number(r.label_cost)]));
 const transactions=transactionRows.map(r=>r.data as AmazonTransaction),inventory=inventoryRows.map(r=>({...r.data as AmazonStock,imported_at:r.imported_at}));
 const hasFinancialData=imports.some(r=>r.kind==='transactions')||transactionRows.length>0;
 const summary=amazonSummary(transactions,costs,expenses,range.start,range.end,range.fulfillment);if(limited||setupRequired||!hasFinancialData){summary.partial=true;summary.profit=null;summary.coveredProfit=null;}
 return {setupRequired,limited,hasFinancialData,range,summary,inventory:range.fulfillment==='All'?inventory:inventory.filter(r=>r.fulfillment===range.fulfillment),costs,expenses,imports:imports.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).slice(0,20),active:hasFinancialData};
}
export function validAmazonMoney(value:unknown):value is number{return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1000000&&Math.abs(Math.round(value*100)-value*100)<0.00001;}
