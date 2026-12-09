import test from 'node:test';import assert from 'node:assert/strict';
import {walmartPayoutStatement} from '../lib/walmart-payout-statement.ts';
const statement=(account={})=>({status:'OK',statusCode:200,payload:{sellerInfo:{paymentStatus:'ACTIVE',bankAccount:'PRIVATE'},accountSummary:{closingBalance:'1234.56',paidToYou:0,scheduledSettlementDate:'2026-12-15',...account}}});
test('reported balance and paid amounts remain separate; zero and negative balances are not hidden',()=>{
 const r=walmartPayoutStatement(statement());assert.equal(r.balance,1234.56);assert.equal(r.paidToYou,0);assert.equal(r.scheduledDate,'2026-12-15');assert.equal(JSON.stringify(r).includes('PRIVATE'),false);
 assert.equal(walmartPayoutStatement(statement({closingBalance:-12.34,paidToYou:75})).balance,-12.34);
 assert.equal(walmartPayoutStatement(statement({paidToYou:null})).paidToYou,null);
});
test('missing, malformed or foreign-currency statement amounts never become a displayed zero',()=>{
 for(const value of [{},statement({closingBalance:null}),statement({closingBalance:'bad'}),statement({paidToYou:-1}),statement({currency:'CAD'}),statement({scheduledSettlementDate:'2026-02-30'})])assert.throws(()=>walmartPayoutStatement(value));
});
