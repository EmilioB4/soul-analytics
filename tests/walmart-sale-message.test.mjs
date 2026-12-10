import test from 'node:test';import assert from 'node:assert/strict';import {saleTimestamp,saleImage,walmartSaleMessage} from '../lib/walmart-sale-message.ts';
const sale={order_id:'order-1',line_id:'1',sku:'lego',product_name:'LEGO Skyline 76917',quantity:2,revenue:79.98,fulfillment:'WFS',sold_at:'2026-11-17T00:00:00Z'};
test('Discord sale card shows actual line total, quantity, unit price and verified Walmart image with mentions disabled',()=>{const message=walmartSaleMessage({...sale,image:'https://i5.walmartimages.com/asr/listing.jpg'},'https://example.test');const embed=message.embeds[0];assert.equal(embed.fields[0].value,'**$79.98**\n$39.99 each');assert.equal(embed.fields[1].value,'2');assert.equal(embed.fields[2].value,'WFS');assert.match(embed.description,/\*\*LEGO Skyline 76917\*\*/);assert.match(embed.description,/Order \|\|order-1\|\|/);assert.equal(embed.author.name,'🛒 New Walmart Sale');assert.equal(embed.title,undefined);assert.equal(embed.color,0x22c55e);assert.equal(embed.thumbnail.url,'https://i5.walmartimages.com/asr/listing.jpg');assert.deepEqual(message.allowed_mentions.parse,[]);assert.equal(message.username,'Sale alert');assert.equal(JSON.stringify(message).includes('buyer'),false);});
test('images require an allowed HTTPS Walmart image host and fall back without breaking the sale',()=>{for(const url of ['http://i5.walmartimages.com/a.jpg','https://evil.test/a.jpg','https://walmartimages.com.evil.test/a.jpg','https://user:secret@i5.walmartimages.com/a.jpg'])assert.equal(saleImage(url),null);assert.equal(saleImage('https://i5.walmartimages.com/a.jpg'),'https://i5.walmartimages.com/a.jpg');const message=walmartSaleMessage({...sale,product_name:'Other item',image:'https://evil.test/1'},null);assert.equal(message.embeds[0].thumbnail,undefined);});
test('sale timestamps retain exact placement time and date-only rows do not invent a time for eligibility',()=>{assert.equal(saleTimestamp('2026-11-17'),null);assert.equal(saleTimestamp(null),null);assert.equal(saleTimestamp('not a date'),null);assert.equal(saleTimestamp('2026-11-17T01:23:00Z'),'2026-11-17T01:23:00.000Z');assert.equal(saleTimestamp(1794873600000),'2026-11-17T00:00:00.000Z');});

test('sale layout escapes product markdown and keeps single-unit pricing compact',()=>{const embed=walmartSaleMessage({...sale,product_name:'Item **bold** | spoiler',quantity:1,revenue:39.99,fulfillment:'SF'},null).embeds[0];assert.equal(embed.fields[0].value,'**$39.99**');assert.equal(embed.fields[2].value,'Seller fulfilled');assert.ok(embed.description.includes('\\*\\*bold\\*\\*'));assert.ok(embed.description.includes('\\| spoiler'));assert.equal(embed.fields[3].inline,false);assert.match(embed.fields.find(f=>f.name==='Manage order').value,/seller\.walmart\.com/);});

test('product-name matches never substitute bundled images for a missing Walmart listing image',()=>{const shrek={...sale,sku:'shrekminifigs',product_name:'LEGO Minifigures Shrek Series 6-Pack - Mystery Box Set - 6 Collectible Shrek Toys for Boys & Girls, Ages 6+ - 66815',quantity:1,revenue:37.69};assert.equal(walmartSaleMessage(shrek,'https://example.test').embeds[0].thumbnail,undefined);assert.equal(walmartSaleMessage(sale,'https://example.test').embeds[0].thumbnail,undefined);assert.equal(walmartSaleMessage({...shrek,image:'https://i5.walmartimages.com/asr/actual.png'},'https://example.test').embeds[0].thumbnail.url,'https://i5.walmartimages.com/asr/actual.png');});
test('product name hyperlinks only to an exact Walmart item page and keeps Markdown escaped',()=>{
 const payload=walmartSaleMessage({...sale,product_name:'LEGO [Shrek] (66815)',product_url:'https://www.walmart.com/ip/123456789'},null);
 assert.ok(payload.embeds[0].description.startsWith('**[LEGO \\[Shrek\\] \\(66815\\)](https://www.walmart.com/ip/123456789)**'));
 for(const product_url of ['https://evil.test/ip/123','https://www.walmart.com.evil.test/ip/123','https://www.walmart.com/ip/123) @everyone','javascript:alert(1)',null]){
  assert.ok(walmartSaleMessage({...sale,product_url},null).embeds[0].description.startsWith('**LEGO Skyline 76917**'));
 }
});

test('sale alerts show estimated order profit, actual zeroes, losses and explicit unavailability',()=>{
 for(const [amount,expected] of [[12.34,'$12.34'],[0,'$0.00'],[-4.5,'-$4.50']]){
  const message=walmartSaleMessage({...sale,order_profit:{amount,notes:['Includes estimated fees']}},null);
  const field=message.embeds[0].fields.find(f=>f.name==='Est. order profit');
  assert.ok(field.value.includes(expected));assert.ok(field.value.includes('Includes estimated fees'));
 }
 const missing=walmartSaleMessage({...sale,order_profit:{amount:null,notes:['Product costs missing']}},null).embeds[0].fields.find(f=>f.name==='Est. order profit');
 assert.ok(missing.value.includes('Unavailable'));assert.ok(missing.value.includes('Product costs missing'));assert.ok(!missing.value.includes('$0.00'));
 const invalid=walmartSaleMessage({...sale,order_profit:{amount:NaN,notes:[]}},null).embeds[0].fields.find(f=>f.name==='Est. order profit');assert.ok(invalid.value.includes('Unavailable'));
});
