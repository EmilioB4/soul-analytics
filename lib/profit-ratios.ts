// Ratios must use the same sales and product-cost coverage as their profit.
export function profitRatios(profit:number|null|undefined,sales:number|null|undefined,cogs:number|null|undefined){
 const ratio=(basis:number|null|undefined)=>profit!=null&&Number.isFinite(profit)&&basis!=null&&Number.isFinite(basis)&&basis>0?profit/basis*100:null;
 return {margin:ratio(sales),roi:ratio(cogs)};
}
export const ratioPercent=(value:number|null)=>value===null||!Number.isFinite(value)?'—':value.toFixed(1)+'%';
