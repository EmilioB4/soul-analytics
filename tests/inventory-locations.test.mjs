import test from 'node:test';import assert from 'node:assert/strict';
import {stockLocation,transferInput} from '../lib/inventory-locations.ts';
test('sent stock leaves home and partial receipts cannot move an entire SKU to WFS',()=>{
 const lot={stage:'sent_to_wfs',wfs_shipment:'S1'};
 assert.equal(stockLocation({stage:'received'}),'home');assert.equal(stockLocation({stage:'ordered'}),'ordered');assert.equal(stockLocation(lot),'transit');
 assert.equal(stockLocation(lot,[{id:'S1',status:'RECEIVING',units:20,received:2}]),'transit');
 assert.equal(stockLocation(lot,[{id:'S1',status:'ARRIVED',units:20,received:0}]),'transit');
 assert.equal(stockLocation(lot,[{id:'S2',status:'COMPLETED'}]),'transit');
 assert.equal(stockLocation(lot,[{id:'S1',status:'COMPLETED'}]),'wfs');
 assert.equal(stockLocation(lot,[{id:'S1',status:'RECEIVING',units:20,received:20}]),'wfs');
 assert.equal(stockLocation({stage:'listed'}),'review');
});
test('transfer requests require a version, exact shipment ID and positive whole quantity',()=>{
 const input={id:'lot',version:'2026-12-04T12:00:00Z',shipment:' S1 ',quantity:3};
 assert.equal(transferInput(input).shipment,'S1');for(const bad of [{quantity:0},{quantity:1.2},{quantity:'2'},{shipment:''},{version:'invalid'}])assert.throws(()=>transferInput({...input,...bad}));
});
