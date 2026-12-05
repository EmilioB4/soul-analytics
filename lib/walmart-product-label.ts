export function walmartProductLabel(item:{name:string}){
 const name=item.name.split(/\s[-–]\s/)[0].replace(/,?\s+(?:Building Toy|Buildable|Toy Set|for Kids|for Boys|Ages \d).*$/i,'').trim();
 const set=/\blego\b/i.test(item.name)?item.name.match(/\b\d{5,6}\b/g)?.at(-1):null;
 return name+(set&&!name.includes(set)?' · '+set:'');
}
