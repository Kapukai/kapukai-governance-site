import {mount} from './inbox.js'
import {eligible,routes,buildTicket,restoreTicket} from './routing.js'
const $=id=>document.getElementById(id)
const options=(el,choices,empty,value)=>{
 el.replaceChildren(new Option(empty,''),...choices.map(([k,t])=>new Option(t,k)))
 el.value=choices.some(([k])=>k===value)?value:''
 el.disabled=!choices.length
}
async function json(file){
 const res=await fetch('/pilot/civic/'+file+'.json',{signal:AbortSignal.timeout(10000)})
 if(!res.ok)throw Error('Source unavailable')
 return res.json()
}
async function start(){
 const [states,catalog,offices]=await Promise.all([json('states'),json('catalog'),json('senate').catch(()=>({retrievedOn:'',members:[]}))])
 const q=new URLSearchParams(location.search)
 const findLaw=id=>catalog.find(x=>x.id===id)
 const findState=code=>states.find(x=>x.code===code)
 const resolve=({proposalId,state,office})=>buildTicket(findLaw(proposalId),findState(state),office,offices)
 const restore=({proposalId,state,office})=>restoreTicket(findLaw(proposalId),findState(state),office,offices)
 const inbox=mount($('tickets'),{resolve:restore,approvedRoutes:states.flatMap(s=>s.offices.map(o=>new URL(o[1]).href))})
 const where=$('where'),law=$('law'),office=$('office')
 options(where,states.map(s=>[s.code,s.name]),'Choose a state or D.C.',q.get('state'))
 function reloadLaws(chosen){
   options(law,catalog.filter(p=>eligible(p,where.value)).map(p=>[p.id,(p.id.startsWith('michigan-')?'MI':p.scope==='state'?'State':'Federal')+' · '+p.title]),'Choose a proposal',chosen)
   update()
   if(chosen&&!law.value)$('feedback').textContent='That proposal does not match the jurisdiction. Select a compatible proposal.'
 }
 function update(){
  const p=findLaw(law.value),s=findState(where.value)
  $('full').href=p?.url||'https://kapukai.org/bills/assets/civic/documents/'
  $('full').textContent=p?'Read the full proposal':'Browse all eight texts'
  $('proposal').textContent=p?.title||'Eight proposals for public review'
  $('level').textContent=p?(p.scope==='federal'?'Federal':p.id.startsWith('michigan-')?'Michigan':'State')+' · Model legislation':'Discussion drafts'
  $('summary').textContent=p?.summary||'Choose a model law to read its purpose and see which legislature can consider it. These are proposals, with no official bill status implied.'
  $('edition').textContent=p?.version||''
  const choices=routes(p,s,offices)
  options(office,choices.map(t=>[t.id,t.label]),'Choose an office')
  $('routeInfo').textContent=choices.some(r=>r.snapshot)?'Senate names come from the Oct 2, 2026 snapshot. Verify the current office before using a form.':''
  $('prepare').disabled=true;$('feedback').textContent=''
 }
 where.onchange=()=>reloadLaws(law.value)
 law.onchange=update
 office.onchange=()=>{$('prepare').disabled=!office.value;$('feedback').textContent=''}
 $('prepare').onclick=()=>{
   const t=resolve({proposalId:law.value,state:where.value,office:office.value})
   if(!t){update();$('feedback').textContent='Office data changed. Recheck the official directory and choose again.';return}
   inbox.compose(t);$('tickets').scrollIntoView({block:'start'})
 }
 reloadLaws(q.get('law'))
}
start().catch(()=>{$('feedback').textContent='The request builder is unavailable. Open the full texts and official directories below.'})
