// Dated notes are anchored to checked source rows. Never carry explanations to new data.
import {groups,largest} from './ambient.js';
const fmt=n=>n.toLocaleString('en-US');
const signed=n=>(n>0?'+':n<0?'−':'')+fmt(Math.abs(n));
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const pct=(n,d)=>(100*n/d).toFixed(1)+'%';
const dated=(year)=>'https://www.uscourts.gov/data-news/reports/statistical-reports/judicial-business-united-states-courts/judicial-business-'+year+'/us-district-courts-judicial-business-'+year;
const refs={
 c2:'https://www.uscourts.gov/sites/default/files/document/jb_c2_0930.2026.pdf',
 bia:'https://www.justice.gov/eoir/media/1413311/dl?inline=',
 ten:'https://www.govinfo.gov/content/pkg/USCOURTS-ca10-26-06019/pdf/USCOURTS-ca10-26-06019-0.pdf#page=9',
 nine:'https://cdn.ca9.uscourts.gov/datastore/opinions/2026/07/30/25-6842.pdf#page=9',
 oig:'https://oig.ssa.gov/~assets/uploads/a-12-20-50986.pdf#page=21',
 symptoms:'https://www.ssa.gov/OP_Home/rulings/di/01/SSR2016-03-di-01.html',
 medical:'https://www.ssa.gov/OP_Home/cfr20/404/404-1520c.htm',
 vocational:'https://www.ssa.gov/OP_Home/rulings/di/02/SSR2024-03-di-02.html'
};
const rights=[['Voting',133,151],['Employment',14540,16898],['Housing',1124,1177],['Welfare',0,0],['ADA employment',3422,4299],['Other ADA',9718,10318],['Education',985,1087],['Other civil rights',22509,23688]];
const benefits=[['Disability insurance',8259,11293],['Supplemental Security Income',6690,8578],['Retirement and survivors',604,692],['Other',88,119]];
const baseline=[[344567,964,43333,19541,3257,39225],[274771,327,39126,13385,2839,35589],[339731,356,41404,15017,3118,43671],[290896,432,45781,13881,3069,42567],[303563,2305,52431,15641,3166,46426],[387996,80415,57618,20682,3257,128467]];
export function audit(d){
 if(d.years.join()!=='2021,2022,2023,2024,2025,2026'||JSON.stringify(d.all)!==JSON.stringify(baseline)||!d.files.C2.includes(refs.c2))return null;
 const a=d.all.at(-2),b=d.all.at(-1),diff=b.map((x,k)=>x-a[k]);
 for(const [r,k] of [[rights,2],[benefits,3]])if(sum(r.map(x=>x[1]))!==a[k]||sum(r.map(x=>x[2]))!==b[k])return null;
 const habeas=diff[1],net=diff[0],rest=net-habeas;
 const decomposition=[['Detention habeas',habeas],['Labor laws',20289-12759],['Civil rights',diff[2]],['Social Security',diff[3]],['Personal injury product liability',27576-44363]];
 decomposition.push(['All other categories',net-sum(decomposition.map(x=>x[1]))]);
 return {net,habeas,rest,share:pct(habeas,net),decomposition,diff};
}
const changeLine=(d,values)=>{const {i,change}=largest(values);return 'Largest annual movement · FY '+d.years[i-1]+'–'+String(d.years[i]).slice(-2)+' · '+signed(change)+' filings.'};
const event=(stamp,body,url,label)=>({stamp,body,url,label});
const historical=[
 event('FY 2022 · Earplug litigation','The judiciary reported a 59% fall in direct filings in the 3M earplug multidistrict litigation. Civil filings fell 20% overall and 8% excluding those earplug cases.',dated(2022),'Judicial Business 2022'),
 event('FY 2023 · More multidistrict cases','The courts cited more earplug and other multidistrict cases. Filings rose 24% overall and 10% with multidistrict cases excluded.',dated(2023),'Judicial Business 2023'),
 event('FY 2024 · A large case group recedes','Filings fell 14% overall. Excluding multidistrict litigation, the decline was less than 1%.',dated(2024),'Judicial Business 2024'),
 event('FY 2025 · Federal questions','Civil rights filings under federal-question jurisdiction increased by 6,135. This is one jurisdictional group within the national figures.',dated(2025),'Judicial Business 2025')
];
const legal=[
 event('July 2025 · Detention policy','Federal officials changed how they applied mandatory detention to people already in the country without admission. That affected the availability of immigration bond hearings.',refs.ten,'Tenth Circuit · pp. 8–9'),
 event('September 5, 2025 · Bond authority','In Matter of Yajure Hurtado, the Board of Immigration Appeals held that immigration judges lacked authority to hear or grant bond requests for the covered group. Both events occurred before FY 2026 began on October 1.',refs.bia,'Board decision · p. 216'),
 event('June and July 2026 · Judicial accounts','The Tenth Circuit linked the two changes to a wave of petitions. The Ninth Circuit described thousands of challenges seeking hearings and possible release. Neither estimated how much of the national increase the policy explains.',refs.nine,'Ninth Circuit · p. 9')
];
const agency=[
 event('March 28, 2016 · Symptom evaluation','SSA shifted its language from credibility to a review of symptoms. Historical categories can change even when the underlying problem persists.',refs.symptoms,'SSA · SSR 16-3p'),
 event('March 27, 2017 · Medical opinions','For disability insurance claims filed from this date, SSA requires an explanation of supportability and consistency. A later court year can include claims from both rule periods.',refs.medical,'20 CFR 404.1520c'),
 event('January 6, 2025 · Vocational evidence','SSA removed a specific duty to resolve conflicts with the Dictionary of Occupational Titles. This applies by agency decision date.',refs.vocational,'SSA · SSR 24-3p')
];
const deltaRows=r=>r.map(([k,a,b])=>[k,b-a]).sort((a,b)=>b[1]-a[1]);
const limits='Six annual counts can locate a large year-to-year change. They cannot establish the month it began or isolate a policy effect. Compare monthly case mix, reporting practices and the population exposed to each policy.';
function filingContext(d,s,a){
 const id=s.id;
 const info={title:'What changed?',subtitle:'FY 2025 to FY 2026 · U.S. district courts',rows:a.decomposition,refs:[[refs.c2,'U.S. Courts · Table C-2']],events:legal.concat(historical),limitations:limits,
  description:fmt(a.net)+' additional civil cases were filed nationwide. Immigration detention habeas petitions accounted for '+pct(a.habeas,a.net)+' of this net increase. The remaining categories together rose by '+fmt(a.rest)+'. Some categories fell as others rose.'};
 let line;
 const circuit=groups(d).find(([g])=>id.startsWith('circuit-'+g+'-'));
 const k=id.startsWith('trend-')?+id.slice(6):undefined;
 if(circuit){
  const [name,ids]=circuit,j=Number(id.slice(-1));
  const values=d.years.map((_,t)=>sum(ids.map(x=>d.district[x][t][j])));
  line=changeLine(d,values);
  const list=ids.map(x=>[x,d.district[x].at(-1)[j]-d.district[x].at(-2)[j]]).sort((x,y)=>Math.abs(y[1])-Math.abs(x[1]));
  const delta=values.at(-1)-values.at(-2);
  info.title=name+' Circuit · district changes';info.subtitle=s.title+' · FY 2025 to FY 2026';
  info.rows=list.slice(0,6);if(list.length>6)info.rows.push(['Other districts',sum(list.slice(6).map(x=>x[1]))]);
  info.description=line+' The most recent annual change was '+signed(delta)+'. District codes show filing location. The national events below may have different effects locally.';
  info.refs=[[d.files[j===0?'C':'C3'].at(-1),'District table · '+(j===0?'C':'C-3')]];
  info.events=j===2?[historical[3]]:j===1?legal:legal.concat(historical);
 }else if(k===2||['overview-4','overview-5'].includes(id)||id.startsWith('dots-2-')){
  info.title='Which civil rights filings grew?';info.rows=deltaRows(rights);
  info.events=[historical[3]];
  info.description='The employment and ADA employment rows together rose by 3,235 of the 5,187 additional filings. This is a breakdown of the change. It cannot establish a change in underlying violations. Prisoner petitions are classified separately.';
  line='Employment and ADA employment accounted for 3,235 of the 5,187 additional civil rights filings.';
 }else if(k===3||id==='overview-6'||id.startsWith('dots-4-')){
  info.title='Which Social Security cases grew?';info.rows=deltaRows(benefits);
  info.description='Disability insurance and Supplemental Security Income account for 4,922 of 5,041 additional filings. Compare claim volumes and time from agency decision to court filing before attributing a shift to a rule.';
  info.events=agency;line='Disability insurance and SSI together accounted for 4,922 of 5,041 additional filings.';
 }else if(k===4||k===5||id==='overview-7'||id.startsWith('dots-3-')){
  info.rows=[['U.S. as plaintiff',a.diff[4]],['U.S. as defendant',a.diff[5]]];info.events=legal;
  info.title='Which federal role changed?';
  info.description='The United States was the defendant in all 80,415 immigration detention habeas filings recorded in FY 2026. Party roles overlap the case types elsewhere in this report. Adding the two breakdowns would double count cases.';
  line='The U.S. defendant count rose by '+fmt(a.diff[5])+'. The plaintiff count rose by '+fmt(a.diff[4])+'.';
 }else if(k===1||id==='overview-2'||id.startsWith('dots-1-')){
  info.title='When did detention petitions rise?';info.events=legal;
  info.rows=d.years.map((y,i)=>['FY '+y,d.all[i][1]]);info.absolute=true;
  info.description='Petitions rose from 432 in FY 2024 to 2,305 in FY 2025 and 80,415 in FY 2026. Filings were already increasing in the fiscal year that contained the policy changes. Code 463 counts filings, not distinct people, bond grants or releases.';
  info.refs.push([d.files.C2.at(-2),'U.S. Courts · FY 2025']);
  line='Courts linked a wave of petitions to the July 2025 detention policy and September bond ruling.';
 }else if(id==='overview-0')line='Detention habeas petitions accounted for '+a.share+' of the net increase. Select What changed? for the breakdown.';
 else if(id==='overview-3')line='Labor filings rose by 7,530. Personal injury product liability filings fell by 16,787.';
 else if(k===0)line='In FY 2024, filings fell 14%. Excluding multidistrict litigation, they fell less than 1%.';
 if(k!=null){
  const shift=changeLine(d,d.all.map(r=>r[k]));
  info.description=shift+' '+(k===0?info.description.slice(info.description.indexOf('Immigration')):info.description);
 }
 if(info.absolute)info.subtitle='FY 2021 to FY 2026 · U.S. district courts';
 return {...s,twin:line||s.twin,context:info};
}
export function withChanges(edition){
 const d=edition.data,a=audit(d);
 if(!a||edition.index?.data!=='035c0ce0c41e6755e5d795eaee2b1bdb2bc1dbf02da05cf835930b46a0e54e55')return edition;
 return {...edition,stories:edition.stories.map(s=>{
  return filingContext(d,s,a);
 })};
}
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const link=(u,label)=>'<a target="_blank" rel="noopener noreferrer" href="'+escape(u)+'">'+escape(label)+'</a>';
export function contextView(info){
 const rows=info.rows||[],max=Math.max(1,...rows.map(x=>Math.abs(x[1]))),negative=rows.some(x=>x[1]<0);
 const chart=rows.length?'<div class="shiftplot">'+rows.map(([k,n])=>'<div><span>'+escape(k)+'</span><div class="axis" style="--origin:'+(negative?30:0)+'%"><i class="'+(n<0?'decrease':'increase')+'" style="width:'+Math.abs(n)/max*(negative?Math.min(70,30*max/Math.max(1,...rows.map(x=>-x[1]))):100)+'%"></i></div><b>'+(info.absolute?fmt(n):signed(n))+'</b></div>').join('')+'</div>':'';
 return '<p>'+escape(info.subtitle)+'</p><p>'+escape(info.description)+'</p>'+chart+info.refs.map(x=>link(...x)).join('')+
 '<h3>Dates to examine</h3>'+info.events.map(x=>'<div class="evidence"><b>'+escape(x.stamp)+'</b><p>'+escape(x.body)+'</p>'+link(x.url,x.label)+'</div>').join('')+'<p class="method">'+escape(info.limitations)+'</p>';
}
