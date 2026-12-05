import {NextRequest,NextResponse} from 'next/server';
import {owner,db} from '../../../../../lib/tiktok';
import {settlementFees} from '../../../../../lib/walmart-finance';
import {observedFulfillment,type CostLookup} from '../../../../../lib/walmart-repricing-costs';
export const runtime='nodejs';
export async function GET(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
 const sku=req.nextUrl.searchParams.get('sku');if(!sku||sku.length>200)return NextResponse.json({error:'Choose a saved WFS SKU.'},{status:400});
 const client=db(),stock=await client.from('walmart_wfs_inventory').select('sku,data,stale').eq('owner_id',user.id).eq('sku',sku).maybeSingle();
 if(stock.error)throw Error('WFS inventory is unavailable.');if(!stock.data||stock.data.stale||Number(stock.data.data.available)<=0)return NextResponse.json({error:'Choose an available WFS product.'},{status:404});
 const since=new Date(Date.now()-90*86400000).toISOString().slice(0,10);
 const [sales,fees,profile]=await Promise.all([
 client.from('walmart_sales').select('sku,order_id,line_id,fulfillment,quantity,revenue,order_date').eq('owner_id',user.id).eq('sku',sku).gte('order_date',since).order('order_date',{ascending:false}).limit(500),
 client.from('walmart_settlement_transactions').select('*').eq('owner_id',user.id).eq('sku',sku).gte('posted_date',since).order('posted_date',{ascending:false}).limit(500),
 client.from('walmart_fee_assumptions').select('data').eq('owner_id',user.id).eq('sku',sku).maybeSingle()]);
 const result:CostLookup={fulfillment:null,storage:null,inbound:null,prep:null,warnings:[]};
 const complete=!sales.error&&!fees.error&&(sales.data||[]).length<500&&(fees.data||[]).length<500;
 if(complete)result.fulfillment=observedFulfillment(sku,sales.data||[],settlementFees(fees.data||[]));
 else result.warnings.push('Recent settlement charges are unavailable or incomplete; no historical fee was inferred.');
 const p=profile.error?null:profile.data?.data;
 for(const key of ['storage','inbound','prep'] as const){const value=p?.[key+'_unit'];if(typeof value==='number'&&Number.isFinite(value)&&value>=0)result[key]={value,source:'Saved SKU allowance',asOf:null};}
 result.warnings.push('Historical charges are estimates for the next sale. Storage needs packaged measurements and holding time; account-wide storage totals are never spread across sold units.');
 return NextResponse.json(result,{headers:{'Cache-Control':'private, no-store'}});
}catch{return NextResponse.json({error:'WFS costs could not be read. Your saved costs were kept.'},{status:503});}}
