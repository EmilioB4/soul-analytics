import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
test('repricing SQL is idempotent, private, versioned, audited and rate limited without touching prices',async()=>{
 const db=new PGlite();try{
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create table walmart_wfs_inventory(owner_id uuid,sku text,primary key(owner_id,sku));');
 const sql=fs.readFileSync(new URL('../supabase/walmart_repricing.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
 const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
 for(const id of [a,b])await db.query('insert into auth.users values($1)',[id]);await db.query('insert into walmart_wfs_inventory values($1,$2)',[a,'sku']);
 const save=(owner,version=null)=>db.query('select save_walmart_repricing_rule($1,$2,$3,$4)',[owner,'sku',JSON.stringify({cogs:40}),version]);
 await assert.rejects(save(b),/Import this WFS SKU/);await save(a);await assert.rejects(save(a),/Rule changed/);
 const version=(await db.query('select updated_at::text v from walmart_repricing_rules where owner_id=$1',[a])).rows[0].v;await save(a,version);await assert.rejects(save(a,version),/Rule changed/);
 assert.equal((await db.query('select claim_walmart_repricing_check($1) v',[a])).rows[0].v,true);assert.equal((await db.query('select claim_walmart_repricing_check($1) v',[a])).rows[0].v,false);assert.equal((await db.query('select claim_walmart_repricing_check($1) v',[b])).rows[0].v,true);
 await db.query('select record_walmart_repricing_insight($1,$2,$3)',[a,'sku',JSON.stringify({current:100})]);await assert.rejects(db.query('select record_walmart_repricing_insight($1,$2,$3)',[b,'sku','{}']),/WFS SKU not found/);
 assert.equal((await db.query('select count(*)::int n from walmart_repricing_history where owner_id=$1',[a])).rows[0].n,3);
 await db.exec('set role authenticated');await assert.rejects(db.query('select * from walmart_repricing_rules'),/permission denied/);await assert.rejects(db.query('select claim_walmart_repricing_check($1)',[a]),/permission denied/);await db.exec('reset role');
 }finally{await db.close();}
});
