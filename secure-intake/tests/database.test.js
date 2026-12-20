import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Postgres roles exercise closed gate, custody, consent and cross-account denial in isolated engine',async()=>{
 const db=new PGlite();
 try {
 await db.exec(`
 create role anon; create role authenticated;
 create schema auth;
 create table auth.users(id uuid primary key,aud text,role text,email text,email_confirmed_at timestamptz,is_anonymous boolean);
 create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id),not_after timestamptz);
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
 `);
 await db.exec(read('db/install.sql'));
 const results=await db.exec('begin;\n'+read('tests/db-security.sql')+'\nrollback;');
 const pass=results.flatMap(r=>r.rows??[]).find(r=>r.test_result);
 assert.ok(pass,JSON.stringify(results).slice(-350));
 console.log(pass.test_result);
 assert.deepEqual((await db.query("select mode from kapukai_intake_v1.control")).rows,[{mode:'closed'}]);
 assert.equal(Number((await db.query('select count(*) as n from auth.users')).rows[0].n),0);
 assert.equal(Number((await db.query('select count(*) as n from kapukai_intake_v1.originals')).rows[0].n),0);
 }finally{await db.close();}
});
