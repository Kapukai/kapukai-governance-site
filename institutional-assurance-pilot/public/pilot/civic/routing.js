export const house='https://www.house.gov/representatives/find-your-representative'
export const senate='https://www.senate.gov/senators/senators-contact.htm'
export function eligible(p,code){
 if(!code)return true
 return p.scope==='federal'||(code!=='DC'&&(!p.id.startsWith('michigan-')||code==='MI'))
}
export function routes(p,s,offices,now=Date.now()){
 if(!s||!p||!['federal','state'].includes(p.scope)||!eligible(p,s.code))return []
 if(p.scope==='state'){
   return s.chambers.map((c,j)=>({id:'state-'+s.code+'-'+j,label:s.name+' · '+c+' · find my member',url:(s.offices[j]||s.offices[0])[1]}))
 }
 const d=new Date(offices?.retrievedOn||'')
 const expires=Date.UTC(d.getUTCFullYear(),3*(1+Math.floor(d.getUTCMonth()/3)),1)
 const fresh=Number.isFinite(expires)&&now>=d.getTime()&&now<expires
 const options=[{id:'house-'+s.code,label:s.code==='DC'?'U.S. House · D.C. delegate':'U.S. House · find my representative',url:house}]
 if(s.code!=='DC'){
  if(fresh){
   const seen=new Set()
   for(const m of (Array.isArray(offices.members)?offices.members:[]).filter(o=>o?.state===s.code&&o.chamber==='senate')){
    if(!/^[A-Z]\d{6}$/.test(m.bioguideId)||!m.name||!URL.canParse(m.website)||seen.has(m.bioguideId))continue
    seen.add(m.bioguideId)
    const site=new URL(m.website)
    if(site.protocol!=='https:'||!site.hostname.endsWith('.senate.gov')||site.port||site.username||site.password)continue
    options.push({id:'us-'+m.bioguideId,label:'U.S. Senate · '+m.name,url:site.href,snapshot:true,expires})
   }
  }
  if(options.length!==3)return [options[0],{id:'senate-'+s.code,label:'U.S. Senate · find my senator',url:senate}]
 }
 return options
}
export function buildTicket(p,s,office,offices,now=Date.now()){
 const choice=routes(p,s,offices,now).find(o=>o.id===office)
 if(!choice)return null
 return {proposalId:p.id,proposalTitle:p.title,state:s.name,stateCode:s.code,office:choice.label,officeId:choice.id,
 subject:'Request for review · '+p.title,
 body:['Dear Legislative Office,','Please review the following model proposal and let me know which committee or public review process could consider it.',p.title+'\n'+p.version+'\n'+p.url,'I would appreciate guidance on how to follow the proposal and offer public input. Thank you for your time.'].join('\n\n'),
 officialUrl:choice.url,validUntil:choice.expires?choice.expires-1:null}
}
// A known old Senate choice can still identify a past self-report. Resolve it
// against this release's dated roster only, without enabling a stale link.
export function restoreTicket(p,s,office,offices,now=Date.now()){
 const active=buildTicket(p,s,office,offices,now)
 if(active)return active
 if(!p||!s||s.code==='DC'||p.scope!=='federal')return null
 if(office==='senate-'+s.code)return buildTicket(p,s,office,{retrievedOn:'',members:[]},now)
 const published=Date.parse(offices?.retrievedOn)
 if(!Number.isFinite(published)||now<published||!/^us-[A-Z]\d{6}$/.test(office))return null
 const previous=buildTicket(p,s,office,offices,published)
 return previous&&previous.validUntil<now?{...previous,officialUrl:'',stale:true,
  holdReason:'Saved Senate listing expired. Keep this history and verify the office with the U.S. Senate directory below.'}:null
}
