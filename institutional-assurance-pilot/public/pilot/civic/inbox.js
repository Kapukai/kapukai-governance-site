// Operator supplies the approved template and office directory. No form fields,
// network calls, server states or persistent storage belong to this practice inbox.
const clean = value => typeof value === 'string' ? value.trim() : '';
const compact = value => value.trim().replace(/\s+/g, ' ').toLowerCase();
const reference = t => ({proposalId:t.proposalId,state:t.stateCode||t.state,office:t.officeId||t.office});
const issueKey = t => JSON.stringify(Object.values(reference(t)).map(compact));
const day = date => new Date(date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
const clock = date => new Date(date).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
const hasDate = x => x !== null && x !== undefined && x !== '';
function instant(value, endOfDay=false) {
  if (!hasDate(value)) return null;
  if (typeof value==='number') return Number.isFinite(new Date(value).getTime()) ? value : NaN;
  const raw=clean(value);
  const dateOnly=/^\d{4}-\d\d-\d\d$/.test(raw);
  const timestamp=Date.parse(dateOnly ? raw+(endOfDay?'T23:59:59.999Z':'T12:00:00Z') : raw);
  if (dateOnly && Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0,10)!==raw) return NaN;
  return timestamp;
}
function officialRoute(raw, extra) {
  try {
    const u=new URL(raw);
    if(u.protocol!=='https:' || u.username || u.password || u.port) return '';
    const known=/\.gov$|\.state\.[a-z]{2}\.us$|^(?:www\.)?palegis\.us$/i.test(u.hostname);
    return known || extra.has(u.href) ? u.href : '';
  } catch {return '';}
}
function createTicket(input,extra) {
  const t={};
  for (const key of ['proposalId','proposalTitle','state','office','stateCode','officeId','subject','body','officialUrl','holdReason'])
    t[key]=['body','subject'].includes(key)&&typeof input[key]==='string' ? input[key] : clean(input[key]);
  t.officialUrl=officialRoute(t.officialUrl,extra);
  t.expires=instant(input.validUntil,true);
  t.due=instant(input.dueAt);
  t.stale=Boolean(input.stale);
  t.routeHold=Boolean(input.routeHold);
  return Object.freeze(t);
}
function hold(t,now) {
  if(t.stale || (t.expires!==null && (!Number.isFinite(t.expires)||now>t.expires)))
    return t.holdReason || 'The office information is out of date. Check it against the current official directory.';
  if(t.routeHold || !t.officialUrl || t.holdReason)
    return t.holdReason || 'An official contact route still needs to be checked.';
  if(!t.proposalId || !t.proposalTitle || !t.state || !t.office || !clean(t.subject) || !clean(t.body))
    return 'The proposal, office or approved text is incomplete.';
  return '';
}
// Portability is opt-in. An imported file may identify catalog entries and
// describe practice events. It can never supply text, links or a verified status.
const format='kapukai-practice-inbox/1';
const maxBytes=2*1024*1024;
const eventLabels=Object.freeze({
  form:'Official form use self-reported. Unverified.',
  reply:'Reply self-reported. Unverified.',
  undo:'Previous self-report withdrawn.'
});
const allowedIds=/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$/;
const reject=()=>{throw new Error('Invalid practice inbox file.')};
function exact(obj,fields){
  if(!obj || typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).length!==fields.length||!fields.every(key=>Object.hasOwn(obj,key)))reject();
}
function checkReference(ref,resolve) {
  if(typeof ref.state!=='string'||!/^[A-Z]{2}$/.test(ref.state)||![ref.office,ref.proposalId].every(x=>typeof x==='string'&&allowedIds.test(x)))reject();
  const trusted=resolve(Object.freeze({...ref}));
  if(!trusted || typeof trusted!=='object'||typeof trusted.then==='function')reject();
  const ids=reference(trusted);
  if(Object.keys(ref).some(k=>ids[k]!==ref[k]))reject();
  return trusted;
}
function validateTicket(row,resolve,now){
  exact(row,['proposalId','state','office','created','phase','held','events']);
  if(typeof row.held!=='boolean'||!Array.isArray(row.events)||row.events.length>4096||
     !Number.isSafeInteger(row.created)||row.created<0||row.created>now)reject();
  const data=checkReference({proposalId:row.proposalId,state:row.state,office:row.office},resolve);
  let phase='draft',last=row.created;
  for(const e of row.events){
    exact(e,['at','code']);
    if(!Number.isSafeInteger(e.at)||e.at<last||e.at>now)reject();
    if(e.code==='form'&&phase==='draft')phase='follow';
    else if(e.code==='reply'&&phase==='follow')phase='reply';
    else if(e.code==='undo'&&phase!=='draft')phase=phase==='reply'?'follow':'draft';
    else reject();
    last=e.at;
  }
  if(row.phase!==phase)reject();
  return data;
}
function encode(records,resolve,now){
  const tickets=records.map(r=>{
    const events=r.history.filter(e=>e.code).map(e=>({at:e.at,code:e.code}));
    const row={...reference(r.data),created:r.created,phase:r.phase,held:!!r.reason||!!hold(r.data,now),events};
    validateTicket(row,resolve,now);
    return row;
  });
  const text=JSON.stringify({format,tickets});
  if(!tickets.length||tickets.length>2500||new TextEncoder().encode(text).length>maxBytes)reject();
  return text;
}
function decode(text,resolve,now,approved=new Set(),existing=new Set()) {
  if(typeof text!=='string'||text.length>maxBytes||new TextEncoder().encode(text).length>maxBytes)reject();
  const file=JSON.parse(text);
  exact(file,['format','tickets']);
  if(file.format!==format||!Array.isArray(file.tickets)||!file.tickets.length||file.tickets.length>2500)reject();
  const seen=new Set(existing);
  return file.tickets.map(row=>{
    const data=createTicket(validateTicket(row,resolve,now),approved);
    const key=issueKey(data);
    if(seen.has(key))throw new Error('duplicate');
    seen.add(key);
    const reason=hold(data,now)||(row.held?'This ticket was on hold when saved. Check the current office route before preparing a fresh draft.':'');
    const history=[{at:row.created,message:'Creation time from an unsigned file.'},
      ...row.events.map(({code,at})=>({code,at,message:eventLabels[code]})),
      {at:now,message:'Draft restored from an unsigned file. History unverified.'}];
    if(reason)history.push({at:now,message:'Placed on hold for review.'});
    return {key,data,created:row.created,phase:row.phase,reason,history,restored:true};
  });
}
// The codec is separate for offline regression checks. Neither operation writes
// browser state or submits a request.
export const practiceFile=Object.freeze({encode,decode});
const labels={draft:'Draft',held:'On hold',follow:'Follow-up',reply:'Reply reported'};
const statusOf = rec => rec.reason ? 'held' : rec.phase;
const tag = (name,cls='',text='') => {
  const el=document.createElement(name);
  if(cls)el.className='km-'+cls;
  if(text)el.textContent=text;
  return el;
};
function button(label,action,cls='button'){
  const el=tag('button',cls,label);
  el.type='button';
  el.onclick=action;
  return el;
}
function statusTag(rec) {
  const status=statusOf(rec);
  const chip=tag('span','badge',labels[status]);chip.dataset.phase=status;return chip;
}

