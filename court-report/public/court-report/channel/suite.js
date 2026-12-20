// Common Ground · eight original themes. One cell is five seconds of music.
// Each phrase has six cells. Chord digits are scale degrees for each half-cell.
// The melody rows use degree 1..9, a=10, b=11, dots for rests, dashes for ties.
export const themes=[
 {name:'First Light',colors:'Horns, piano and strings',bpm:72,tonic:62,lead:'horn',bed:'piano',pulse:.84,
  chords:['11 65 44 16 25 51','66 34 12 56 42 51','44 15 63 42 55 11'],
  tune:'5--3-5 8--7-5 6-4-3- 5---.3 2-465- 2--1--',answer:'3--5-6 8---.6 5-342- 2--3-- 4-6-9- 7--8--'},
 {name:'Open Water',colors:'Handpan, harp and bass',bpm:72,tonic:60,lead:'pan',bed:'harp',pulse:.42,
  chords:['66 44 11 55 42 66','26 45 63 41 25 66','61 55 44 36 25 66'],
  tune:'6-.3.5 6--.4. 5.31-3 2--.5- 4.6-2. 3--6--',answer:'.3-6.8 6-4.52 3--.7. 6-4.3- 4.2.5- 3--.6-'},
 {name:'Civic Square',colors:'Piano, brushed rhythm and harp',bpm:96,tonic:58,lead:'piano',bed:'harp',pulse:.78,
  chords:['14 15 66 34 25 11','43 26 15 46 22 51','61 43 24 15 45 11'],
  tune:'3-5.6--4 3-2.5--7 8--6.3-- 5-3.4-6- .4-25-72 3---1---',answer:'6---.53- 4-2.3--6 5-3.2--- 4-6.8--6 9-64.2-- 5--7.8--'},
 {name:'The Long View',colors:'Strings, felt piano and low horn',bpm:72,tonic:60,lead:'strings',bed:'piano',pulse:.26,
  chords:['44 13 66 52 45 11','26 34 15 46 22 55','66 55 34 11 45 11'],
  tune:'6---.4 5----3 8--6-- 7--4-- 6-4.2- 3-----',answer:'4--2-3 5--6-- 8--7-5 6---.3 4--6-- 5-----'},
 {name:'Across the Sound',colors:'Harp, handpan and frame drum',bpm:96,tonic:62,lead:'harp',bed:'pan',pulse:.62,
  chords:['11 24 65 44 25 11','61 54 26 34 25 11','46 15 34 26 45 11'],
  tune:'8-.53-5. 6-.46--. 8-6.75-2 4-.6.4-- 2-4.5--7 8--5.3--',answer:'3-.6.5-- 2.5-4.6- 9-.68--. 7-5.6--4 6-2.5--. 8---.5--'},
 {name:'Quiet Witness',colors:'Felt piano, cello and soft strings',bpm:72,tonic:63,lead:'piano',bed:'harp',pulse:.14,
  chords:['66 34 11 55 42 66','22 64 11 36 44 55','44 52 66 31 45 66'],
  tune:'3-.6-- 5--4-- 3.15-. 2--.7- 6.4-2. 3---..',answer:'2--4-6 8--6-4 3--.5- 7--8-- 6-4.6- 5-----'},
 {name:'Union Hall',colors:'Horn choir, strings and piano',bpm:96,tonic:60,lead:'horn',bed:'piano',pulse:.74,
  chords:['11 55 64 11 25 11','46 53 41 25 66 55','61 34 22 51 45 11'],
  tune:'1---3-5- 5--2.5-- 6-8-6--4 3---5--- 4-6-7--5 8-------',answer:'4--6.8-- 7---5--3 4-6-8--5 6--4.2-- 3-5-6--8 7---5---'},
 {name:'Harbor Lights',colors:'Handpan, piano and strings',bpm:72,tonic:58,lead:'pan',bed:'piano',pulse:.32,
  chords:['11 36 44 52 65 11','61 54 22 66 45 11','44 36 12 55 42 11'],
  tune:'5-.3.1 3--6-- 4-6.4- 2--.4- 3-6.5- 3---1-',answer:'6--.3- 2-5.4- 6--4-2 3-.6-- 4.65-2 3---1-'}
];
export const halfHour=1800, dayLength=86400;
export const takes=['Overture','Chamber','Tides','Horizon','Afterglow','Nocturne'];
const shift=[0,-2,2,-3,1,-1], weight=[1,.85,.9,.93,.82,.75],scale=[0,2,4,5,7,9,11];
const mod=(x,n)=>(x%n+n)%n;
export function cueAt(seconds){
 const slot=Math.floor(mod(seconds,dayLength)/halfHour);
 const id=slot%themes.length,variation=Math.floor(slot/themes.length);
 return {...themes[id],id,slot,variation,take:takes[variation],elapsed:mod(seconds,halfHour)};
}
const degree=(base,n)=>base+12*Math.floor((n-1)/7)+scale[mod(n-1,7)];
function fit(m,lo){while(m<lo)m+=12;while(m>=lo+12)m-=12;return m}
const plan=[0,1,0,2,1,0, 2,0,1,2,0,1, 0,2,1,0,1,2, 2,1,0,1,0,2];
const arc=[1,.76,.42,.57,.78,.93,.48,.72,.38,.75,.9,.54];
const patterns=[[0,2,1,3],[1,2,0,3],[0,1,3,2],[2,1,0,1],[1,3,2,0],[0,2,3,1]];
// Returns only the attacks in this cell, with lengths in real seconds.
// Every part uses integer cell origins, so rounding never accumulates between movements.
export function musicCell(cell){
 const cue=cueAt(cell*5),v=cue.variation;
 const i=Math.floor(cue.elapsed/5),phrase=Math.floor(i/6),part=i%6,section=Math.floor(phrase/6);
 const beats=cue.bpm/12,bar=beats/2,beat=5/beats;
 const form=phrase===0||phrase===59?0:plan[(phrase+cue.id*3+v*2)%plan.length];
 const pair=cue.chords[form].split(' ')[part],melody=(form===1?cue.answer:cue.tune).split(' ')[part];
 if(melody.length!==beats||pair.length!==2)throw Error('Corrupt score');
 const base=cue.tonic+shift[v],tone=n=>degree(base,n);
 let seed=(1+mod(cell,dayLength/5)*991)>>>0;
 const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const entrance=phrase===0, ending=phrase===59;
 const energy=(ending?.65:entrance?1:arc[(phrase+v+cue.id)%arc.length])*weight[v];
 const lift=energy>.68, quiet=energy<.49;
 const band=cue.pulse*energy,ans=mod(phrase+v+section+cue.id,5);
 const lead=entrance?cue.lead:ending?'piano':form===2&&quiet?'pan':
    ans===1?'harp':ans===2?'piano':ans===3?'pan':ans===4?'strings':cue.lead;
 const bed=(lead===cue.bed?'piano'===lead?'harp':'piano':cue.bed);
 const sing=entrance||ending||(!quiet&&phrase%5!==2)||part===2||part===4;
 const notes=[];
 function play(kind,key,start,len,level,pan=0){
  if(level<=.002)return;
  const when=start*beat;
  const last=ending&&part===5;
  const fade=last?Math.max(.4,1-.6*when/5):1;
  const length=last?Math.min(len,Math.max(.08,4.93-when)):len;
  notes.push({kind,key,at:when,len:length,level:level*(.95+rand()*.1)*fade,pan});
 }
 // Voicings keep a common inner register as roots move. Each chord lasts 2.5 s.
 for(let h=0;h<2;h++){
  const root=Number(pair[h]),start=h*bar,low=fit(tone(root),32);
  const chord=[0,2,4].map(n=>fit(tone(root+n),52)).sort((x,y)=>x-y);
  const pad=chord.concat(chord[0]+12);
  const chordTone=j=>fit(tone(root+[0,4,2,7][j]),j===0?46:j===1?54:j===2?60:66);
  const final=ending&&part===5;
  if(!h||pair[0]!==pair[1]||lift){
   play('bass',low,start,2.54,.33+.14*energy);
   if(lift&&band>.48&&!final)play('bass',low+12,start+bar-.5,.45,.105);
  }
  if(!quiet||h===0||form===1){
   const hold=pair[0]===pair[1];
   if(!h||!hold)for(const j of [0,1,2]){
    const m=j===2&&section%3===1?pad[3]:chord[j];
    play('strings',m,start+j*.009,hold?4.94:2.77,(quiet?.078:.098)+energy*.075,(j-1)*.34);
   }
  }
  const arp=patterns[(form+section+v+cue.id)%patterns.length];
  const rhythm=bar===3?[0,1,1.5,2.5]:[0,1.5,2,3.5];
  const which=mod(phrase+section+v,4);
  const pluck=cue.id===1?'pan':bed;
  for(let j=0;j<4;j++){
   if((quiet&&j>0)||(final&&j>0)||(!lift&&j===2)||((which+j+h+part)%5===3&&j>0))continue;
   const k=arp[(j+h*(section%2))%4];
   const inst=k===0&&pluck==='pan'?'piano':pluck;
   play(inst,chordTone(k),start+rhythm[j]+.009*rand(),j===3?1.05:1.7,(j===0?.22:.12)+.035*energy,[-.24,.19,-.12,.24][j]);
  }
  if(lift&&part%3===0)play('piano',tone(root),start,2.1,.14,-.08);
  if(band>.13&&!final){
   play('drum',0,start,1.1,band*(part===0?.43:.35));
   if(band>.42){
    play('rim',0,start+bar-1,.42,.092*band,.13);
    if(part%2)play('drum',0,start+bar-.5,.55,.128*band);
    for(let j=0;j<bar;j++)play('brush',0,start+j+.52,.27,(j===0?.052:.03)*band,(h?1:-1)*.25);
   }
  }
  if(h===0&&part===0&&band>.45)play('harp',chordTone(3),start,2.4,.13,.22);
 }
 if(sing){
  for(let j=0;j<beats;j++){
   const d=parseInt(melody[j],12);if(!d)continue;
   let end=j+1;while(melody[end]==='-')end++;
   const bowed=['strings','horn'].includes(lead);
   const midi=tone(d);
   const amp=({horn:.38,strings:.28,pan:.37,piano:.385,harp:.33})[lead]*(.84+energy*.22);
   play(lead,midi,j,Math.min(4.9,(end-j)*beat+(bowed?.11:.66)),amp,.045);
   if(lift&&bowed&&j===0)play('piano',midi,j,1.8,.19,-.14);
   if((end-j>=3)&&!bowed&&!quiet&&part%2===1)play('strings',midi-12,j+.04,Math.min(4.4,(end-j)*beat),.105,-.19);
  }
 }else{
  const r=Number(pair[1]);
  const solo=bed==='pan'?'harp':'pan';
  for(let j=0;j<(part%3===1?1:2);j++)play(solo,fit(tone(r+[2,4][j]),60),bar+j*1.49,2.3,.23,j?.23:-.16);
 }
 if(part===5&&!ending&&band>.34&&phrase%3===0)play('swell',0,3.5/beat,3,.055*band);
 // Thin sustained inner voices against close, held lead notes.
 const leadNotes=notes.filter(n=>n.pan===.045&&n.len>1.25);
 for(const n of notes)if(n.kind==='strings'&&n.pan!==.045&&leadNotes.some(l=>
  Math.min(l.at+l.len,n.at+n.len)-Math.max(l.at,n.at)>1.25 && [1,11].includes(mod(l.key-n.key,12))
 ))n.level*=.18;
 return notes.sort((a,b)=>a.at-b.at);
}
// Align the next automatic cut after manual navigation within half a five-second cell.
export const phaseOffset=milliseconds=>mod(milliseconds+2500,5000)-2500;
export function advancePicture(position,dt,speed){
 const elapsed=position+Math.max(0,dt),count=Math.max(0,Math.floor(elapsed/speed));
 return {count,position:elapsed-count*speed};
}
