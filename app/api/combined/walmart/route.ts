import {NextRequest,NextResponse} from 'next/server';
import {owner,db} from '../../../../lib/tiktok';
import {reportingRange} from '../../../../lib/combined-analytics';
import {walmartSummary} from '../../../../lib/walmart-summary';
import {downloadWalmartReturns} from '../../../../lib/walmart-returns';
import {walmartAccessToken,walmartReport} from '../../../../lib/walmart-api';
export const runtime='nodejs';export const maxDuration=60;
export async function GET(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
 let range;try{range=reportingRange(req.nextUrl.searchParams.get('start'),req.nextUrl.searchParams.get('end'));}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Invalid dates.'},{status:400});}
 const client=db();
 const read=async(table:string,columns:string,keys:string[])=>{const rows:any[]=[];for(let offset=0;offset<100000;offset+=1000){let query=client.from(table).select(columns).eq('owner_id',user.id);for(const key of keys)query=query.order(key);const r=await query.range(offset,offset+999);if(r.error)throw Error('Walmart accounting imports are unavailable.');rows.push(...r.data||[]);if((r.data||[]).length<1000)return rows;}throw Error('Walmart imports exceed the supported reporting limit.');};
 const [sales,fees,costs]=await Promise.all([read('walmart_sales','order_id,line_id,order_date,sku,fulfillment,quantity,revenue,pricing',['order_id','line_id']),read('walmart_fees','transaction_id,order_id,sku,fee_date,fee_type,amount',['transaction_id']),read('walmart_product_costs','sku,unit_cogs',['sku'])]);
 const [settlementResult,profileResult]=await Promise.allSettled([read('walmart_settlement_transactions','report_date,row_index,posted_date,order_id,line_id,sku,fee_type,kind,amount,currency,raw',['report_date','row_index']),read('walmart_fee_assumptions','sku,data',['sku'])]);
 let returns:any[]=[],recoveries:any[]=[],returnsReady=sales.length===0;
 if(sales.length){try{const token=await walmartAccessToken(user.id);returns=await downloadWalmartReturns(path=>walmartReport(path,token,'customer returns'),range.start);recoveries=await read('walmart_return_recoveries','return_id,return_line_id,quantity,unit_cost',['return_id','return_line_id']);returnsReady=true;}catch{/* Keep known settlement refunds, with an explicit incomplete-refund label. */}}
 const summary=walmartSummary({sales,fees,costs,settlements:settlementResult.status==='fulfilled'?settlementResult.value:[],profiles:profileResult.status==='fulfilled'?profileResult.value:[],returns,recoveries,financeReady:settlementResult.status==='fulfilled',returnsReady,...range});
 if(profileResult.status==='rejected')summary.notes.push('Saved fee rules unavailable; default estimates used.');
 return NextResponse.json(summary);
}catch{return NextResponse.json({error:'Could not load Walmart accounting for Combined Analytics. Refresh or review Walmart Overview.'},{status:503});}}
