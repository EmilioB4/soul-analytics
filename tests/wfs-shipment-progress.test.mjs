import test from 'node:test';import assert from 'node:assert/strict';
import {wfsShipmentProgress} from '../lib/wfs-shipment-progress.ts';
const shipment={status:'AWAITING_DELIVERY',milestones:['created','arrived','checked_in'],arrivedAt:'2026-12-01T00:00:00Z',received:0};
test('current awaiting-delivery status wins over saved arrival and receiving milestones',()=>{
 const result=wfsShipmentProgress(shipment);assert.equal(result.phase,'delivery');assert.equal(result.label,'Awaiting delivery');assert.equal(result.index,1);
 assert.equal(result.steps.filter(s=>s.current).length,1);assert.equal(result.steps[2].done,false);assert.equal(result.steps[3].done,false);assert.ok(!result.steps.some(s=>s.label==='Arrived'));
});
test('each live shipping/receiving phase has an explicit current label and independent color key',()=>{
 for(const [status,phase,label,index] of [['SUBMITTED','shipment','Awaiting shipment',0],['IN_TRANSIT','delivery','In transit',1],['TRANSFER_IN_PROGRESS','delivery','In transfer',1],['DELIVERED','checkin','Awaiting check-in',2],['CHECKED_IN','checkin','Awaiting receiving',2],['RECEIVING_IN_PROGRESS','receiving','Receiving',3],['CLOSED','complete','Closed',3],['RECEIVED','complete','Received',3],['FAILED','issue','Failed',0]]){
  const result=wfsShipmentProgress({...shipment,status});assert.equal(result.phase,phase);assert.equal(result.label,label);assert.equal(result.index,index);assert.equal(result.steps[index].current,true);assert.equal(result.steps[index].label,label);
 }
});
test('canceled or unrecognized states never fill delivery or check-in stages from historical milestones',()=>{
 for(const status of ['CANCELLED','FUTURE_UNKNOWN_STATUS']){const result=wfsShipmentProgress({...shipment,status,received:27});assert.ok(result.steps.every(s=>!s.done));assert.equal(result.index,0);}
});
