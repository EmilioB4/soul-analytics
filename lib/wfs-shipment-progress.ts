import type {WfsShipment} from './wfs-shipments';
export type ShipmentPhase='shipment'|'delivery'|'checkin'|'receiving'|'complete'|'issue'|'unknown';
// The latest status controls current progress. Saved milestones are historical
// notification evidence and may belong to an earlier check or shipment leg.
export function wfsShipmentProgress(s:WfsShipment){
 const status=s.status;let phase:ShipmentPhase='unknown',label=status.toLowerCase().replaceAll('_',' ').replace(/^./,v=>v.toUpperCase()),index=0;
 if(/CANCEL|FAIL/.test(status)){phase='issue';}
 else if(['CLOSED','RECEIVED','COMPLETED'].includes(status)){phase='complete';index=3;}
 else if(['RECEIVING_IN_PROGRESS','RECEIVING'].includes(status)){phase='receiving';label='Receiving';index=3;}
 else if(['ARRIVED','DELIVERED','CHECKED_IN'].includes(status)){phase='checkin';label=status==='CHECKED_IN'?'Awaiting receiving':'Awaiting check-in';index=2;}
 else if(['AWAITING_DELIVERY','IN_TRANSIT','TRANSFER_IN_PROGRESS','MOVED','SHIPPED'].includes(status)){phase='delivery';label=['TRANSFER_IN_PROGRESS','MOVED'].includes(status)?'In transfer':status==='IN_TRANSIT'||status==='SHIPPED'?'In transit':'Awaiting delivery';index=1;}
 else if(['SUBMITTED','ALLOCATED','PROCESSED','PROCESSED_GDM','CREATED','READY_TO_SHIP'].includes(status)){phase='shipment';label='Awaiting shipment';}
 const labels=['Shipment','Delivery','Check-in','Receiving'];labels[index]=label;
 return {phase,label,index,steps:labels.map((name,i)=>({label:name,current:i===index,done:i<index&&phase!=='issue'&&phase!=='unknown'}))};
}
