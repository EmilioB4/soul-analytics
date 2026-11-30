import test from 'node:test';import assert from 'node:assert/strict';
import {storePlans,resolveEbaySchedule,scheduleFee,findFeeCategories} from '../lib/ebay-fee-schedules.ts';
import {calculateEbayFees} from '../lib/ebay-fee-calculator.ts';
const fee=(plan,category,base)=>Math.round(scheduleFee(base,resolveEbaySchedule(plan,category,base))*100)/100;
test('Store tiers distinguish Starter from Basic+, including computer tiers and accessories',()=>{
 assert.deepEqual(storePlans.map(p=>p.id),['none','starter','basic','premium','anchor','enterprise']);
 for(const plan of ['none','starter'])assert.equal(fee(plan,'laptops',3000),408);
 for(const plan of ['basic','premium','anchor','enterprise']){assert.equal(fee(plan,'laptops',3000),195.5);assert.equal(fee(plan,'computers',3000),245.5);assert.equal(fee(plan,'computer-accessories',3000),329.25);}
 assert.equal(storePlans.find(p=>p.id==='enterprise').monthly,null);
});
test('whole-sale thresholds differ from progressive tiers, including three-tier watches',()=>{
 assert.equal(fee('basic','handbags',2000),260);assert.equal(fee('basic','handbags',2000.01),140);
 assert.equal(fee('basic','jewelry',5000),650);assert.equal(fee('basic','jewelry',5001),350.07);
 assert.equal(fee('basic','bullion',1500),112.5);assert.equal(fee('basic','bullion',1501),75.05);assert.equal(fee('basic','bullion',10001),450.05);
 assert.equal(fee('basic','watches',6000),315);assert.equal(fee('none','watches',8000),587.5);
 assert.equal(fee('basic','coins',5000),383.5);assert.equal(fee('basic','motor-parts',2000),138.5);
});
test('sneakers waive fixed fee at $150; heavy equipment adds mandatory insertion exactly once',()=>{
 const input={price:150,buyerShipping:0,buyerTax:0,cost:40,label:8,packaging:1,rate:13.6,threshold:7500,excessRate:2.35,adRate:0,extraRate:0,insertion:0,feeTax:0,other:0,orderFee:.4};
 const calc=(category,price)=>{const s=resolveEbaySchedule('basic',category,price);return calculateEbayFees({...input,price},{finalValue:scheduleFee(price,s),orderFee:s.orderFee,automaticInsertion:s.automaticInsertion});};
 assert.equal(calc('sneakers',150).orderFee,0);assert.equal(calc('sneakers',149.99).orderFee,.4);assert.equal(calc('sneakers',150).profit,90.5);
 assert.equal(calc('heavy',1000).sellingFees,45.4);assert.equal(calc('heavy',1000).automaticInsertion,20);
});
test('category search accepts product aliases and unknown/special categories never silently default',()=>{
 assert.ok(findFeeCategories('Pokémon').some(c=>c.id==='ccg'));assert.ok(findFeeCategories('laptop').some(c=>c.id==='laptops'));assert.ok(findFeeCategories('LEGO').some(c=>c.id==='toys'));
 assert.equal(findFeeCategories('gobbledygook').length,0);assert.throws(()=>resolveEbaySchedule('basic','',100));assert.throws(()=>resolveEbaySchedule('basic','vehicles',100));assert.equal(resolveEbaySchedule('basic','custom',100),null);
});
