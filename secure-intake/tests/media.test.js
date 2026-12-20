import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {analyze,sample} from '../public/intake/matrix-core.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('PDF, image and audio receive actual byte-for-byte receipts with two independent test identities',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key,aud text,role text,email text,email_confirmed_at timestamptz,is_anonymous boolean);
 create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),not_after timestamptz);
 create function auth.jwt() returns jsonb language sql stable as $$select current_setting('request.jwt.claims',true)::jsonb$$;
 create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;`);
 await db.exec(read('db/install.sql'));
 await db.exec('begin;'+read('tests/db-security.sql').split('set local role anon;')[0]+'update kapukai_intake_v1.control set mode=\'synthetic\';');
 const fixtures=['pdf','png','wav'].map((ext,i)=>{
 const b=readFileSync(new URL('./fixtures/synthetic.'+ext,import.meta.url)); return {b,ext,mime:['application/pdf','image/png','audio/wav'][i],h:createHash('sha256').update(b).digest('hex'),req:'09000000-0000-4000-a001-00000000000'+(i+1)};});
 for(const f of fixtures)await db.query('insert into kapukai_intake_v1.fixtures values ($1) on conflict do nothing',[f.h]);
 const claim=i=>JSON.stringify({sub:'09000000-0000-4000-8000-00000000000'+i,role:'authenticated',session_id:'09000000-0000-4000-9000-00000000000'+i});
 await db.exec('set local role authenticated');
 await db.query("select set_config('request.jwt.claims',$1,true)",[claim(1)]);
 await db.query('select public.kg_intake_consent_v1(true)');
 for(const f of fixtures){
  const {rows:[{receipt:r}]}=await db.query('select public.kg_intake_receive_v1($1,$2,$3,$4,$5) as receipt',[f.req,'synthetic.'+f.ext,f.mime,f.b.toString('base64'),f.h]);
  assert.equal(r.sha256,f.h);assert.equal(r.bytes,f.b.length);
  const {rows:[{original:o}]}=await db.query('select public.kg_intake_original_v1($1) as original',[r.id]);
  assert.deepEqual(Buffer.from(o.payload,'base64'),f.b);
 }
 await db.query("select set_config('request.jwt.claims',$1,true)",[claim(2)]);
 await db.query('select public.kg_intake_consent_v1(true)');
 assert.deepEqual((await db.query('select public.kg_intake_list_v1() as receipts')).rows[0].receipts,[]);
 await db.exec('reset role;rollback;');
 assert.equal(Number((await db.query('select count(*) as n from kapukai_intake_v1.originals')).rows[0].n),0);
 }finally{await db.close();}
});
test('Existing structural matrix detects a conflict and retains source identity',()=>{
 const files=sample.map(([name,body],i)=>({name,pages:[body],id:'synthetic-'+i}));
 const r=analyze(files);assert.ok(r.findings.some(f=>f.kind==='Conflict'&&f.rows.every(x=>x.sourceKey.startsWith('synthetic-'))));
});
