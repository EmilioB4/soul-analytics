const object=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
function amount(v:unknown){if(v===null||v===undefined||v==='')return null;if(!['string','number'].includes(typeof v)||!/^[-+]?\d+(?:\.\d{1,2})?$/.test(String(v)))throw Error('Walmart returned an invalid statement amount.');const n=Number(v);if(!Number.isFinite(n))throw Error('Walmart returned an invalid statement amount.');return n;}
export function walmartPayoutStatement(value:unknown){
 const root=object(value);if(root.status!=='OK'||Number(root.statusCode)!==200)throw Error('Walmart payment statement is unavailable.');
 const payload=object(root.payload),summary=object(payload.accountSummary),seller=object(payload.sellerInfo);
 if(summary.currency!==undefined&&summary.currency!=='USD')throw Error('Walmart statement currency is not USD.');
 const balance=amount(summary.closingBalance);if(balance===null)throw Error('Walmart did not report a closing balance.');
 const paid=amount(summary.paidToYou);if(paid!==null&&paid<0)throw Error('Walmart reported an invalid paid amount.');
 const scheduled=summary.scheduledSettlementDate;
 if(scheduled!=null&&(typeof scheduled!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(scheduled)||!Number.isFinite(Date.parse(scheduled))||new Date(scheduled).toISOString().slice(0,10)!==scheduled))throw Error('Walmart returned an invalid settlement date.');
 return {balance,paidToYou:paid,scheduledDate:typeof scheduled==='string'?scheduled:null,paymentStatus:typeof seller.paymentStatus==='string'?seller.paymentStatus.slice(0,80):null,currency:'USD' as const,checkedAt:new Date().toISOString()};
}
