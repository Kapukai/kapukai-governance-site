import {analyze} from './matrix-core.js';
import {URL_BASE, PUBLIC_KEY} from './config.js';
const $=id=>document.getElementById(id);
let mode='closed', token=null, busy=false, consent=false, rows=[];
const extracts=new Map();
const uploadForm=$('upload'),leadForm=$('lead');
function message(s){$('message').textContent=s;}
function show(id,yes){$(id).hidden=!yes;}
function controls(){
 for(const f of [uploadForm,leadForm])for(const e of f.elements)e.disabled=busy||!consent;
 for(const e of $('auth').elements)e.disabled=busy;
 for(const id of ['logout','accept','withdraw','refresh','stageExtract'])$(id).disabled=busy;
 for(const e of $('receipts').querySelectorAll('button'))e.disabled=busy;
}
function setBusy(value){busy=value;controls();}
async function exclusive(fn){if(busy)return;setBusy(true);try{await fn();}finally{setBusy(false);}}
function info(s){$('gate').textContent=s;}
function text(tag,s){let e=document.createElement(tag);e.textContent=s;return e;}
async function call(path,body,auth=false){
 const headers={'Content-Type':'application/json',apikey:PUBLIC_KEY};
 if(auth){if(!token)throw Error('Sign in required');headers.Authorization='Bearer '+token;}
 const r=await fetch(URL_BASE+path,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(45000)});
 if(!r.ok)throw Error('Request refused or unavailable. No success receipt was returned.');
 if(r.status===204)return null;return r.json();
}
const rpc=(name,args={},auth=true)=>call('/rest/v1/rpc/kg_intake_'+name+'_v1',args,auth);
async function gate(){
 let s=await rpc('status',{},false); if(!['closed','synthetic','real'].includes(s))throw Error('Unknown gate');
 mode=s;return s;
}
async function boot(){
 setBusy(true);
 try{await gate();}catch{mode='closed';}
 show('closed',mode==='closed');show('account',mode!=='closed');
 info(mode==='closed'?'CLOSED · Real evidence submissions disabled':mode==='synthetic'?'SYNTHETIC TEST ONLY · Do not enter real evidence':'Invitation-only intake');
 setBusy(false);
}
function clear(){token=null;consent=false;rows=[];extracts.clear();pending.clear();$('matrixResults').replaceChildren();$('matrixText').value='';$('password').value='';$('email').value='';$('matrixSource').replaceChildren();$('receipts').replaceChildren();$('history').replaceChildren();$('eid').replaceChildren();$('progress').replaceChildren();$('note').value='';$('loc').value='';$('files').value='';$('agree').checked=false;show('desk',false);show('account',mode!=='closed');controls();}
$('auth').addEventListener('submit',async e=>{
 e.preventDefault();if(busy)return;setBusy(true);
 try{
  if(await gate()==='closed')throw Error('Registration closed');
  const email=$('email').value,password=$('password').value;
  // Register only after the operator explicitly enables real intake. Synthetic accounts are provisioned separately.
  if(e.submitter.value==='signup'){if(mode!=='real')throw Error('Registration is closed during synthetic testing.');
   await call('/auth/v1/signup',{email,password});message('If registration is available, check your email for confirmation.');return;}
  const data=await call('/auth/v1/token?grant_type=password',{email,password});
  token=data.access_token;if(!token)throw Error('No verified session');
  await load();show('account',false);show('desk',true);message('Signed in.');
 }catch{clear();message('Account or intake access unavailable. Verify your email and membership.');}
 finally{$('password').value='';setBusy(false);}
});
$('logout').onclick=()=>exclusive(async()=>{try{await call('/auth/v1/logout',{},true);}catch{}finally{clear();message('Local session cleared.');}});
async function load(){
 rows=await rpc('list');let h=await rpc('history');consent=!!h.consent&&!h.consent.withdrawn_at;
 $('consentState').textContent=consent?'Consent active':'Consent required';$('agree').checked=consent;controls();
 $('receipts').replaceChildren();$('eid').replaceChildren();$('matrixSource').replaceChildren();show('matrix',mode==='real'&&consent);
 for(const r of rows){const div=text('div','');div.className='record';div.append(text('strong',r.name),text('p',r.bytes+' bytes · '+r.mime+' · '+r.received_at));let p=text('p',r.sha256);p.className='hash';div.append(p);
 const download=text('button','Download verified original');download.type='button';download.className='secondary';download.onclick=()=>exclusive(async()=>{try{let v=await rpc('original',{eid:r.id});let b=Uint8Array.from(atob(v.payload.replace(/\s/g,'')),c=>c.charCodeAt(0));if(await hash(b)!==r.sha256||b.length!==r.bytes)throw Error('Integrity mismatch');let url=URL.createObjectURL(new Blob([b],{type:'application/octet-stream'}));let a=document.createElement('a');a.href=url;a.download=r.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);message('Original bytes verified.');}catch{message('Download could not be verified.');}});
 div.append(download);$('receipts').append(div);let opt=text('option',r.name+' · '+r.sha256.slice(0,12));opt.value=r.id;$('eid').append(opt);$('matrixSource').append(opt.cloneNode(true));}
 $('history').replaceChildren();for(const l of h.leads){$('history').append(text('p',l.category+' · '+l.locator+' · '+l.note+' · UNVERIFIED · '+l.evidence_id));}
 for(const a of h.audit)$('history').append(text('p',a.at+' · '+a.event+(a.item?' · '+a.item:'')));
}
async function consentChange(accept){if(!accept){consent=false;controls();}try{if(accept&&!$('agree').checked)throw Error('Consent required');await rpc('consent',{accept});await load();message(accept?'Consent recorded.':'Consent withdrawn.');}catch{message('Consent change not confirmed.');}}
$('accept').onclick=()=>exclusive(()=>consentChange(true));$('withdraw').onclick=()=>exclusive(()=>consentChange(false));$('refresh').onclick=()=>exclusive(()=>load().catch(()=>{clear();message('Could not retrieve records. Sign in again.');}));
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const mediaTypes={'pdf':'application/pdf','png':'image/png','jpg':'image/jpeg','jpeg':'image/jpeg','wav':'audio/wav','mp3':'audio/mpeg'};
function b64(b){let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s);}
const pending=new Map();
const syntheticDigests=new Set([
 '0b6e599c6a432eb5a09845cba0e5a43d773003fa73e061ae6d394208668b9eb0',
 'f78f85d57f3f0d7080f2b9b7decdfbac8fa56f88e2857fe04c8daea119424752',
 'c726d333dd159a31423f3480dbb1c5c4a9dfcd30efe1f7e12ade390dc92e8908'
]);
uploadForm.addEventListener('submit',async e=>{
 e.preventDefault();if(busy||!consent)return;
 const files=Array.from($('files').files);if(!files.length||files.length>20){message('Choose between 1 and 20 files.');return;}
 setBusy(true);$('progress').replaceChildren();
 try{if(await gate()==='closed'){clear();show('closed',true);info('CLOSED · Real evidence submissions disabled');throw Error('Closed');}
 for(const f of files){const item=text('li',f.name+' · Checking…');$('progress').append(item);
 try{if(f.size<1||f.size>8388608)throw Error('Size');const media=mediaTypes[f.name.split('.').pop().toLowerCase()];if(!media)throw Error('Format');
 if(mode==='synthetic'&&!/^synthetic\.(pdf|png|jpg|wav|mp3)$/.test(f.name))throw Error('Synthetic');
 const data=new Uint8Array(await f.arrayBuffer());const client_hash=await hash(data);if(mode==='synthetic'&&!syntheticDigests.has(client_hash))throw Error('Synthetic digest required');const k=f.name+'|'+client_hash;const req=pending.get(k)||crypto.randomUUID();pending.set(k,req);
 const r=await rpc('receive',{req,filename:f.name,media,payload:b64(data),client_hash});
 if(r.sha256!==client_hash||r.bytes!==f.size||r.request_id!==req)throw Error('Unverified receipt');
 pending.delete(k);item.textContent=f.name+' · Received · '+r.sha256;
 }catch{item.textContent=f.name+' · Not confirmed. Retry this file in the same session.';}}
 await load();}catch{message('Batch stopped. Check receipts before retrying.');}
 finally{setBusy(false);$('files').value='';}
});
leadForm.addEventListener('submit',async e=>{e.preventDefault();if(!consent||busy)return;await exclusive(async()=>{try{await rpc('lead',{eid:$('eid').value,kind:$('kind').value,location:$('loc').value,description:$('note').value});await load();$('note').value='';message('Unverified review lead saved.');}catch{message('Review lead not confirmed.');}});});
$('stageExtract').onclick=()=>{
 if(mode!=='real'||!consent||!token)return;
 const row=rows.find(r=>r.id===$('matrixSource').value),value=$('matrixText').value.trim();
 if(!row||!value){message('Choose a receipt and enter an extract.');return;}
 extracts.set(row.id,{id:row.id,name:row.name,hash:row.sha256,pages:[value]});
 $('matrixText').value='';$('matrixResults').replaceChildren();
 try{const result=analyze([...extracts.values()]);
 if(!result.findings.length)$('matrixResults').append(text('p','No supported match yet. Absence of a match does not establish accuracy.'));
 for(const f of result.findings){const d=text('div','');d.className='record';d.append(text('strong',f.title),text('p',f.why),text('p',f.next));
 for(const r of f.rows){const source=rows.find(x=>x.id===r.sourceKey);if(!source)continue;const b=text('button','Prepare lead · '+source.name);b.type='button';b.onclick=()=>{$('eid').value=source.id;$('kind').value=f.kind;$('loc').value=String(r.loc||'Entire file').slice(0,300);$('note').value=(f.title+'. '+f.why+' '+f.next).slice(0,2000);$('note').focus();};d.append(b);}
 $('matrixResults').append(d);}
 }catch{message('Comparison could not complete. Split the extracts.');}
};
boot();controls();
