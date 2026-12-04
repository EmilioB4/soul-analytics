import type {InventoryLot} from './walmart-inventory';
export type StockLocation='home'|'ordered'|'transit'|'wfs'|'review';
export type ShipmentReceipt={id:string;status:string;units:number|null;received:number|null};
export function stockLocation(lot:InventoryLot,shipments:ShipmentReceipt[]=[]):StockLocation{
 if(lot.stage==='ordered')return 'ordered';
 if(lot.stage==='received')return 'home';
 if(lot.stage==='at_wfs')return 'wfs';
 if(lot.stage==='sent_to_wfs'){
  const match=shipments.find(s=>s.id===lot.wfs_shipment);
  // A shipment-level partial receipt cannot identify which SKU/lot arrived.
  if(match&&(['RECEIVED','COMPLETED'].includes(match.status)||(match.units!==null&&match.units>0&&match.received!==null&&match.received>=match.units)))return 'wfs';
  return 'transit';
 }
 return 'review';
}
export function transferInput(input:Record<string,unknown>){
 if(typeof input.id!=='string'||!input.id||input.id.length>120||typeof input.version!=='string'||!Number.isFinite(Date.parse(input.version)))throw Error('Refresh inventory before sending stock.');
 if(!Number.isSafeInteger(input.quantity)||Number(input.quantity)<1||Number(input.quantity)>1e9)throw Error('Choose a positive whole number of units.');
 if(typeof input.shipment!=='string'||!input.shipment.trim()||input.shipment.trim().length>180)throw Error('Enter the Walmart shipment ID.');
 return {id:input.id,version:input.version,quantity:Number(input.quantity),shipment:input.shipment.trim()};
}
