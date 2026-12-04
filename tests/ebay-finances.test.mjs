import test from 'node:test';import assert from 'node:assert/strict';import {cents,parseEbayTransaction,fetchFinanceWindow,summarizeFinances,financePeriodCovered} from '../lib/ebay-finances.ts';
const usd=v=>({value:String(v),currency:'USD'}),date='2026-11-18T15:00:00.000Z';
const raw=(type='SALE',id='1',value='85',bookingEntry='CREDIT',extra={})=>({transactionId:id,transactionType:type,transactionDate:date,bookingEntry,amount:usd(value),orderId:'order',totalFeeAmount:usd('15'),orderLineItems:[{marketplaceFees:[{feeType:'FINAL_VALUE_FEE',amount:usd('15')}]}],...extra});
const order={order_id:'order',data:{id:'order',createdAt:date,revenue:100,cancelled:false,status:'PAID',lines:[{sku:'sku',quantity:1,title:'Item'}]},shipping_cost:null,shipping_mode:'ebay',packaging_cost:1};
const cost=[{sku:'sku',unit_cost:20}],summary=(tx,o=[order],c=cost,covered=true)=>summarizeFinances(tx,o,c,'2026-11-18','2026-11-18',covered);
test('actual selling fees, account charges, eBay labels and credits are counted exactly once in cents',()=>{
 const tx=[raw(),raw('NON_SALE_CHARGE','same-id','3','DEBIT',{feeType:'AD_FEE'}),raw('SHIPPING_LABEL','same-id','5','DEBIT'),raw('SHIPPING_LABEL','label-credit','1','CREDIT'),raw('NON_SALE_CHARGE','ad-credit','1','CREDIT',{feeType:'AD_FEE'}),raw('TRANSFER','funding','999','DEBIT')].map(parseEbayTransaction);
 const t=summary(tx);assert.equal(t.netProceeds,79);assert.equal(t.sellingFees,15);assert.equal(t.accountCharges,2);assert.equal(t.ebayLabels,4);assert.equal(t.profit,58);assert.equal(t.margin,58);assert.equal(t.units,1);assert.equal(t.issues.length,0);assert.equal(t.feeGroups.find(x=>x.type==='AD_FEE').amount,2);
});
test('manual postage and packaging are deducted separately, and no label is deducted twice',()=>{const sale=parseEbayTransaction(raw()),label=parseEbayTransaction(raw('SHIPPING_LABEL','label','5','DEBIT'));let t=summary([sale],[{...order,shipping_mode:'manual',shipping_cost:6}]);assert.equal(t.profit,58);t=summary([sale,label],[{...order,shipping_mode:'manual',shipping_cost:6}]);assert.equal(t.profit,null);assert.match(t.issues.join(' '),/both manual/);assert.equal(summary([sale]).profit,null);const optional=summary([sale,label],[{...order,packaging_cost:null}]);assert.equal(optional.profit,60);assert.match(optional.warnings.join(' '),/Packaging costs.*excluded/);});
test('refunds and disputes use signed net movements; refunds do not credit back unrecovered inventory',()=>{const tx=[raw(),raw('SHIPPING_LABEL','label','5','DEBIT'),raw('REFUND','refund','85','DEBIT'),raw('DISPUTE','dispute','2','DEBIT')].map(parseEbayTransaction);const t=summary(tx);assert.equal(t.netProceeds,-7);assert.equal(t.profit,-28);assert.equal(t.sellingFees,0);});
test('unknown activity, incomplete coverage, missing costs/orders and revenue mismatches withhold profit',()=>{const sale=parseEbayTransaction(raw()),label=parseEbayTransaction(raw('SHIPPING_LABEL','label','5','DEBIT'));assert.equal(summary([sale,label],[],cost).profit,null);assert.equal(summary([sale,label],[order],[],true).profit,null);assert.equal(summary([sale,label],[order],cost,false).profit,null);assert.equal(summary([sale,label,parseEbayTransaction(raw('ADJUSTMENT','unknown','4','CREDIT'))]).profit,null);assert.equal(summary([{...sale,signedCents:8400},label]).profit,null);assert.equal(summary([label]).profit,null);assert.equal(summary([sale,sale,label]).profit,null);});
test('parser omits buyer information and fails closed for invalid currency, decimals, signs and dates',()=>{const row=parseEbayTransaction({...raw(),buyer:{username:'PRIVATE'},transactionMemo:'PRIVATE'});assert.equal(JSON.stringify(row).includes('PRIVATE'),false);for(const amount of [{value:'NaN',currency:'USD'},{value:'-1',currency:'USD'},{value:'1.001',currency:'USD'},{value:'1',currency:'EUR'}])assert.throws(()=>cents(amount));assert.throws(()=>parseEbayTransaction({...raw(),bookingEntry:'UNKNOWN'}));assert.throws(()=>parseEbayTransaction({...raw(),transactionDate:'invalid'}));});
test('finance pages require stable totals, composite uniqueness, complete results and in-window dates',async()=>{const start='2026-11-18T00:00:00.000Z',end='2026-11-19T00:00:00.000Z';let calls=0;const rows=await fetchFinanceWindow(async url=>{assert.equal(new URL(url).hostname,'apiz.ebay.com');return {total:2,transactions:[calls++?raw('NON_SALE_CHARGE','same','1','DEBIT'):raw('SALE','same')]};},start,end);assert.equal(rows.length,2);for(const page of [{total:1,transactions:[]},{total:4001,transactions:[]},{total:2,transactions:[raw(),raw()]},{total:1,transactions:[{...raw(),transactionDate:'2026-11-17T00:00:00Z'}]}])await assert.rejects(fetchFinanceWindow(async()=>page,start,end));assert.equal((await fetchFinanceWindow(async()=>({total:0,transactions:[]}),start,end)).length,0);});

