import type {InventoryLot} from './walmart-inventory';
// A seller SKU can be arbitrary. Only infer a LEGO set from an unambiguous number.
export function inventorySetNumber(lot:Pick<InventoryLot,'sku'|'name'>){
 if(!/\blego\b/i.test(lot.name))return null;
 const named=[...new Set(lot.name.match(/\b\d{5,6}\b/g)||[])];
 const sku=lot.sku.match(/^(\d{5,6})(?:-1)?$/)?.[1];
 if(sku)return named.length&&(!named.includes(sku)||named.length>1)?null:sku;
 return named.length===1?named[0]:null;
}
export function inventorySetImage(lot:Pick<InventoryLot,'sku'|'name'>){const set=inventorySetNumber(lot);return set?`https://images.brickset.com/sets/images/${set}-1.jpg`:null;}
