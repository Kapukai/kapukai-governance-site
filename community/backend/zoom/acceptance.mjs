// Local PostgreSQL. Provide the existing three scoped functions as a read-only DDL snapshot via argv[2].
import { PGlite } from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
try{
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema private;
create function private.kapukai_crm_email_hash(text) returns text language sql as $$ select md5($1) $$;
create table public.kapukai_interest_registry(id uuid primary key default gen_random_uuid(),email text unique,interests text[],status text,consent_version text,source_path text);
create table public.kapukai_scoped_intents(id uuid primary key default gen_random_uuid(),registry_id uuid,request_id uuid,token_hash text unique,topics text[],consent_version text,source_path text,newsletter_cadence text,tool_interests text[],request_seq bigint generated always as identity,delivery_state text default 'pending',provider_message_id text,requested_at timestamptz default now(),confirmed_at timestamptz,expires_at timestamptz default now()+interval '48 hours',manage_expires_at timestamptz default now()+interval '180 days',state text default 'pending',unique(registry_id,request_id));
create table public.kapukai_scoped_consent_events(registry_id uuid,intent_id uuid,event_type text,topics text[],consent_version text,affected_grants jsonb);
create table public.kapukai_scoped_subscriptions(registry_id uuid,topic text,state text,cadence text,tool_interests text[],consent_version text,confirmed_at timestamptz,updated_at timestamptz,revoked_at timestamptz,last_intent_id uuid,primary key(registry_id,topic));
create table public.kapukai_crm_exclusions(email_hash text);
create table public.kapukai_crm_outbox(email text primary key,hubspot_email_optout boolean,state text,generation bigint,synced_generation bigint);
create function public.kapukai_scoped_is_open() returns boolean language sql as $$ select true $$;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;`);
await db.exec(readFileSync(process.argv[2],'utf8'));
await db.exec(readFileSync(new URL('./install.sql',import.meta.url),'utf8'));
await db.exec(readFileSync(new URL('./monitor.sql',import.meta.url),'utf8').split('select cron.schedule')[0]);
const q=async (query,args=[])=>(await db.query(query,args)).rows;
const request=(id,hash,slots=['weekly'])=>q("select public.kapukai_zoom_request_v1('test@example.invalid',array['free_classes'],$1,$2,'kapukai-scoped-v2-2026-10-08','monthly','{}',$3) as r",[hash,id,slots]);
const lifecycle=async()=> (await q("select stage from kapukai_zoom.lifecycle order by requested_at,intent_id")).map(r=>r.stage);
const token=(hash,action)=>q('select public.kapukai_scoped_token($1,$2,$3) as r',[hash,action,action==='revoke'?['free_classes']:null]);
const first=crypto.randomUUID(),hash='1'.repeat(64);
for(const role of ['anon','authenticated']){
 await db.exec('set role '+role);
 await assert.rejects(request(first,hash),{code:'42501'});
 await assert.rejects(q('select * from kapukai_zoom.preferences'),{code:'42501'});
 await db.exec('reset role');
}
await db.exec('set role service_role');
await assert.rejects(request(first,hash,[]),/INVALID_ZOOM_CHOICES/);
const [{r}]=await request(first,hash);assert.equal(r.result,'created');
assert.equal((await request(first,'2'.repeat(64)))[0].r.result,'duplicate');
await db.exec('reset role');
assert.deepEqual(await lifecycle(),['awaiting_confirmation']);
await q("select public.kapukai_scoped_mail_result($1,'unknown',null)",[r.intent_id]);
assert.deepEqual(await lifecycle(),['reconcile_mail']);
await db.exec('select kapukai_zoom.observe();select kapukai_zoom.observe()');
assert.equal((await q("select * from kapukai_zoom.exceptions")).length,1);

assert.equal((await token(hash,'confirm'))[0].r.result,'confirmed');
assert.deepEqual(await lifecycle(),['reconcile_crm']);
await db.exec('select kapukai_zoom.observe()');
assert.equal((await q("select disposition from kapukai_zoom.exceptions where cause='reconcile_mail'"))[0].disposition,'confirmation_observed');
await db.exec("insert into public.kapukai_crm_outbox values('test@example.invalid',false,'synced',1,1)");
assert.deepEqual(await lifecycle(),['confirmed_interest']);
await db.exec('select kapukai_zoom.observe()');
assert.equal((await q("select disposition from kapukai_zoom.exceptions where cause='reconcile_crm'"))[0].disposition,'sync_verified');
await db.exec('update public.kapukai_crm_outbox set hubspot_email_optout=true');
assert.deepEqual(await lifecycle(),['suppressed']);
await db.exec('update public.kapukai_crm_outbox set hubspot_email_optout=false');
const second='3'.repeat(64);
await request(crypto.randomUUID(),second,['popup']);await token(second,'confirm');
assert.deepEqual((await lifecycle()).sort(),['confirmed_interest','superseded']);
assert.equal((await q("select popup,weekly from kapukai_zoom.dashboard where stage='confirmed_interest'"))[0].popup,1);
await token(second,'revoke');
assert.ok((await lifecycle()).every(s=>s==='withdrawn'));
await db.exec("update public.kapukai_interest_registry set status='suppressed'");
assert.equal((await request(crypto.randomUUID(),'4'.repeat(64)))[0].r.result,'suppressed');
assert.ok((await lifecycle()).every(s=>s==='suppressed'));
console.log('PASS: private grants, validation, duplicate, mail uncertainty, confirmed topic, CRM correction, opt-out, replaced slot, withdrawal, suppression');
}finally{await db.close();}