test('saved product and manual shipping costs produce profit without a mandatory packaging entry',()=>{const r=summary([parseEbayTransaction(raw())],[{...order,shipping_mode:'manual',shipping_cost:6,packaging_cost:null}]);assert.equal(r.profit,59);assert.equal(r.issues.length,0);assert.equal(r.warnings.length,1);});
test('current-day financial snapshots remain valid after minutes pass, while incomplete history stays blocked',()=>{const sync={start_at:'2026-10-29T04:00:00Z',end_at:'2026-11-28T03:49:10Z'};assert.equal(financePeriodCovered(sync,'2026-10-29T04:00:00Z','2026-11-28T05:00:00Z','2026-11-27T05:00:00Z'),true);assert.equal(financePeriodCovered({...sync,end_at:'2026-11-27T04:59:59Z'},'2026-10-29T04:00:00Z','2026-11-28T05:00:00Z','2026-11-27T05:00:00Z'),false);assert.equal(financePeriodCovered(sync,'2026-10-28T04:00:00Z','2026-11-28T05:00:00Z','2026-11-27T05:00:00Z'),false);assert.equal(financePeriodCovered({...sync,end_at:'2026-11-26T12:00:00Z'},'2026-11-25T05:00:00Z','2026-11-27T05:00:00Z','2026-11-27T05:00:00Z'),false);});

test('YTD keeps imported profit separate from an unverified full-period profit and still requires all costs',()=>{
 const tx=[parseEbayTransaction(raw()),parseEbayTransaction(raw('SHIPPING_LABEL','label','5','DEBIT'))];
 const result=summarizeFinances(tx,[order],cost,'2026-01-01','2026-12-03',false);assert.equal(result.profit,null);assert.equal(result.importedProfit,59);assert.equal(result.coverageComplete,false);
 assert.equal(summarizeFinances(tx,[order],[],'2026-01-01','2026-12-03',false).importedProfit,null);
 assert.equal(summarizeFinances([tx[0]],[order],cost,'2026-01-01','2026-12-03',false).importedProfit,null);
 assert.equal(summarizeFinances([],[],[],'2026-01-01','2026-12-03',false).importedProfit,null);
});

test('profit from costed orders survives incomplete orders without inventing their costs',()=>{
 const sale=parseEbayTransaction(raw()),label=parseEbayTransaction(raw('SHIPPING_LABEL','label','5','DEBIT'));
 const incomplete={...order,order_id:'missing',data:{...order.data,id:'missing',lines:[{sku:'missing-cost',quantity:1,title:'Uncosted item'}]},shipping_mode:null,shipping_cost:null};
 const other={...sale,id:'other',orderId:'missing'};
 const charge=parseEbayTransaction(raw('NON_SALE_CHARGE','account','3','DEBIT',{orderId:null}));
 const result=summary([sale,label,other,charge],[order,incomplete],cost,false);
 assert.equal(result.profit,null);assert.equal(result.importedProfit,null);assert.equal(result.costedProfit,56);assert.equal(result.costedSales,100);assert.equal(result.costedOrders,1);assert.equal(result.excludedOrders,1);assert.equal(result.sales,200);
 assert.equal(summary([other],[incomplete],cost,false).costedProfit,null);
 const unknown=parseEbayTransaction(raw('ADJUSTMENT','unknown','4','CREDIT',{orderId:null}));
 assert.equal(summary([sale,label,other,unknown],[order,incomplete],cost,false).costedProfit,null);
 const refund=parseEbayTransaction(raw('REFUND','refund','20','DEBIT',{orderId:'missing'}));
 assert.equal(summary([sale,label,other,refund],[order,incomplete],cost,false).costedProfit,59);
 assert.equal(summary([sale,sale,label],[order],cost,false).costedProfit,null);
 assert.equal(summary([sale,label],[{...order,shipping_mode:'manual',shipping_cost:5}],cost,false).costedProfit,null);
});
