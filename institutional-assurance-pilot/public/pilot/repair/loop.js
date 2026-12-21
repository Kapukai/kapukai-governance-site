/* Fixed, invented records only. No authority to pay, publish or change an external record. */
(function (root) {
  'use strict';
  const original = Object.freeze({case:'DEMO-42', reference:'Notice N1', authorized:850, ledger:580, portal:580, status:'on hold'});
  const modes = ['Human', 'AI', 'Hybrid'];
  const initial = () => ({
    original, mode:'Hybrid', permission:true, receipt:null, ledger:580, portal:580,
    ledgerRead:false, portalRead:false, routed:false, revision:0, drift:0,
    audit:[{seq:1, event:'Detected', actor:'Reconciliation rule', source:'Notice N1 · Ledger L1 · Portal P1',
      detail:'$850 approved. Two records show $580 on hold. The portal copied the ledger. Both share one source.', status:'Open'}]
  });
  function assess(s) {
    const money = s.receipt===850;
    const ledger = s.ledger===850 && s.ledgerRead===true;
    const portal = ledger && s.portal===850 && s.portalRead===true;
    const permitted = s.permission===true;
    const closed = money && ledger && portal && permitted;
    let task = 'receipt', owner = 'Payment reviewer';
    if (!permitted) { task='held';owner='Authorizing supervisor'; }
    else if (!money) { task='receipt'; }
    else if (!s.routed) {task='route';owner='Case coordinator';}
    else if (s.ledger!==850) {task='ledger';owner='Ledger custodian';}
    else if (!ledger) {task='readL';owner='Independent reviewer';}
    else if (s.portal!==850) {task='portal';owner='Portal custodian';}
    else if (!portal) {task='readP';owner='Independent reviewer';}
    else {task='drift';owner='Monitoring rule';}
    return {money,ledger,portal,closed,task,owner,count:Number(money)+Number(ledger)+Number(portal),
      status:!permitted?'On hold':closed?'Verified':s.drift?'Reopened':'Open'};
  }
  function apply(s,event,value){
    const a=assess(s);
    const next={...s};
    let actor=a.owner,source,detail;
    switch(event){
      case 'auto':
        if(!a.closed || s.permission!==true) return s;
        // Replay one stale import. Keep the original finding and the reopened step.
        const drifted=apply(s,'drift');
        if(assess(drifted).task!=='portal' || drifted.permission!==true || !drifted.ledgerRead || drifted.ledger!==850 || drifted.portal!==580) return drifted;
        const refreshed=apply(drifted,'portal');
        const log=refreshed.audit.slice();
        log[log.length-1]={...log.at(-1),actor:'Authorized portal refresh · simulation',detail:'Stale $580 copy detected and refreshed from the checked ledger. A reviewer must confirm what is now visible.'};
        return {...refreshed,audit:log};
      case 'mode':
        if(!modes.includes(value) || s.mode===value) return s;
        next.mode=value; actor='Exercise';source='Review setting';detail=value+' recommendation selected. Proof requirements stay the same.';break;
      case 'claim':
        if(a.closed) return s;
        actor=s.mode+' recommendation';source='Unverified claim';
        detail='Early closure blocked. A recommendation supplies no missing evidence or permission.';break;
      case 'revoke':
        if(!s.permission || a.closed) return s;
        next.permission=false;actor='Supervisor';source='Authority A1';detail='Correction permission revoked. Stop changes. Preserve original evidence and flag for review.';break;
      case 'renew':
        if(s.permission) return s;
        next.permission=true;actor='Supervisor';source='Authority A2';detail='New limited permission for this exercise. Continue from the last confirmed step.';break;
      case 'absent':
        if(!a.money || !s.permission) return s;
        next.receipt=null;actor='Recipient';source='Receipt R1';detail='Proof withdrawn for this test. Payment status is unknown. Keep the record history. Never issue another payment.';break;
      default:
        if(event!==a.task || !s.permission) return s;
        switch(event){
          case 'receipt':
            next.receipt=850;source='Recipient receipt R1';detail='The recipient confirms $850 arrived. This answers only the payment question.';break;
          case 'route':
            next.routed=true;source='Correction C1';detail='Assigned to the ledger custodian. The portal must be checked separately. No payment action.';break;
          case 'ledger':
            next.ledger=original.authorized;next.ledgerRead=false;source='Ledger L2';detail='Custodian recorded $850 paid in a new version. Keep L1. An independent check is still due.';break;
          case 'readL':
            next.ledgerRead=true;source='Reviewer read of L2';detail='Reviewer checks $850 paid against N1 and R1. The portal still shows the old hold.';break;
          case 'portal':
            next.portal=s.ledger;next.portalRead=false;next.revision=s.revision+1;source='Portal P'+(next.revision+1);detail='Portal custodian refreshed the displayed record from verified L2. Await a fresh read.';break;
          case 'readP':
            next.portalRead=true;source='Reviewer read of P'+(s.revision+1);detail='A separate portal read shows $850 paid. Receipt, ledger and portal agree in this exercise.';break;
          case 'drift':
            next.drift=s.drift+1;next.portal=original.portal;next.portalRead=false;next.revision=s.revision+1;
            source='Portal P'+(next.revision+1)+' · old copy of L1';detail='A stale import restored $580 on hold. Reopen the portal correction only. Keep the receipt and verified ledger.';break;
          default:return s;
        }
    }
    const status=assess(next).status;
    next.audit=s.audit.concat([{seq:s.audit.length+1,event,actor,source,detail,status}]);
    return next;
  }
  root.RepairDemo={initial,assess,apply};
})(globalThis);
