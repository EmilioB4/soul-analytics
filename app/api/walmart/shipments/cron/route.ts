import {NextRequest,NextResponse} from 'next/server';
import {db} from '../../../../../lib/tiktok';
import {syncWfsShipments} from '../../../../../lib/wfs-shipment-sync';
export const runtime='nodejs';export const maxDuration=60;
export async function GET(req:NextRequest){const secret=process.env.CRON_SECRET;if(!secret||req.headers.get('authorization')!==`Bearer ${secret}`)return NextResponse.json({error:'Unauthorized'},{status:401});try{
 const jobs=await db().from('wfs_shipment_settings').select('owner_id').eq('enabled',true).order('last_attempt_at',{ascending:true,nullsFirst:true}).limit(3);if(jobs.error)throw Error();
 const results=await Promise.all((jobs.data||[]).map(async row=>{try{return await syncWfsShipments(row.owner_id);}catch{return {error:'Shipment tracking check failed. Review owner settings.'};}}));
 return NextResponse.json({results},{status:results.some(r=>'error' in r||'errors' in r)?502:200});
}catch{return NextResponse.json({error:'Shipment scheduler unavailable. Install the shipment SQL setup.'},{status:503});}}
