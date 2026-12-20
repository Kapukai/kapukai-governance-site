import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, confirmationMessage, CONSENT_VERSION, validateRequest, TOPICS } from '../supabase/functions/kapukai-zoom-signup/handler.mjs';
import {renderConfirmation} from '../supabase/functions/kapukai-zoom-signup/mail.mjs';
const now=Date.now();
const input={action:'request',email:'pilot@example.invalid',request_id:crypto.randomUUID(),consent_version:CONSENT_VERSION,
 source_path:'/join/zoom',topics:['free_classes'],newsletter_cadence:'monthly',tool_interests:[],zoom_slots:['weekly'],started_at:now-5000,adult:true,privacy_acknowledged:true,website:''};
test('all five opt-ins are independent, with Zoom preferences scoped to free classes',()=>{
 for(let mask=1;mask<32;mask++)for(let hour=0;hour<8;hour++){
  const topics=Object.keys(TOPICS).filter((_,i)=>mask&(1<<i));
  const slots=['weekly','weekend','popup'].filter((_,i)=>hour&(1<<i));
  assert.equal(!!validateRequest({...input,topics,zoom_slots:slots},now).value,topics.includes('free_classes')===!!slots.length);
 }
});
test('reject malformed, bundled and extraneous inputs',()=>{
 for(const fields of [{zoom_slots:['bad']},{zoom_slots:['popup','popup']},{topics:['bad']},{email:'a@b.co,c@d.co'},{source_path:'/join'},
 {token:'X'},{consent_version:'other'},{action:'confirm'},{tool_interests:['timeline']},{adult:false},{privacy_acknowledged:false},{started_at:now},{case_notes:'private'}])
 assert.ok(validateRequest({...input,...fields},now).error);
});
test('confirmation uses the gold K template, selected cadence, private token and lab status',()=>{
 const item=confirmationMessage(['free_classes','remedy_brief'],'monthly','a'.repeat(43),['weekly','popup']);
 const html=renderConfirmation(item);
 for(const label of ['Kapukai Governance Lab','Christine Hillier','Wednesday','short-notice','48 hours','180 days','monthly','resume from the lab','Review my choices','#token='])assert.ok(html.includes(label),label);
 assert.ok(!html.includes('Saturday')&&!html.includes('zoom.us'));
 const other=renderConfirmation(confirmationMessage(['volunteer'],'monthly','b'.repeat(43),[]));
 assert.ok(!other.includes('Zoom')&&!other.includes('monthly'));
});
for(const outcome of ['accepted','failed','unknown','timeout','duplicate','suppressed','rate','paused','bot','origin','write_error','receipt_error']){
 test('handoff '+outcome,async()=>{
  const writes=[],sent=[];
  const handler=createHandler({enabled:outcome!=='paused',clock:()=>now,rateFingerprint:async()=> 'x',
   rpc:async(name,p)=>{
    if(name==='kapukai_claim_signup_attempt')return outcome!=='rate';
    if(name==='kapukai_zoom_request_v1'){
      if(outcome==='write_error')throw Error('offline');
      assert.deepEqual(p.p_slots,['weekly']);
      return {result:['duplicate','suppressed'].includes(outcome)?outcome:'created',intent_id:input.request_id};
    }
    assert.equal(name,'kapukai_scoped_mail_result');writes.push(p.p_state);
    if(outcome==='receipt_error')throw Error('offline');
   },
   sendConfirmation:async m=>{sent.push(m);if(outcome==='timeout')throw Error('timeout');return {state:outcome==='receipt_error'?'accepted':outcome};}
  });
  const request=new Request('https://example.invalid/',{method:'POST',headers:{origin:outcome==='origin'?'https://example.invalid':'https://kapukai.org','content-type':'application/json'},body:JSON.stringify({...input,website:outcome==='bot'?'bot':''})});
  const response=await handler(request);
  assert.equal(response.status,outcome==='origin'?403:['paused','write_error'].includes(outcome)?503:202);
  assert.ok(!(await response.text()).includes(input.email));
  const shouldSend=['accepted','failed','unknown','timeout','receipt_error'].includes(outcome);
  assert.equal(sent.length,Number(shouldSend));assert.deepEqual(writes,shouldSend?[outcome==='timeout'?'unknown':outcome==='receipt_error'?'accepted':outcome]:[]);
 });
}
