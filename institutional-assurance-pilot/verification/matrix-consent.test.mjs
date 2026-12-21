import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createConsent,receiptEnvelope,VERSION,POLICY,RELEASE} from '../public/pilot/evidence/matrix-consent.js';
const make=()=>createConsent({id:()=>'anonymous-test',now:()=>'2026-12-21T00:00:00Z'});
test('default denies all scopes; learning cannot precede acknowledgement',()=>{
 const c=make();assert.equal(c.status().accepted,false);assert.equal(c.grant(),false);
 for(const key of ['fictional-intake','fictional-review','local-ai','realData','cloudAI','persistentEvidence','billing','researchIngestion','unknown']) assert.equal(c.allows(key),false);
});
test('acknowledgement allows fictional operation without learning',()=>{
 const c=make();c.accept();assert.equal(c.status().preference,false);for(const s of ['fictional-intake','fictional-review','local-ai'])assert.equal(c.allows(s),true);
 assert.equal(c.allows('fictional-intake','KCLP-0.0'),false);
});
test('optional grant cannot unlock any production operation; revoke preserves free access',()=>{
 const c=make();c.accept();c.grant();assert.equal(c.status().preference,true);
 for(const key of Object.keys(RELEASE)){assert.equal(RELEASE[key],false);assert.equal(c.allows(key),false);}
 c.revoke();assert.equal(c.status().preference,false);assert.equal(c.allows('fictional-intake'),true);
 assert.deepEqual(c.receipt().events.map(e=>e.decision),['accepted','granted','withdrawn']);
});
test('receipt is versioned, minimal, policy-bound and locally hashed',async()=>{
 const c=make();c.accept();c.accept();c.grant();c.grant();c.revoke();c.revoke();
 const r=c.receipt();assert.equal(r.protocol,VERSION);assert.equal(r.events.length,3);
 assert.deepEqual(Object.keys(r.events[0]).sort(),['at','decision','scope','sequence','session','version']);
 for(const [file,p] of Object.entries(POLICY))assert.equal(createHash('sha256').update(readFileSync(new URL('../public/pilot/evidence/'+file,import.meta.url))).digest('hex'),p.sha256);
 assert.equal((await receiptEnvelope(r)).sha256,createHash('sha256').update(JSON.stringify(r)).digest('hex'));
 assert.ok(Object.isFrozen(RELEASE));assert.ok(Object.isFrozen(POLICY));
});
test('new session never inherits old permissions; old event objects immutable',()=>{
 const c=make();c.accept();c.grant();const r=c.receipt();assert.throws(()=>{r.events[0].decision='fake'});r.events.pop();assert.equal(c.receipt().events.length,2);
 assert.deepEqual(createConsent().status(),{accepted:false,preference:false,version:VERSION});
});
test('future stores have separate restricted contracts and no raw content fields in learning',()=>{
 const evidence=JSON.parse(readFileSync(new URL('../protocol/evidence.schema.json',import.meta.url)));
 const learning=JSON.parse(readFileSync(new URL('../protocol/learning.schema.json',import.meta.url)));
 assert.equal(evidence.additionalProperties,false);assert.equal(learning.additionalProperties,false);
 assert.deepEqual(Object.keys(evidence.properties).filter(x=>Object.hasOwn(learning.properties,x)),[]);
 assert.deepEqual(Object.keys(learning.properties),['contribution_id','authorization_id','consent_version','metric','value','expires_at']);
});
