import test from 'node:test';import assert from 'node:assert/strict';
import {profitRatios,ratioPercent} from '../lib/profit-ratios.ts';
test('ROI uses product costs while margin uses revenue; zero profit and losses remain visible',()=>{
 assert.deepEqual(profitRatios(30,100,50),{margin:30,roi:60});assert.deepEqual(profitRatios(0,100,50),{margin:0,roi:0});assert.deepEqual(profitRatios(-10,100,50),{margin:-10,roi:-20});assert.equal(ratioPercent(60),'60.0%');
});
test('unknown profit/costs, zero cost and non-finite data never produce invented or infinite ratios',()=>{
 assert.equal(profitRatios(null,100,50).roi,null);assert.equal(profitRatios(30,100,null).roi,null);assert.equal(profitRatios(30,100,0).roi,null);assert.equal(profitRatios(30,0,50).margin,null);assert.equal(profitRatios(NaN,100,50).roi,null);assert.equal(profitRatios(30,100,Infinity).roi,null);assert.equal(ratioPercent(null),'—');assert.equal(ratioPercent(Infinity),'—');
});
test('partial figures use covered sales and costs, not all sales or an average of platform percentages',()=>{
 assert.deepEqual(profitRatios(20,80,40),{margin:25,roi:50});assert.equal(profitRatios(20+30,80+100,40+100).roi,50/140*100);
});