/**
 * mount(element, {onChange?, approvedRoutes?, now?, resolve?}) returns a tab-local inbox.
 * compose({proposalId, proposalTitle, state, office, subject, body, officialUrl,
 *   stale?, routeHold?, holdReason?, validUntil?, dueAt?}) => {id, duplicate, held}.
 * Pass officeId and stateCode for export. The synchronous resolve function
 * maps {proposalId,state,office} codes to a trusted ticket or null.
 * All input strings are display text except the allowlisted officialUrl.
 */
export function mount(host,options={}) {
  const records=new Map();
  const approved=new Set(options.approvedRoutes||[]);
  const now=options.now||Date.now;
  let serial=0,current='',filter='all',historyOpen=false,closed=false,timer=0,revision=0;
  host.classList.add('kp-mail');
  const shell=tag('section','shell');
  shell.setAttribute('aria-label','Legislative correspondence practice inbox');
  const toolbar=tag('div','toolbar'),title=tag('h2','title','Draft inbox');
  const count=tag('span','count');
  const clearButton=button('Clear all',()=>{if(window.confirm('Clear all drafts and their histories from this tab? Downloaded files and clipboard copies will remain.'))clear();},'clear');
  const portable=typeof options.resolve==='function';
  const saveButton=button('Save file',saveFile,'clear');
  const openButton=button('Open file',()=>picker.click(),'clear');
  const picker=tag('input','picker');
  picker.type='file';picker.accept='.json,application/json';picker.hidden=true;
  picker.setAttribute('aria-label','Open practice inbox JSON');
  picker.onchange=loadFile;
  const about=tag('p','about','Open only practice inbox files. Keep sensitive information out. Saved files include proposal and office codes, status and dates. Anyone with a copy can read or change it. History is unsigned and unverified. Downloads and clipboard copies remain after clearing this tab.');
  const files=tag('div','files');
  toolbar.append(title,count,tag('span','session','This tab only'));
  if(portable)files.append(saveButton,openButton,picker);
  files.append(clearButton);toolbar.append(files);
  const flash=tag('div','notice');
  flash.setAttribute('role','status');flash.setAttribute('aria-live','polite');
  const deck=tag('div','deck');
  const listPane=tag('div','rail'),list=tag('div','list');
  list.setAttribute('role','group');list.setAttribute('aria-label','Draft tickets');
  const filters=tag('div','filters');
  filters.setAttribute('role','group');filters.setAttribute('aria-label','Filter tickets');
  listPane.append(filters,list);
  const reader=tag('article','reader'); reader.tabIndex=-1;
  reader.setAttribute('aria-label','Selected draft');
  deck.append(listPane,reader);
  const empty=tag('div','empty');empty.tabIndex=-1;
  const envelope=tag('span','envelope');envelope.setAttribute('aria-hidden','true');
  const note=tag('div');
  note.append(tag('h3','empty-title','No drafts yet'),tag('p','muted','Prepare a request above to review the message and track follow-up here.'));
  empty.append(envelope,note);
  shell.append(toolbar);
  if(portable)shell.append(about);
  shell.append(flash,empty,deck);host.replaceChildren(shell);

  function log(r,message,code) {r.history.push({at:now(),message,code});}
  function saveFile(){
    if(!portable||closed||!records.size)return;
    refresh();
    let url='';
    try{
      const text=encode([...records.values()],options.resolve,now());
      url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
      const link=tag('a');link.href=url;link.download='Kapukai-drafts.json';
      document.body.append(link);link.click();link.remove();
      inform('Download requested. The file is unsigned and stays on your device.');
    }catch{inform('Could not save these drafts. Check that all offices and proposals are in the current catalog.');}
    finally{if(url)setTimeout(()=>URL.revokeObjectURL(url),1000);}
  }
  async function loadFile(){
    const file=picker.files?.[0];
    picker.value='';
    if(!file||!portable||closed)return;
    const request=++revision;
    try{
      if(file.size>maxBytes||!file.size)reject();
      const text=await file.text();
      if(closed||request!==revision)return;
      const staged=decode(text,options.resolve,now(),approved,new Set(latest().map(r=>r.key)));
      if(records.size+staged.length>2500)reject();
      if(!window.confirm('Add '+staged.length+' unsigned practice ticket'+(staged.length===1?'':'s')+' to this tab? The current catalog supplies all wording and office links. Imported history is unverified.'))return;
      if(closed||request!==revision)return;
      for(const r of staged){
        r.id='K-'+String(++serial).padStart(3,'0');records.set(r.id,r);
      }
      filter='all';choose(staged.at(-1).id);
      inform('Restored '+staged.length+' ticket'+(staged.length===1?'':'s')+' from an unsigned file. History is unverified.');
    }catch(error){
      if(closed||request!==revision)return;
      inform(error.message==='duplicate'?'This file repeats a ticket here or in the file. Nothing was imported.':'Could not open this file. Choose a valid Kapukai draft file up to 2 MiB with recognized offices and proposals. Nothing was imported.');
    }
  }
  function inform(text=''){flash.textContent=text;}
  function latest(){return [...records.values()].reverse();}
  function visible(){return latest().filter(r=>filter==='all'||statusOf(r)===filter);}
  function notify(){options.onChange?.({count:records.size,selectedId:current||null});}
  function schedule(){
    clearTimeout(timer);timer=0;
    const updates=latest().filter(r=>!r.reason&&r.data.expires!==null).map(r=>r.data.expires);
    if(updates.length)timer=setTimeout(refresh,Math.min(2147483647,Math.max(10,Math.min(...updates)-now()+1)));
  }
  function refresh(){
    if(closed)return;
    let changed=false;
    for(const r of records.values())if(!r.reason){
      const reason=hold(r.data,now());
      if(reason){r.reason=reason;log(r,'Review window expired. Copying paused.');changed=true;}
    }
    if(changed){filter='all';render();inform('One or more drafts need a new office check.');}
    else schedule();
  }
  function choose(id,focus=true){
    if(!records.has(id)||closed)return false;
    if(filter!=='all'&&filter!==statusOf(records.get(id)))filter='all';
    current=id;historyOpen=false;inform();render();
    if(focus)reader.focus({preventScroll:false});
    return true;
  }
  function compose(input={}){
    if(closed)throw Error('This draft inbox has been closed.');
    const data=createTicket(input,approved);
    const key=issueKey(data),existing=latest().find(r=>r.key===key);
    const reason=hold(data,now());
    filter='all';
    if(existing) {
      const orig=existing.data;
      const changed=['subject','body','proposalTitle','officialUrl','expires'].some(k=>data[k]!==orig[k]);
      if(!existing.reason&&(reason||changed||hold(orig,now()))){
        existing.reason=reason||hold(orig,now())||'The wording or route changed. Discard this draft and prepare a fresh copy.';
        log(existing,'Change detected. Review required.');
      }
      const msg='Duplicate prevented. Opened the existing ticket.';
      if(existing.history.at(-1)?.message!==msg)log(existing,msg);
      choose(existing.id);inform(msg);
      return {id:existing.id,duplicate:true,held:!!existing.reason};
    }
    const id='K-'+String(++serial).padStart(3,'0');
    const r={id,key,data,phase:'draft',reason,history:[],created:now()};
    log(r,'Draft prepared in this tab.');
    if(reason)log(r,'Placed on hold for review.');
    records.set(id,r);
    choose(id);inform(reason?'Draft on hold. Check the office and source.':'Draft ready to review. Nothing has been sent.');
    return {id,duplicate:false,held:!!reason};
  }
  function discard(r){
    if(!records.has(r.id)||!window.confirm('Discard this draft and its history from this tab?'))return;
    records.delete(r.id);current='';filter='all';historyOpen=false;render();inform('Draft discarded.');
    (current?reader:empty).focus();
  }
  function clear(){
    if(closed)return;
    records.clear();current='';filter='all';historyOpen=false;render();inform('Inbox cleared.');empty.focus({preventScroll:true});
  }
  function resetPage(){
    if(closed)return;
    records.clear();current='';filter='all';historyOpen=false;render();inform();
  }
  function destroy(){
    if(closed)return;
    closed=true;
    clearTimeout(timer);records.clear();
    window.removeEventListener('pagehide',resetPage);
    window.removeEventListener('focus',refresh);
    host.replaceChildren();host.classList.remove('kp-mail');
  }
  function inspect(r){
    if(closed||current!==r.id||records.get(r.id)!==r)return false;
    refresh();return !r.reason;
  }
  async function copy(r,field,control) {
    if(!inspect(r)||r.phase!=='draft'||control.disabled)return;
    control.disabled=true;
    try {
      await navigator.clipboard.writeText(r.data[field]);
      if(closed||records.get(r.id)!==r)return;
      const message=field==='subject'?'Subject copied.':'Message text copied.';
      log(r,message);
      if(current===r.id){renderHistory(r);inform(message+' Clipboard copies can remain after you clear the inbox.');}
    } catch {
      if(!closed&&records.has(r.id)&&current===r.id)inform('Clipboard unavailable. Select the text and use your device’s Copy command.');
    } finally {control.disabled=false;}
  }
  function updatePhase(r,next) {
    if(!inspect(r))return;
    const valid=(r.phase==='draft'&&next==='follow')||(r.phase==='follow'&&['draft','reply'].includes(next))||(r.phase==='reply'&&next==='follow');
    if(!valid)return;
    const undo=r.phase==='reply'||next==='draft';
    const code=undo?'undo':next==='reply'?'reply':'form';
    const msg=eventLabels[code];
    r.phase=next;log(r,msg,code);filter='all';render();inform(msg);reader.focus({preventScroll:true});
  }
  function renderList() {
    filters.replaceChildren();list.replaceChildren();
    for(const key of ['all','draft','held','follow','reply']){
      const n=key==='all'?records.size:latest().filter(r=>statusOf(r)===key).length;
      if(!n&&key!=='all')continue;
      const b=button((key==='all'?'All':labels[key])+' '+n,()=>{
        filter=key;current=visible()[0]?.id||'';historyOpen=false;inform();render();
        filters.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
      },'filter');
      b.setAttribute('aria-pressed',String(filter===key));filters.append(b);
    }
    for(const r of visible()) {
      const {state,office,proposalTitle}=r.data;
      const row=button('',()=>choose(r.id),'item');
      row.setAttribute('aria-current',String(r.id===current));
      const top=tag('span','line');
      top.append(tag('span','id',state+' · '+r.id),statusTag(r));
      row.append(top,tag('strong','office',office||'Office missing'),tag('span','snippet',proposalTitle||'Proposal missing'));
      list.append(row);
    }
    const row=list.querySelector('[aria-current="true"]');
    if(row){
      const target=row.getBoundingClientRect(), bounds=list.getBoundingClientRect();
      if(target.top<bounds.top)list.scrollTop+=target.top-bounds.top;
      else if(target.bottom>bounds.bottom)list.scrollTop+=target.bottom-bounds.bottom;
    }
  }
  function renderHistory(r) {
    const existing=reader.querySelector('.km-history');
    const details=tag('details','history');details.open=historyOpen;
    details.ontoggle=()=>{if(details.isConnected)historyOpen=details.open;};
    details.append(tag('summary','summary','Ticket history ('+r.history.length+')'));
    const timeline=tag('ol','timeline');
    for (const item of r.history.slice().reverse()){
      const when=tag('time','time',day(item.at)+' · '+clock(item.at));
      when.dateTime=new Date(item.at).toISOString();
      const li=tag('li','event');li.append(when,tag('span','event-text',item.message));timeline.append(li);
    }
    details.append(timeline);
    if(existing)existing.replaceWith(details);else reader.append(details);
  }
  function renderMessage(r){
    reader.replaceChildren();
    const d=r.data;
    const strip=tag('div','strip');
    strip.append(statusTag(r),tag('span','id',r.id+' · '+day(r.created)),button('Discard',()=>discard(r),'discard'));
    const heading=tag('h3','subject',d.subject||d.proposalTitle||'Incomplete request');
    const address=tag('div','address');
    address.append(tag('strong','to','Office'),tag('span','address-text',[d.office,d.state].filter(Boolean).join(' · ')));
    if(d.officialUrl&&!r.reason) {
      const a=tag('a','route','Office directory');a.setAttribute('aria-label','Office directory (opens in a new tab)');a.href=d.officialUrl;a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';
      address.append(a);
    }
    reader.append(strip,heading,address);
    if(r.restored)reader.append(tag('p','imported','Restored from an unsigned file. Reported history is unverified. The preview uses the current catalog.'));
    if(r.reason){
      const warning=tag('div','warning');
      warning.append(tag('strong','warning-label','Review needed'),tag('p','explain',r.reason),tag('p','explain','Copy controls are paused. Check the source before preparing a new draft.'));
      reader.append(warning);
    }
    const letter=tag('div','letter',d.body||'No approved text available.');
    reader.append(letter);
    const actions=tag('div','actions');
    for(const [field,label] of [['body','Copy message'],['subject','Copy subject']]){
      const control=button(label,()=>copy(r,field,control),field==='body'?'primary':'button');
      control.disabled=!!r.reason||r.phase!=='draft';actions.append(control);
    }
    reader.append(actions);
    const follow=tag('section','follow');
    follow.append(tag('h4','minor','Follow-up'));
    const checkpoint=tag('div','actions');
    if(r.phase==='draft'){
      follow.append(tag('p','explain','If you used an official form separately, you can record that step here. Kapukai cannot verify delivery or replies.'));
      const b=button('Record form use',()=>updatePhase(r,'follow'));b.disabled=!!r.reason;checkpoint.append(b);
    }else{
      const explanation=r.phase==='follow'?'Form use reported · Unverified. Copying is paused to avoid a repeat request.':'Reply reported · Unverified. No reply content is stored.';
      follow.append(tag('p','explain',explanation));
      if(r.phase==='follow'&&Number.isFinite(d.due))follow.append(tag('p','explain','Review again on '+day(d.due)+'.'));
      if(r.phase==='follow'){
        const b=button('Record a reply',()=>updatePhase(r,'reply'));b.disabled=!!r.reason;checkpoint.append(b);
      }
      const undo=button(r.phase==='follow'?'Undo form report':'Undo reply report',()=>updatePhase(r,r.phase==='follow'?'draft':'follow'),'undo');
      undo.disabled=!!r.reason;checkpoint.append(undo);
    }
    follow.append(checkpoint);reader.append(follow);renderHistory(r);
  }
  function render(){
    revision++;
    empty.hidden=!!records.size;deck.hidden=!records.size;saveButton.disabled=!records.size;
    count.textContent=String(records.size);clearButton.disabled=!records.size;
    const active=visible();
    if(!active.some(r=>r.id===current))current=active[0]?.id||'';
    renderList();
    if(current)renderMessage(records.get(current));else reader.replaceChildren();
    schedule();notify();
  }
  window.addEventListener('pagehide',resetPage);
  window.addEventListener('focus',refresh);
  render();
  return Object.freeze({compose,clear,select:choose,count:()=>records.size,destroy});
}
