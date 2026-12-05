import {NextRequest,NextResponse} from 'next/server';
import {owner,db} from '../../../../../lib/tiktok';
import {settlementFees} from '../../../../../lib/walmart-finance';
import {manualWalmartFees,matchingSellerLabels,sfLabelId,SF_LABEL_TYPE} from '../../../../../lib/walmart-sf-labels';
export async function POST(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
 const raw=await req.text();if(raw.length>4000)return NextResponse.json({error:'Request too large.'},{status:413});const input=JSON.parse(raw);
 if(typeof input.orderId!=='string'||!input.orderId||input.orderId.length>200||typeof input.lineId!=='string'||!input.lineId||input.lineId.length>200||typeof input.amount!=='number'||!Number.isFinite(input.amount)||input.amount<0||input.amount>10000||Math.abs(input.amount*100-Math.round(input.amount*100))>.00001)return NextResponse.json({error:'Choose an SF sale and enter a label cost in dollars and cents, including a genuine $0.'},{status:400});
 const client=db(),sale=await client.from('walmart_sales').select('order_id,line_id,sku,fulfillment,order_date').eq('owner_id',user.id).eq('order_id',input.orderId).eq('line_id',input.lineId).maybeSingle();
 if(sale.error)throw Error();if(!sale.data||sale.data.fulfillment!=='SF')return NextResponse.json({error:'Label costs can only be saved for your seller-fulfilled sales.'},{status:400});
 const [manual,posted]=await Promise.all([client.from('walmart_fees').select('*').eq('owner_id',user.id).eq('order_id',sale.data.order_id).limit(1000),client.from('walmart_settlement_transactions').select('*').eq('owner_id',user.id).eq('order_id',sale.data.order_id).limit(1000)]);
 if(manual.error||posted.error||(manual.data||[]).length>=1000||(posted.data||[]).length>=1000)throw Error();
 const id=sfLabelId(sale.data.order_id,sale.data.line_id),other=manualWalmartFees((manual.data||[]).filter(f=>f.transaction_id!==id));
 if(matchingSellerLabels(sale.data,[...other,...settlementFees(posted.data||[])]).length)return NextResponse.json({error:'A shipping label is already recorded for this sale/order. It is included in profit; another entry would double count it.'},{status:409});
 const result=await client.from('walmart_fees').upsert({owner_id:user.id,transaction_id:id,order_id:sale.data.order_id,sku:sale.data.sku,fee_date:sale.data.order_date,fee_type:SF_LABEL_TYPE,amount:input.amount},{onConflict:'owner_id,transaction_id'});
 if(result.error)throw Error();return NextResponse.json({saved:true});
}catch{return NextResponse.json({error:'Could not save this label cost. Check your saved sale and fee imports, then retry.'},{status:503});}}
