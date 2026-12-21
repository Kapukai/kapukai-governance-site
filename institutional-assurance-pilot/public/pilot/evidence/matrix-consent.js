export const VERSION = 'KCLP-0.1';
export const POLICY = Object.freeze({"matrix-terms.txt":{"version":"0.1","sha256":"0c42d16f39bfadd41323d46bc747e9888b258e737e51af29cc53d316a344c33d"},"matrix-privacy.txt":{"version":"0.1","sha256":"fb0900e5653877665b283aed88392eb004a4c603cc37c59364529cca6ed47657"},"matrix-contribution.txt":{"version":"0.1","sha256":"48a61d0cad310655db5d27e5e51c874889d5bc68fe08c7d3b51b20d617a80320"}});
for (const item of Object.values(POLICY)) Object.freeze(item);
// Anonymous pilot protocol. No storage, network, account, or evidence fields.
// These gates are fixed in this release and cannot be enabled by consent.
export const RELEASE = Object.freeze({realData:false,cloudAI:false,persistentEvidence:false,billing:false,researchIngestion:false,legalApproved:false,founderApproved:false});
const localScopes = new Set(['fictional-intake','fictional-review','local-ai']);
export function createConsent({id=()=>crypto.randomUUID(), now=()=>new Date().toISOString()}={}) {
  const session=id();
  let events=[], accepted=false, preference=false;
  const event=(scope,decision)=>{
    events.push(Object.freeze({sequence:events.length+1,version:VERSION,session,at:now(),scope,decision}));
  };
  return Object.freeze({
    accept(){if(!accepted){accepted=true;event('pilot','accepted');}},
    grant(){if(!accepted)return false;if(!preference){preference=true;event('learning-preference','granted');}return true;},
    revoke(){if(preference){preference=false;event('learning-preference','withdrawn');}},
    status(){return Object.freeze({accepted,preference,version:VERSION});},
    allows(scope,version=VERSION){return accepted && version===VERSION && localScopes.has(scope);},
    receipt(){return {protocol:VERSION,policies:POLICY,session,events:events.slice(),status:{accepted,preference},release:RELEASE,proof:'Local unsigned receipt; no identity verification or server record.'};},
  });
}
export async function receiptEnvelope(receipt) {
  const bytes=new TextEncoder().encode(JSON.stringify(receipt));
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  return {receipt,sha256};
}
