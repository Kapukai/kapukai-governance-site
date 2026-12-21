(function(){
  'use strict';
  const {initial,assess,apply}=globalThis.RepairDemo;
  const $=id=>document.getElementById(id);
  let s=initial();
  const checks={
    receipt:['Did the money arrive?','A $270 discrepancy tells us the records disagree. It cannot tell us what the person received. Check the recipient’s evidence.','Check the receipt'],
    route:['The full $850 arrived.','The receipt answers one question. The ledger and the portal still show a hold. Ask the owner to correct the records without paying twice.','Assign the correction'],
    ledger:['Who can change the source?','The ledger custodian can record the payment under the simulated authorization. The original $580 entry stays in the history.','Simulate ledger correction'],
    readL:['The custodian says it’s fixed.','A second reviewer must read the new ledger entry and compare it with the notice and the receipt.','Read the ledger again'],
    portal:['One copy still shows a hold.','The portal copied the earlier ledger. Its owner can refresh the display from the verified record. The person should not need to start over.','Refresh the portal copy'],
    readP:['Does the person see the fix?','The portal reports a successful update. A separate reviewer checks what the person would actually see.','Check the portal display'],
    drift:['All three checks agree.','The recipient confirmed $850 and both records now show it as paid. Test the safeguard by bringing back an old copy.','Replay an outdated copy'],
    held:['Permission was withdrawn.','Work is paused. The supervisor must issue new permission before the exercise can continue. The previous findings are preserved.','Simulate renewed permission']
  };
  function paint(){
    const a=assess(s);
    const [title,body,button]=checks[a.task];
    $('status').textContent=a.status+' · '+a.count+' of 3 checks';
    $('status').dataset.state=a.closed?'pass':'open';
    $('owner').textContent='Next • '+a.owner;
    $('question').textContent=a.task==='portal'&&s.drift?'The old hold came back.':title;
    $('why').textContent=a.task==='portal'&&s.drift?'The monitor found $580 on the portal again. The receipt and ledger still agree. Reopen only the portal correction.':body;
    $('next').textContent=button;
    $('auto').hidden=$('limit').hidden=!a.closed;
    const gates=[
      [a.money,s.receipt,'Recipient confirmed','No receipt yet'],
      [a.ledger,s.ledger,'Reviewer checked',s.ledger===850?'Check pending':'On hold'],
      [a.portal,s.portal,'Reviewer checked',s.portal===850?'Check pending':'On hold']
    ];
    gates.forEach(([ok,value,yes,no],i)=>{
      const box=$('point'+i);
      box.dataset.level=ok?'pass':value===580?'warn':'wait';
      box.querySelector('strong').textContent=value===null?'Unknown':'$'+value;
      box.querySelector('small').textContent=ok?'✓ '+yes:no;
    });
    $('receipt').disabled=!a.money||!s.permission;
    $('permission').disabled=!s.permission||a.closed;
    $('claim').disabled=a.closed;
    $('mode').value=s.mode;
    $('advice').textContent={
      Human:'A clerk sees a closed ticket and assumes the payment arrived.',
      AI:'A simulated model reads “approved” and predicts “paid.”',
      Hybrid:'A reviewer trusts the model’s summary without opening the source.'
    }[s.mode];
    $('last').textContent=s.audit.length>1?s.audit.at(-1).detail:'Only these fictional records can change. No money moves.';
    $('log').replaceChildren(...s.audit.slice().reverse().map(row=>{
      const li=document.createElement('li');
      const strong=document.createElement('strong');
      strong.textContent=row.seq+' · '+row.actor+' · '+row.status;
      const sub=document.createElement('div');sub.textContent=row.source+' — '+row.detail;li.append(strong,sub);return li;
    }));
    $('total').textContent=s.audit.length;
    $('announce').textContent=a.status+'. '+a.count+' of 3 checks. '+$('question').textContent+' '+$('last').textContent;
  }
  function step(name,value){s=apply(s,name,value);paint();}
  $('next').onclick=()=>{const t=assess(s).task;step(t==='held'?'renew':t);};
  $('auto').onclick=()=>{step('auto');$('next').focus();};
  $('claim').onclick=()=>step('claim');
  $('mode').onchange=e=>step('mode',e.target.value);
  $('permission').onclick=()=>step('revoke');
  $('receipt').onclick=()=>step('absent');
  $('reset').onclick=()=>{s=initial();paint();$('next').focus();};
  $('export').onclick=()=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify({
      scope:'DEMO-42 · fictional local exercise only · unsigned · no real transaction or action',version:1,exportedAt:new Date().toISOString(),state:s,assessment:assess(s)
    },null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='DEMO-42-fictional-review.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  };
  paint();$('active').hidden=false;$('loading').hidden=true;
})();
