import {NextRequest,NextResponse} from 'next/server';
import {owner,db} from '../../../../lib/tiktok';
import {walmartPayoutOwnerMatches} from '../../../../lib/payout-ownership';
import {walmartAccessToken,walmartReport} from '../../../../lib/walmart-api';
import {walmartPayoutStatement} from '../../../../lib/walmart-payout-statement';
import {walmartDateRange,type WalmartPeriod} from '../../../../lib/walmart-period';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=30;
const headers={'Cache-Control':'private, no-store'};
export async function GET(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401,headers});
 const view=req.nextUrl.searchParams.get('view')||'balance';
 if(view==='balance'){
  if(!await walmartPayoutOwnerMatches(user.id))return NextResponse.json({error:'Connect your own Walmart account to view its statement.'},{status:409,headers});
  const token=await walmartAccessToken(user.id,8000),statement=walmartPayoutStatement(await walmartReport('/v3/report/payment/statement',token,'payment statements',15000));
  return NextResponse.json({statement},{headers});
 }
 if(view!=='transactions')return NextResponse.json({error:'Choose balance or transactions.'},{status:400,headers});
 const p=req.nextUrl.searchParams,period=p.get('period')||'month',kind=p.get('kind')||'all',pageText=p.get('page')||'1';
 if(!['today','week','month','30','90','ytd','all','custom'].includes(period)||!['all','sale','fee','refund','tax','transfer','unknown'].includes(kind)||!/^[1-9]\d{0,3}$/.test(pageText))return NextResponse.json({error:'Choose a valid period, transaction type and page.'},{status:400,headers});
 let range;try{range=walmartDateRange(period as WalmartPeriod,p.get('start')||'',p.get('end')||'');}catch{return NextResponse.json({error:'Choose valid start and end dates.'},{status:400,headers});}
 const page=Number(pageText),client=db();let query=client.from('walmart_settlement_transactions').select('report_date,row_index,posted_date,order_id,line_id,sku,fee_type,kind,amount,currency,raw',{count:'exact'}).eq('owner_id',user.id).lte('posted_date',range.end);
 if(range.start)query=query.gte('posted_date',range.start);if(kind!=='all')query=query.eq('kind',kind);
 const result=await query.order('posted_date',{ascending:false}).order('report_date',{ascending:false}).order('row_index',{ascending:false}).range((page-1)*25,page*25-1);
 if(result.error||result.count==null)return NextResponse.json({error:'Settlement transactions could not be loaded. Sync Walmart fees from Overview, then retry.'},{status:503,headers});
 const reports=await client.from('walmart_settlement_reports').select('imported_at').eq('owner_id',user.id).order('imported_at',{ascending:false}).limit(1);
 const transactions=(result.data||[]).map((source:{raw?:Record<string,unknown>;kind:string;amount:number})=>{const {raw,...row}=source;const reported=Object.entries(raw||{}).some(([key,value])=>key.toLowerCase().replace(/[^a-z0-9]/g,'')==='amount'&&value!==null&&value!==undefined&&String(value).trim()!=='');return {...row,reportedAmount:row.kind==='transfer'&&!reported?null:row.amount};});
 return NextResponse.json({transactions,total:result.count,page,pages:Math.ceil(result.count/25),range,lastImport:reports.data?.[0]?.imported_at||null},{headers});
}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Walmart payouts are unavailable.'},{status:503,headers});}}
