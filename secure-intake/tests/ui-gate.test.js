// Dependency-free DOM harness: tests JS decisions, not browser rendering or real HTTP.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const ids=[...readFileSync(new URL('../public/intake/index.html',import.meta.url),'utf8').matchAll(/id="([^"]+)"/g)].map(m=>m[1]);
class Element {
 constructor(){this.elements=[];this.children=[];this.events={};this.hidden=true;this.value='';this.files=[];}
 addEventListener(n,fn){this.events[n]=fn;}
 replaceChildren(){this.children=[];}
 append(...c){this.children.push(...c);}
 querySelectorAll(){return [];}
 cloneNode(){return Object.assign(new Element(),this);}
}
const turn=()=>new Promise(r=>setImmediate(r));
async function fixture(mode){
 const el=Object.fromEntries(ids.map(id=>[id,new Element()]));
 globalThis.document={getElementById:id=>el[id],createElement:()=>new Element()};
 const calls=[];
 globalThis.fetch=async (url,opt)=>{
  const path=new URL(url).pathname;calls.push({path,body:JSON.parse(opt.body)});
  let result;
  if(path.endsWith('status_v1')){if(mode==='offline')throw Error('offline');result=mode;}
  else if(path.endsWith('/token'))result={access_token:'synthetic-test-token'};
  else if(path.endsWith('list_v1'))result=[];
  else if(path.endsWith('history_v1'))result={consent:{accepted_at:'test'},leads:[],audit:[]};
  else result=null;
  return {ok:true,status:200,json:async()=>result};
 };
 await import('../public/intake/app.js?case='+encodeURIComponent(mode));
 await turn();
 return {el,calls,submit:(value)=>el.auth.events.submit({preventDefault(){},submitter:{value}})};
}
test('UI fails closed on missing or unknown availability and rejects synthetic registration and nonfixture bytes',async()=>{
 for(const mode of ['closed','offline','unexpected']){
  const {el,calls}=await fixture(mode);
  assert.equal(el.closed.hidden,false);assert.equal(el.account.hidden,true);assert.equal(el.desk.hidden,true);
  assert.ok(calls.every(x=>x.path.endsWith('status_v1')));
 }
 const {el,calls,submit}=await fixture('synthetic');
 assert.equal(el.account.hidden,false);
 await submit('signup');assert.ok(!calls.some(x=>x.path==='/auth/v1/signup'));
 await submit('signin');assert.equal(el.desk.hidden,false);
 const other=new TextEncoder().encode('%PDF-1.4 not an approved fixture');
 el.files.files=[{name:'synthetic.pdf',size:other.length,arrayBuffer:async()=>other.buffer}];
 await el.upload.events.submit({preventDefault(){}});
 assert.ok(!calls.some(x=>x.path.endsWith('receive_v1')),'nonfixture bytes must never leave tab');
 await el.logout.onclick();assert.equal(el.desk.hidden,true);assert.equal(el.email.value,'');assert.equal(el.receipts.children.length,0);
});
