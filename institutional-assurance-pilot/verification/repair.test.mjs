import {test} from 'node:test';
import {strict as a} from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
const context={};
vm.runInNewContext(fs.readFileSync('public/pilot/repair/loop.js','utf8'),context);
const {initial,assess,apply}=context.RepairDemo;
const script=['receipt','route','ledger','readL','portal','readP'];
function run(steps=script,s=initial()){
  return steps.reduce((state,name)=>apply(state,name),s);
}
for(const mode of ['Human','AI','Hybrid'])test(mode+' cannot assert a remedy into existence',()=>{
  let s=apply(initial(),'mode',mode);
  for(const key of script){
    a(!assess(s).closed);
    const held=apply(s,'claim');
    a.equal(assess(held).task,key);
    a(!assess(held).closed);
    a.equal(apply(s,'auto'),s);
    const revoked=apply(s,'revoke');
    for(const step of [...script,'auto','drift'])a.equal(apply(revoked,step),revoked);
    s=apply(apply(revoked,'renew'),key);
  }
  a(assess(s).closed);
});
test('Each evidence gate and active authorization are necessary',()=>{
 const s=run();
 for(const ledgerRead of [false,true])for(const portalRead of [false,true])for(const permission of [true,false])for(const receipt of [850,null]){
  a.equal(assess({...s,ledgerRead,portalRead,receipt,permission}).closed,!!(ledgerRead&&portalRead&&permission&&receipt===850));
 }
 for(const p of [{receipt:580},{ledger:580},{portal:580},{permission:null}])a(!assess({...s,...p}).closed);
});
test('Stale portal reopens only the affected copy, with or without a simulated automatic refresh',()=>{
 const s=run();
 const stale=apply(s,'drift');
 a.equal(assess(stale).status,'Reopened');
 a.equal(assess(stale).count,2);
 a.equal(stale.portal,580);
 const auto=apply(s,'auto');
 a.equal(auto.audit.at(-2).event,'drift');
 a.equal(assess(auto).status,'Reopened');
 a.equal(assess(auto).task,'readP');
 a.equal(auto.portal,850);
 a.equal(auto.ledger,s.ledger);a.equal(auto.receipt,s.receipt);
 a.equal(auto.original.ledger,580);a.equal(auto.audit.filter(r=>r.event==='ledger').length,1);
 a.equal(apply(auto,'auto'),auto);
 a(assess(apply(auto,'readP')).closed);
 a(assess(run(['portal','readP'],stale)).closed);
 a.equal(s.audit.length,7);
});
test('Removing receipt reopens evidence collection without replaying correction',()=>{
 const s=apply(run(),'absent');
 a.equal(assess(s).task,'receipt');a(!assess(s).closed);
 const fixed=apply(s,'receipt');a(assess(fixed).closed);
 a.equal(fixed.audit.filter(r=>r.event==='ledger').length,1);
});
test('Fixed exercise has no intake, ads or external actions',()=>{
 const src='public/pilot/repair/';
 const page=fs.readFileSync(src+'index.html','utf8');
 const js=['view.js','loop.js'].map(f=>fs.readFileSync(src+f,'utf8')).join('');
 a.match(page,/connect-src 'none'/);a.doesNotMatch(page,/<(?:input|textarea|form|iframe)\b/);
 a.doesNotMatch(js,/localStorage|sessionStorage|document.cookie|fetch\(|XMLHttpRequest|sendBeacon|new WebSocket|\.innerHTML/);
 a.match(fs.readFileSync('public/pilot/index.html','utf8'),/href="\/pilot\/repair\/"/);
});
