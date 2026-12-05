import {NextRequest,NextResponse} from 'next/server';
import {db} from '../../../../../lib/tiktok';
import {repricingMode,runAutoRepricingJob,type AutoJob} from '../../../../../lib/walmart-auto-repricing';
export const runtime='nodejs';export const maxDuration=60;
export async function GET(req:NextRequest){
 const secret=process.env.CRON_SECRET;if(!secret||secret.length<16||req.headers.get('authorization')!=='Bearer '+secret)return NextResponse.json({error:'Unauthorized'},{status:401});
 const mode=repricingMode();if(mode==='off')return NextResponse.json({disabled:true});
 try{const jobs=await db().rpc('claim_walmart_repricing_jobs',{p_mode:mode});if(jobs.error)throw Error('Automation setup is required.');
 const results=await Promise.all((jobs.data as AutoJob[]||[]).map(job=>runAutoRepricingJob(job)));return NextResponse.json({checked:results.length,results});
 }catch{return NextResponse.json({error:'Repricing check failed; review automation history.'},{status:503});}
}
