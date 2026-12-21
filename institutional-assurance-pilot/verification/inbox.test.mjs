import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceFile } from '../public/pilot/civic/inbox.js';
const now = Date.parse('2026-12-21T12:30:00.000Z');
const canonical = {
  proposalId:'model-a', state:'Example jurisdiction', stateCode:'FL',
  officeId:'H:001', office:'Example office', proposalTitle:'Test proposal',
  subject:'Approved subject', body:'Approved message', officialUrl:'https://www.flhouse.gov/Representatives'
};
const resolve = ({proposalId,state,office})=>
  proposalId==='model-a' && state==='FL' && office==='H:001' ? canonical : null;
const event=(code,at=now)=>({code,at});
const rec=(extra={})=>({created:now-1000,phase:'reply',data:{...canonical,expires:null},reason:'',
  history:[{at:now-1000,message:'Local history only'},event('form',now-100),event('reply')],...extra});
const encode=(r=rec())=>practiceFile.encode([r],resolve,now);
const decode=(s,f=resolve)=>practiceFile.decode(s,f,now);
function revise(fn){
  const packet=JSON.parse(encode());fn(packet.tickets[0],packet);return JSON.stringify(packet);
}
test('portable ticket contains only catalog IDs, time, local state and report codes',()=>{
  const raw=encode(),packet=JSON.parse(raw);
  assert.deepEqual(Object.keys(packet).sort(),['format','tickets']);
  assert.deepEqual(packet.tickets,[{proposalId:'model-a',state:'FL',office:'H:001',created:now-1000,phase:'reply',held:false,events:[event('form',now-100),event('reply')]}]);
  assert.doesNotMatch(raw,/Approved|Local history|http|Example/);
  const [r]=decode(raw);
  assert.equal(r.phase,'reply');assert.ok(r.restored);assert.equal(r.data.body,canonical.body);
  assert.match(r.history.at(-1).message,/unverified/);
  assert.equal(encode(r),raw);
});
test('rebuilds only from approved current entries and retains every hold',()=>{
  const [r]=decode(encode(),()=>({...canonical,body:'New approved text',routeHold:true}));
  assert.equal(r.data.body,'New approved text');assert.ok(r.reason);
  const hold=encode(rec({reason:'Route issue with internal details'}));
  assert.doesNotMatch(hold,/internal/);assert.ok(decode(hold)[0].reason);
  assert.ok(decode(encode(),()=>({...canonical,validUntil:'2025-01-01'}))[0].reason);
  assert.ok(decode(encode(),()=>({...canonical,officialUrl:'javascript:example'}))[0].reason);
});
test('rejects unknown references, arbitrary text, unexpected fields and malformed files',()=>{
  for(const change of [t=>t.subject='untrusted',t=>t.officialUrl='https://example.test',
    t=>t.office='office@example.test',t=>t.state='ZZ',t=>t.proposalId='unknown',
    t=>t.events[0].message='user data',t=>t.events[0].code='delivered',t=>t.held='false',
    (t,f)=>f.format='old',(t,f)=>f.contact='arbitrary',(t,f)=>f.tickets=[]])
    assert.throws(()=>decode(revise(change)));
  for(const value of ['','{','[]','null',' '.repeat(2097153)])assert.throws(()=>decode(value));
  assert.throws(()=>decode(encode(),()=>({...canonical,officeId:'H:003'})));
  assert.throws(()=>encode(rec({data:{...canonical,officeId:'H:003'}})));
});
test('replays only legal, chronological self-reports and rejects invented verified status',()=>{
  for(const change of [t=>t.phase='delivered',t=>t.phase='draft',t=>t.events.reverse(),
    t=>t.events[0].code='undo',t=>t.events[0].at=now-1001,t=>t.events[1].at=now+1,
    t=>t.created=now+1,t=>t.created=null,t=>t.events.push(event('reply'))])
    assert.throws(()=>decode(revise(change)));
  const undo=rec({phase:'draft',history:[event('form'),event('reply'),event('undo'),event('undo')]});
  assert.equal(decode(encode(undo))[0].phase,'draft');
});
test('rejects entire file for one bad record and rejects duplicates without overwriting',()=>{
  assert.throws(()=>decode(revise((t,f)=>f.tickets.push({...t,office:'BAD'}))));
  assert.throws(()=>decode(revise((t,f)=>f.tickets.push(t))),/duplicate/);
  const [r]=decode(encode());const existing=new Set([r.key]);
  assert.throws(()=>practiceFile.decode(encode(),resolve,now,new Set(),existing),/duplicate/);
  assert.deepEqual([...existing],[r.key]);
});
