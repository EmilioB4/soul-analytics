import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
const cache=new Map();function load(name){if(cache.has(name))return cache.get(name);const exports={};cache.set(name,exports);vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../lib/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:path=>load(path.replace('./','')),Map,Set,Date,Intl,Number,Math,Error});return exports;}
const {ebayTransactionProfitRows}=load('ebay-transaction-profit'),{summarizeFinances}=load('ebay-finances');
const date='2026-12-06T15:00:00Z',start='2026-12-06',end=start;
const order={order_id:'order',data:{createdAt:date,revenue:100,status:'PAID',cancelled:false,lines:[{sku:'sku',title:'Test item',quantity:1}]},shipping_mode:'ebay',shipping_cost:null,packaging_cost:2};
const costs=[{sku:'sku',unit_cost:40}];
const tx=(id,type,signedCents,orderId='order',feeCents=null)=>({id,type,signedCents,orderId,date,feeCents,feeType:null,fees:[]});
test('each order groups actual sale, refund, label and credit once; account activity remains separate and totals match overview',()=>{
 const transactions=[tx('sale','SALE',8500,'order',1500),tx('refund','REFUND',-1700,'order',300),tx('label','SHIPPING_LABEL',-800),tx('label-credit','SHIPPING_LABEL',100),tx('ad','NON_SALE_CHARGE',-200,null),tx('funding','TRANSFER',-99999,null)];
 const rows=ebayTransactionProfitRows(transactions,[order],costs,start,end);
 assert.equal(rows.length,2);const sale=rows.find(r=>r.orderId==='order');assert.equal(sale.transactions.length,4);assert.equal(sale.summary.profit,19);assert.equal(sale.summary.sellingFees,12);assert.equal(sale.summary.ebayLabels,7);
 assert.equal(rows.find(r=>!r.orderId).summary.profit,-2);
 assert.equal(rows.reduce((n,r)=>n+r.summary.profit,0),summarizeFinances(transactions,[order],costs,start,end,true).profit);
});
test('missing COGS/shipping, unmatched sales, unknown activity and unposted paid orders stay explicit',()=>{
 assert.equal(ebayTransactionProfitRows([tx('sale','SALE',8500,'order',1500)],[order],[],start,end)[0].summary.profit,null);
 assert.equal(ebayTransactionProfitRows([tx('sale','SALE',8500,'missing',1500)],[],costs,start,end)[0].summary.profit,null);
 assert.equal(ebayTransactionProfitRows([tx('x','UNRECOGNIZED',-1,null)],[],costs,start,end)[0].summary.profit,null);
 const pending=ebayTransactionProfitRows([],[order],costs,start,end)[0];assert.equal(pending.transactions.length,0);assert.equal(pending.summary.profit,null);
});
test('prior-period refund is an impact, not another product cost; outside-period labels provide evidence without another debit',()=>{
 const old={...order,data:{...order.data,createdAt:'2026-12-01T15:00:00Z'}};
 const sale={...tx('sale','SALE',8500,'order',1500),date:old.data.createdAt};
 const rows=ebayTransactionProfitRows([sale,tx('refund','REFUND',-1700,'order',300)],[old],costs,start,end);
 assert.equal(rows.length,1);assert.equal(rows[0].summary.cogs,0);assert.equal(rows[0].summary.profit,-17);
 const label={...tx('label','SHIPPING_LABEL',-800),date:'2026-12-07T15:00:00Z'};
 const same=ebayTransactionProfitRows([tx('sale','SALE',8500,'order',1500),label],[order],costs,start,end)[0];
 assert.equal(same.summary.ebayLabels,0);assert.equal(same.summary.profit,43);
});
