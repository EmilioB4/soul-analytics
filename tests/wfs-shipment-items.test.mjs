import test from 'node:test';import assert from 'node:assert/strict';
import {downloadWfsShipmentItems,sortWfsShipments,normalizeWfsShipment} from '../lib/wfs-shipments.ts';
const item={shipmentId:'new-shipment',sku:'lego',gtin:'123',itemDesc:'Exact product',itemQty:24,receivedQty:0,damagedQty:0};
test('shipment SKU pagination uses the exact ID and reported units, not case-pack multiplication',async()=>{
 const paths=[];const rows=await downloadWfsShipmentItems(async path=>{paths.push(path);return {headers:{totalCount:51},payload:Array.from({length:paths.length===1?50:1},(_,i)=>({...item,sku:'sku-'+((paths.length-1)*50+i),vendorPackQty:12,innerPackQty:2}))};},'new-shipment');
 assert.equal(rows.length,51);assert.equal(rows[0].units,24);assert.equal(rows[0].received,0);assert.match(paths[0],/inbound-shipment-items\?shipmentId=new-shipment&offset=0&limit=50/);assert.match(paths[1],/offset=50/);
});
test('unrelated, repeated, incomplete or malformed shipment items fail instead of hiding missing units',async()=>{
 for(const response of [{},{payload:[{...item,shipmentId:'other'}]},{payload:[item,item]},{headers:{totalCount:2},payload:[item]}])await assert.rejects(downloadWfsShipmentItems(async()=>response,'new-shipment'));
 const rows=await downloadWfsShipmentItems(async()=>({payload:[{...item,itemQty:null,receivedQty:null}]}),'new-shipment');assert.equal(rows[0].units,null);assert.equal(rows[0].received,null);
});
test('active shipments precede closed history and newest creation dates appear first without changing statuses',()=>{
 const row=(id,status,createdDate)=>({data:normalizeWfsShipment({shipmentId:id,status,createdDate,shipmentUnits:24,receivedUnits:0})});
 const input=[row('closed','CLOSED','2026-12-08'),row('older','AWAITING_DELIVERY','2026-11-01'),row('newest','SUBMITTED','2026-12-07')];
 assert.deepEqual(sortWfsShipments(input).map(r=>r.data.id),['newest','older','closed']);assert.equal(input[0].data.status,'CLOSED');
});
