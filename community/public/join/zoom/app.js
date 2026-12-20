'use strict';
const byId = id => document.getElementById(id);
const form=byId('signup-form'), inputs=byId('inputs'), statusBox=byId('status'), send=byId('send');
const endpoint='https://tbxfsjipkrdwyctepesf.supabase.co/functions/v1/kapukai-zoom-signup';
const selected=name=>Array.from(form.querySelectorAll('[name="'+name+'"]:checked'),el=>el.value);
let mounted=Date.now(), last='', requestId='', busy=false, cooldown=0;
function visibility(){
 for(const [label,section] of [['classes','timing'],['tester','tools'],['brief','frequency']]){
  byId(section).hidden=!byId(label).checked;
 }
}
function feedback(message,error=false){
 statusBox.className=error?'error':'';
 statusBox.textContent=message;
}
form.addEventListener('change',visibility);
form.addEventListener('submit',async event=>{
 event.preventDefault();
 if(busy || Date.now()<cooldown || !form.reportValidity())return;
 const topics=selected('topic'),slots=byId('classes').checked?selected('slot'):[];
 if(!topics.length){feedback('Select at least one interest.',true);byId('classes').focus();return;}
 if(byId('classes').checked&&!slots.length){feedback('Choose at least one Zoom session preference.',true);byId('timing').querySelector('input').focus();return;}
 if(Date.now()-mounted<1200){feedback('Please take a moment to check your choices and then submit again.',true);return;}
 const values={email:byId('email').value.trim().toLowerCase(),topics,zoom_slots:slots,
   tool_interests:byId('tester').checked?selected('tool'):[],
   newsletter_cadence:byId('brief').checked?byId('cadence').value:'monthly'};
 const current=JSON.stringify(values);
 if(current!==last){requestId=crypto.randomUUID();last=current;}
 const body={...values,request_id:requestId,action:'request',source_path:'/join/zoom',
   consent_version:'kapukai-scoped-v2-2026-10-08',started_at:mounted,
   privacy_acknowledged:byId('adult').checked,adult:byId('adult').checked,website:form.elements.website.value};
 busy=true;inputs.disabled=true;feedback('Sending your request…');
 try{
  const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
   credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)});
  const response=await res.json();
  if(res.status!==202||response.ok!==true||response.code!=='REQUEST_RECEIVED')throw Error('unconfirmed');
  feedback('Request received. If eligible, look for “Confirm your Kapukai choices” in your inbox or spam folder. Open the link and select Confirm within 48 hours. Keep the link to withdraw. If it hasn’t arrived in five minutes, recheck your address and request a new link.');
  send.textContent='Check your email';cooldown=Date.now()+300000;
  setTimeout(()=>{inputs.disabled=false;last='';send.textContent='Request another confirmation link';mounted=Date.now()-2000;},300000);
 }catch{
  feedback('We couldn’t verify receipt. Check your email first. If nothing arrived, retry here with the same choices. For help, contact architect@kapukai.org without sharing case details.',true);
  inputs.disabled=false;
 }finally{busy=false;}
});
visibility(); inputs.disabled=false;
