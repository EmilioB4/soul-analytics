import {NextRequest,NextResponse} from 'next/server';
import {db} from '../../../../../lib/tiktok';
import {checkPlatformSaleAlerts} from '../../../../../lib/platform-sale-alerts';
export const runtime='nodejs';export const maxDuration=60;
export async function GET(req:NextRequest){const secret=process.env.CRON_SECRET;if(!secret||req.headers.get('authorization')!==`Bearer ${secret}`)return NextResponse.json({error:'Unauthorized'},{status:401});try{
 const client=db(),jobs=await client.from('platform_sale_alert_settings').select('owner_id,platform').eq('enabled',true).order('last_attempt_at',{ascending:true,nullsFirst:true}).limit(3);if(jobs.error)throw Error('setup');
 const results=await Promise.all((jobs.data||[]).map(async job=>{if(!['tiktok','ebay','amazon','whatnot'].includes(job.platform))return {error:'Invalid platform.'};try{return {platform:job.platform,...await checkPlatformSaleAlerts(job.owner_id,job.platform)};}catch{return {platform:job.platform,error:'Platform sale check failed.'};}}));return NextResponse.json({results});
 }catch{return NextResponse.json({error:'Platform sale checks are unavailable. Run supabase/platform_sale_alerts.sql.'},{status:503});}}
