// Bounded Web Audio scheduler for Common Ground. The context is the master clock.
// All offsets refer to a single instrument bank, never a stream or an all-day file.
import {bank} from './voices.js';
import {musicCell,halfHour,cueAt,dayLength} from './suite.js';
import {sha} from './guard.js';
const classic={path:'ambient-handpan.flac',digest:'86e286a60cc8a3b2f0cd266f2178899c48c67bb5529396ed71434f4bcc176d41',seconds:120};
export function zoneFor(kind,note){
 const zone=bank.zones[kind].reduce((a,b)=>Math.abs(a[0]-note)<=Math.abs(b[0]-note)?a:b);
 const [key,offset,duration,trim]=zone;
 return {offset,duration,trim,rate:2**((note-key)/12)};
}
export function gate(part){
 const z=zoneFor(part.kind,part.key);
 const length=Math.min(part.len,(z.duration-.013)/z.rate);
 const tail=part.kind==='strings'?.47:part.kind==='horn'?.26:.43;
 return {...z,length,release:Math.min(length*.36,tail),amp:part.level*z.trim};
}
export function conductor(onState,issue){
 let ac,master,room,main,buffer,cache,session,started=0,elapsed=0,activated=false;
 let enabled=true,on=false,loading=false,level=.40,old=false,scheduled=0,job=0,suspendTimer;
 let timer,mode='off';
 const state=x=>{mode=x;onState(x)};
 const now=()=>elapsed+(activated?Math.max(0,ac.currentTime-started):0);
 const cue=()=>old?{name:'Still Waters',colors:'Solo handpan · original loop',bpm:72,id:-1,slot:-1,take:'Classic',elapsed:now()%120}:cueAt(now());
 function volume(){
  if(!master)return;
  const g=master.gain,t=ac.currentTime;
  g.cancelScheduledValues(t);g.setTargetAtTime(level,t,.03);
 }
 function setup(){
  if(ac)return;
  ac=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive',sampleRate:32000});
  // A soft knee protects loud accents. The final gain belongs to the listener.
  master=ac.createGain();master.gain.value=level;master.connect(ac.destination);
  main=ac.createDynamicsCompressor();
  main.threshold.value=-12;main.knee.value=10;main.ratio.value=5;main.attack.value=.005;main.release.value=.23;
  main.connect(master);
 }
 function makeRoom(){
  if(room)return;
  const [,off,dur]=bank.zones.hall[0],rate=buffer.sampleRate;
  const ir=ac.createBuffer(2,Math.round(dur*rate),rate);
  for(let i=0;i<2;i++){
   const a=buffer.getChannelData(i).subarray(Math.round(off*rate),Math.round(off*rate)+ir.length);
   const norm=1/Math.sqrt(a.reduce((s,v)=>s+v*v,0));
   ir.getChannelData(i).set(a.map(x=>x*norm));
  }
  room=ir;
 }
 function add(note,origin){
  const {rate,amp,length,release,offset}=gate(note);
  const start=origin+note.at,end=start+length,from=Math.max(start,ac.currentTime+.002);
  if(from>=end-.008)return;
  const node=ac.createBufferSource(),env=ac.createGain(),pan=ac.createStereoPanner();
  node.buffer=buffer;node.playbackRate.value=rate;pan.pan.value=note.pan;
  const attack=Math.min(from+.005,end-.003);
  const val=amp*Math.min(1,(end-attack)/release);
  env.gain.setValueAtTime(0,from);
  env.gain.linearRampToValueAtTime(val,attack);
  env.gain.setValueAtTime(val,Math.max(attack,end-release));
  env.gain.linearRampToValueAtTime(0,end);
  node.connect(env);env.connect(pan);pan.connect(session.input);
  const nodes=session.nodes;
  nodes.add(node);node.onended=()=>{nodes.delete(node);node.disconnect();env.disconnect();pan.disconnect()};
  node.start(from,offset+(from-start)*rate);node.stop(end);
 }
 function schedule(){
  if(!activated||old)return;
  const at=now();
  scheduled=Math.max(scheduled,Math.floor(at/5)-1);
  while(scheduled*5<at+12){
   const origin=started+scheduled*5-elapsed;
   for(const note of musicCell(scheduled))add(note,origin);
   scheduled++;
  }
 }
 function stop(){
  if(!activated)return;
  clearInterval(timer);clearTimeout(suspendTimer);
  elapsed=now();activated=false;
  const s=session,t=ac.currentTime;session=null;
  const g=s.bus.gain;
  g.cancelScheduledValues(t);g.setValueAtTime(g.value,t);g.linearRampToValueAtTime(0,t+.115);
  for(const src of s.nodes)try{src.stop(t+.13)}catch{}
  setTimeout(()=>{s.input.disconnect();s.bus.disconnect();s.verb?.disconnect();s.nodes.clear()},230);
  suspendTimer=setTimeout(()=>{if(!activated&&!loading)ac.suspend().catch(()=>{})},220);
 }
 function start(){
  if(activated||!on||!enabled||!buffer)return;
  clearTimeout(suspendTimer);
  const input=ac.createGain(),bus=ac.createGain();
  input.connect(bus);bus.connect(main);
  session={input,bus,nodes:new Set()};
  started=ac.currentTime+.075;
  bus.gain.value=0;bus.gain.setValueAtTime(0,started);bus.gain.linearRampToValueAtTime(old?1:1.39,started+.16);
  activated=true;
  if(old){
   const loop=ac.createBufferSource();loop.loop=true;loop.buffer=buffer;loop.connect(input);
   loop.start(started,elapsed%classic.seconds);session.nodes.add(loop);
  }else{
   makeRoom();const wet=ac.createGain();wet.gain.value=.245;
   const verb=ac.createConvolver();verb.normalize=false;verb.buffer=room;
   session.verb=verb;input.connect(verb);verb.connect(wet);wet.connect(bus);
   scheduled=Math.max(0,Math.floor(elapsed/5)-1);
   schedule();timer=setInterval(schedule,800);
  }
 }
 function fail(id){
  if(id!==job)return;
  stop();loading=false;on=false;state('off');
  if(ac)ac.suspend().catch(()=>{});
  issue('Audio unavailable. The charts will continue. Select Music to retry.');
 }
 async function unlock(){
  if(loading)return;
  const id=++job;
  loading=true;state('loading');
  try{
   setup();
   const resume=ac.resume().then(()=>true,()=>false);
   const target=old?classic:bank;
   if(cache!==target){
    const res=await fetch('/court-report/channel/'+target.path,{credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(40000)});
    if(!res.ok)throw Error('Audio unavailable');
    const bytes=await res.arrayBuffer();
    if(bytes.byteLength>12000000||await sha(bytes)!==target.digest)throw Error('Score integrity');
    const decoded=await ac.decodeAudioData(bytes);
    if(Math.abs(decoded.duration-target.seconds)>.012||decoded.numberOfChannels!==2)throw Error('Invalid score');
    if(id!==job)return;
    buffer=decoded;cache=target;
   }
   if(!await resume)throw Error('Audio suspended');
   if(id!==job)return;
   loading=false;on=true;
   if(enabled)start();else ac.suspend().catch(()=>{});
   state('on');
  }catch{fail(id)}
 }
 return {
  get playing(){return on},get loading(){return loading},get classic(){return old},
  cue,seconds:now,clock:()=>activated?now()*1000:null,
  setVolume(x){level=Math.max(0,Math.min(1,x));volume()},
  allow(yes){
   enabled=yes;
   if(!yes)stop();
   else if(on&&!activated){
    const id=job;
    ac.resume().then(()=>{if(job===id)start()}).catch(()=>fail(id));
   }
  },
  toggle(){
   if(loading)return;
   if(!on)return unlock();
   stop();on=false;state('off');
  },
  select(id){
   if(loading||!Number.isInteger(id)||id< -1||id>7)return;
   stop();
   const slot=cueAt(elapsed).slot;
   old=id===-1;
   elapsed=old?0:((Math.floor(slot/8)*8+id)*halfHour)%dayLength;
   on=false;
   return unlock();
  },
  next(){
   if(loading)return;
   stop();elapsed=old?0:(Math.floor(elapsed/halfHour)+1)*halfHour%dayLength;
   old=false;on=false;return unlock();
  },
  seek(){}, // Visual navigation never scrubs music or restarts the 30-minute clock.
  metrics(){return {mode,voices:session?.nodes.size||0,seconds:now(),queuedUntil:scheduled*5}}
 };
}
