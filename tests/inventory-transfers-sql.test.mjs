import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
test('atomic stock moves preserve units, costs and sold history, reject retries and isolate owners',async()=>{const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$select null::uuid$$;create table wfs_shipments(owner_id uuid,shipment_id text,data jsonb);`);
 await db.exec(fs.readFileSync(new URL('../supabase/walmart_inventory.sql',import.meta.url),'utf8'));const sql=fs.readFileSync(new URL('../supabase/walmart_inventory_transfers.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
 const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';for(const id of [a,b])await db.query('insert into auth.users values($1)',[id]);
 const lot={id:'one',sku:'sku',name:'Test',qty:'10',sold:'2',left:'8',unit_cost:'20',stage:'received'};
 await db.query('select save_walmart_inventory($1,$2,$3,null)',[a,JSON.stringify([lot]),'test']);
 const version=()=>db.query("select updated_at::text v from walmart_inventory_lots where owner_id=$1 and external_id='one'",[a]).then(r=>r.rows[0].v);const old=await version();
 const move=(owner,n,v)=>db.query('select transfer_walmart_inventory($1,$2,$3,$4,$5)',[owner,'one',v,n,'S1']);
 await assert.rejects(move(b,2,old),/Inventory changed/);await assert.rejects(move(a,9,old),/exceeds/);await move(a,3,old);await assert.rejects(move(a,3,old),/Inventory changed/);
 let rows=(await db.query('select data from walmart_inventory_lots where owner_id=$1',[a])).rows.map(r=>r.data);assert.equal(rows.length,2);assert.equal(rows.reduce((n,l)=>n+Number(l.qty),0),10);assert.equal(rows.reduce((n,l)=>n+Number(l.sold),0),2);assert.equal(rows.reduce((n,l)=>n+Number(l.left)*Number(l.unit_cost),0),160);
 assert.equal(rows.find(l=>l.stage==='received').left,'5');assert.equal(rows.find(l=>l.stage==='sent_to_wfs').left,'3');
 await db.query('insert into wfs_shipments values($1,$2,$3)',[b,'S1',JSON.stringify({status:'COMPLETED'})]);await db.query('select reconcile_walmart_inventory_receipts($1)',[a]);assert.equal((await db.query("select count(*)::int n from walmart_inventory_lots where data->>'stage'='at_wfs'")).rows[0].n,0);
 await db.query('insert into wfs_shipments values($1,$2,$3)',[a,'S1',JSON.stringify({status:'RECEIVING',units:10,received:3})]);await db.query('select reconcile_walmart_inventory_receipts($1)',[a]);assert.equal((await db.query("select count(*)::int n from walmart_inventory_lots where data->>'stage'='at_wfs'")).rows[0].n,0);
 await db.query("update wfs_shipments set data=$1 where owner_id=$2",[JSON.stringify({status:'COMPLETED'}),a]);await db.query('select reconcile_walmart_inventory_receipts($1)',[a]);await db.query('select reconcile_walmart_inventory_receipts($1)',[a]);assert.equal((await db.query("select count(*)::int n from walmart_inventory_lots where data->>'stage'='at_wfs'")).rows[0].n,1);
 await move(a,5,await version());rows=(await db.query('select data from walmart_inventory_lots where owner_id=$1',[a])).rows.map(r=>r.data);assert.equal(rows.reduce((n,l)=>n+Number(l.qty),0),10);assert.equal(rows.find(l=>l.id==='one').left,'0');
 await db.exec('set role authenticated');await assert.rejects(db.query('select transfer_walmart_inventory($1,$2,$3,$4,$5)',[a,'one',old,1,'S1']),/permission denied/);await db.exec('reset role');
 }finally{await db.close();}});
