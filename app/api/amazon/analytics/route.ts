import {NextRequest,NextResponse} from 'next/server';
import {owner} from '../../../../lib/tiktok';
import {amazonData,amazonRange} from '../data';
export const runtime='nodejs';
export async function GET(req:NextRequest){try{const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});let range;try{range=amazonRange(req.nextUrl.searchParams);}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Choose valid dates.'},{status:400});}return NextResponse.json(await amazonData(user.id,range));}catch{return NextResponse.json({error:'Could not load Amazon profit. Please refresh.'},{status:503});}}
