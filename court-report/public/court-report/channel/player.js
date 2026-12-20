import { receiver, nextIndex, canAdvance, directory } from "./guard.js";
import { stage, every } from "./feed.js";
import { withChanges,contextView } from "./changes.js";
import { themes,phaseOffset,advancePicture } from "./suite.js";
import { conductor } from "./conductor.js";
import { score } from "./audio.js";
import { ambientProgram, timing } from "./ambient.js";
const ambient = !new URLSearchParams(location.search).has("brief");
const el = (id) => document.getElementById(id);
const station = el("station"),
  dock = el("dock"),
  details = el("details"),
  screen = el("show");
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const zone = { timeZone: "America/New_York" };
const clock = new Intl.DateTimeFormat("en-US", {
  ...zone,
  hour: "numeric",
  minute: "2-digit",
});
const day = new Intl.DateTimeFormat("en-US", {
  ...zone,
  month: "short",
  day: "numeric",
  weekday: "short",
});
const rx = receiver(async (...args) => {
  const edition = await stage(...args);
  if (!ambient || !edition) return edition;
  const base=ambientProgram(edition.data,edition.stories);
  return withChanges({...edition,stories:base});
});
let index = 0,
  position = 0,
  speed = ambient ? timing().sceneMs : 10000,
  running = !reduce.matches,
  second = false,
  anchor = performance.now(),
  pin = false,
  fade,
  notify,
  lock,
  hold = false;
const say = (s, ms = 4800) => {
  clearTimeout(notify);
  el("notice").textContent = s;
  notify = setTimeout(() => (el("notice").textContent = ""), ms);
};
const program = () => rx.state.mounted?.stories;
const active = () =>
  canAdvance({
    running,
    reading: details.open || contextPanel.open,
    ready: !!program(),
    hidden: document.hidden && !(ambient && audio.playing && el("background").checked),
  });
let performanceMark=null,lastSong=-1,lastProgress=-1,lastFrame=0,frameRequest=0;
let pendingContext=ambient&&new URLSearchParams(location.search).get('context')==='1';
const playlist=el("playlist"),contextPanel=el("context");
function soundState(mode){
 const busy=mode==='loading',on=mode==='on',b=el('music');
 b.disabled=busy;
 b.setAttribute('aria-pressed',String(on));
 b.setAttribute('aria-label',on?'Mute music':'Play music');
 b.querySelector('span').textContent=busy?'Loading…':on?'Music on':'Music';
 if(ambient){
  el('listening').hidden=!on;
  for(const x of playlist.querySelectorAll('button:not(#closeMusic)'))x.disabled=busy;
  el('listen').textContent=busy?'Loading…':on?'Mute music':'Play music';
  if(on){
   // Start the current picture on the same clock as the opening downbeat.
   position=phaseOffset(audio.clock()??0);
   barIfReady();
  }
  if(mode!=='loading')sync();
  displaySong(true);
 }
 if(on)say(active()?(ambient?audio.cue().name+' · '+audio.cue().bpm+' BPM':'The Morning Record · Original score'):'Music selected. Resume the report to listen.',2800);
}
const audio=ambient?conductor(soundState,say):score(soundState,say,undefined,()=>(index*speed+position)/1000);
function barIfReady(){if(program()){bar();progress()}}
function displaySong(force=false){
 if(!ambient)return;
 const tune=audio.cue(),sec=Math.floor(tune.elapsed);
 if(force||tune.slot!==lastSong){
  lastSong=tune.slot;
  el('movement').textContent=tune.name;
  el('ensemble').textContent=tune.colors+' · '+tune.take;
  el('tempo').textContent=tune.bpm+' BPM';
  el('listening').querySelector('span').textContent=tune.name;
  el('listening').setAttribute('aria-label','Now playing · '+tune.name);
  el('trackProgress').max=audio.classic?120:1800;
  el('upnext').textContent=audio.classic?'Original loop':'Next · '+themes[(tune.id+1)%8].name;
  el('schedule').textContent=audio.classic?'Still Waters repeats every two minutes. Pick any of the eight themes to rejoin the all-day program.':'A new theme every 30 minutes of listening. Eight themes, each with six arrangements, make a 24-hour cycle. The pictures follow the beat.';
  for(const b of el('themes').children)b.setAttribute('aria-pressed',String(Number(b.dataset.id)===tune.id));
 }
 if(force||lastProgress!==sec){
  lastProgress=sec;
  el('trackProgress').value=sec;
  const stamp=x=>String(x).padStart(2,'0');
  el('trackTimer').textContent=stamp(Math.floor(sec/60))+':'+stamp(sec%60)+' / '+(audio.classic?'02:00':'30:00');
 }
 if(!reduce.matches&&audio.playing)el('listening').style.setProperty('--pulse',(.56+.44*Math.exp(-4*(tune.elapsed*tune.bpm/60%1))).toFixed(3));
}
function selectTune(id){
 if(!running){running=true;sync()}
 if(id==='next')audio.next();else audio.select(id);
}
if(ambient){
 el('scoreMenu').hidden=false;
 el('scoreMenu').onclick=el('listening').onclick=()=>{displaySong(true);playlist.showModal()};
 el('closeMusic').onclick=()=>playlist.close();
 el('listen').onclick=()=>{if(!running&&!audio.playing){running=true;sync()}sound()};
 el('advanceTune').onclick=()=>selectTune('next');
 el('background').onchange=sync;
 el('level2').oninput=e=>{el('volume').value=e.target.value;audio.setVolume(Number(e.target.value)/100)};
 for(const [id,tune] of [...themes.entries(),[-1,{name:'Still Waters',colors:'Original handpan loop'}]]){
   const b=document.createElement('button'),title=document.createElement('strong'),sub=document.createElement('span');
   title.textContent=tune.name;sub.textContent=tune.colors;b.append(title,sub);
   b.dataset.id=id;b.onclick=()=>selectTune(id);el('themes').append(b);
 }
 displaySong(true);
}
el('explain').onclick=()=>{
 const info=program()?.[index]?.context;
 if(!info)return;
 el('contextHeading').textContent=info.title;el('contextBody').innerHTML=contextView(info);
 contextPanel.showModal();contextPanel.scrollTop=0;sync();
};
el('closeContext').onclick=()=>contextPanel.close();
contextPanel.onclose=()=>{sync();reveal()};
function time() {
  const now = new Date();
  el("clock").textContent = clock.format(now) + " ET";
  el("day").textContent = day.format(now);
}
function buzz() {
  const { mounted: m, pending, busy, problem, checkedAt } = rx.state;
  const old = m && Date.now() - checkedAt > every * 2;
  const stamp = checkedAt ? clock.format(checkedAt) + " ET" : "";
  el("check").disabled = busy;
  const state =
    problem || old
      ? m
        ? "Update delayed · Last checked " + stamp
        : "No checked edition · Retrying"
      : pending
        ? "Update ready · Next scene"
        : !m
          ? "Checking edition…"
          : (running ? "" : "Paused · ") + "Checked " + stamp;
  el("status").textContent = state;
  el("status").className = problem || old ? "warning" : "";
  el("health").textContent = busy ? "Checking edition…" : state;
}
function listLinks(d, metadata) {
  const a = (url, caption) =>
    `<a href="${url}" target="_blank" rel="noopener noreferrer">${caption}</a>`;
  return `<p>Edition v${metadata.version} · Released ${metadata.published} · Dataset ${metadata.data.slice(0, 10)}</p>
 <p>${a(directory, "Judicial Business · U.S. Courts")}</p>
 ${Object.entries(d.files)
   .map(
     ([id, urls]) =>
       `<p>${{ C: "C · District caseloads", C2: "C-2 · Nature of suit and party role", C3: "C-3 · Filing categories by district" }[id]}<br>${urls
         .slice()
         .reverse()
         .map((u) => a(u, u.slice(-8, -4)))
         .join("　")}</p>`,
   )
   .join("")}
 <p>Table C also covers the previous year. The links open the official PDFs in a separate tab.</p>`;
}
function bar() {
  const s = program()?.[index];
  if (!s) return;
  const showSecond = position >= speed * (ambient ? .5 : .52);
  el("hook").textContent = s.cta
    ? "Sources"
    : showSecond
      ? "Context"
      : "The record";
  const line = el("strap");
  line.textContent = showSecond ? s.twin : s.strip;
  line.classList.remove("newLine");
  void line.offsetWidth;
  line.classList.add("newLine");
  second = showSecond;
}
function progress() {
  const b = el("segments").children[index];
  if (b)
    b.firstElementChild.style.transform =
      "scaleX(" + Math.max(0,Math.min(1,position/speed)) + ")";
  if (second !== position >= speed * (ambient ? .5 : .52)) bar();
}
function paint() {
  const stories = program(),
    s = stories[index];
  el('explain').hidden=!s.context;
  el('explain').textContent='What changed?';
  screen.innerHTML = s.frame;
  screen.classList.remove("playing");
  void screen.offsetWidth;
  screen.classList.add("playing");
  el("tag").textContent = s.tag;
  el("headline").textContent = s.title;
  el("counter").textContent =
    String(index + 1).padStart(2, "0") +
    " / " +
    String(stories.length).padStart(2, "0");
  el("source").textContent =
    (s.tables.includes("·") ? "Tables " : "Table ") + s.tables;
  Array.from(el("segments").children).forEach((b, i) => {
    b.className = i < index ? "prior" : "";
    if (i === index) b.setAttribute("aria-current", "step");
    else b.removeAttribute("aria-current");
    b.firstElementChild.style.transform = "scaleX(0)";
  });
  position = 0;
  second = false;
  bar();
  progress();
  anchor = performance.now();
}
function install({ index: m, data, stories, css }) {
  const links = listLinks(data, m);
  loopInfo(stories.length);
  const buttons = stories.map((s, i) => {
    const b = document.createElement("button");
    b.title = s.title;
    b.setAttribute("aria-label", "Scene " + (i + 1) + ". " + s.title);
    b.append(document.createElement("i"));
    b.onclick = () => {change(0, i); audio.seek();};
    return b;
  });
  const years = data.years;
  el("artwork").textContent = css;
  el("period").textContent =
    "U.S. district courts · Annual data · FY " + years.at(-1) + " · Sept 30";
  el("edition").textContent = "v" + m.version;
  el("links").innerHTML = links;
  el("segments").replaceChildren(...buttons);
  index = 0;
}
function change(dir, target, manual=true) {
  if (!rx.cut(install)) {
    if (!program()) return;
    index = target ?? nextIndex(index, dir, program().length);
  }
  paint();
  if(manual&&ambient&&audio.playing){
    performanceMark=audio.clock();
    position=phaseOffset(performanceMark??0);progress();
  }
  buzz();
}
async function check() {
  if (rx.state.busy) return;
  const attempt = rx.check();
  buzz();
  await attempt;
  if (!program()) {
    if (rx.state.pending) {
      change(1);
      sync();
      if(pendingContext){
        pendingContext=false;
        if(program()?.[index]?.context)el('explain').click();
      }
    } else
      screen.innerHTML =
        '<div class="waiting">Waiting for checked court data.<button id="retry">Try again</button></div>';
  }
  buzz();
}
function tick() {
  const now=performance.now(),master=ambient?audio.clock():null;
  const dt=master===null?(ambient&&audio.playing?0:now-anchor):master-(performanceMark??master);
  anchor=now;performanceMark=master;
  if(!active())return;
  if(ambient&&audio.playing)displaySong();
  const frame=advancePicture(position,dt,speed);
  if(frame.count)change(frame.count,undefined,false);
  position=frame.position;
  progress();
}
function queueFrame(){
 if(!frameRequest&&ambient&&audio.playing&&!document.hidden&&active())frameRequest=requestAnimationFrame(onFrame);
}
function onFrame(t){
 frameRequest=0;
 if(!document.hidden&&audio.playing&&active()&&t-lastFrame>=24){lastFrame=t;tick()}
 queueFrame();
}
function reveal(force = false) {
  clearTimeout(fade);
  station.classList.remove("quiet");
  const hide = () => {
    if (
      pin ||
      !running ||
      (dock.matches(":focus-within") &&
        document.activeElement?.matches(":focus-visible"))
    )
      return;
    dock.hidden = true;
    el("options").setAttribute("aria-expanded", "false");
    station.classList.add("quiet");
  };
  if (force) {
    dock.hidden = false;
    el("options").setAttribute("aria-expanded", "true");
  }
  fade = setTimeout(hide, 4200);
}
async function wake() {
  const wanted = active() && document.fullscreenElement;
  if (!wanted && lock) {
    await lock.release().catch(() => {});
    lock = null;
  }
  if (!wanted || lock || hold || !navigator.wakeLock) return;
  hold = true;
  try {
    lock = await navigator.wakeLock.request("screen");
    lock.addEventListener("release", () => (lock = null), { once: true });
    if (!active() || !document.fullscreenElement) {
      await lock.release();
      lock = null;
    }
  } catch {
    say(
      "Keep-awake is unavailable. Check device sleep settings for long sessions.",
    );
  } finally {
    hold = false;
  }
}
function sync() {
  if(ambient){
    const mark=audio.clock();
    // Keep the musical phase through repeated source-panel visits or visibility changes.
    if(mark!==null && performanceMark!==null && program()){
      const delta=phaseOffset(mark-position);
      if(Math.abs(delta)<250)position=Math.min(speed-.001,position+delta);
    }
    performanceMark=mark;
  }
  anchor = performance.now();
  station.classList.toggle("stopped", !running);
  const action = running ? "Pause rotation" : "Play rotation";
  el("play").setAttribute("aria-label", action);
  el("play").title = action + " (Space)";
  audio.allow(active());
  queueFrame();
  wake();
  buzz();
}
function toggle() {
  running = !running;
  sync();
  reveal(true);
}
async function playback() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.documentElement.requestFullscreen)
      await document.documentElement.requestFullscreen();
    else throw Error();
  } catch {
    say(
      "Full screen is unavailable here. Use the browser’s full-screen control.",
    );
  }
}
function openInfo() {
  details.showModal();
  sync();
}
function sound() {
  if(!running&&(!ambient||!audio.playing)){running=true;sync()}
  audio.toggle();
}
el("full").onclick = playback;
el("play").onclick = toggle;
el("music").onclick = sound;
el("prev").onclick = () => {change(-1); audio.seek();};
el("next").onclick = () => {change(1); audio.seek();};
el("info").onclick = el("table").onclick = openInfo;
el("close").onclick = () => details.close();
el("check").onclick = check;
el("options").onclick = () => {
  if (!dock.hidden) {
    dock.hidden = true;
    pin = false;
    el("options").setAttribute("aria-expanded", "false");
    reveal();
  } else {
    pin = true;
    reveal(true);
  }
};
el("speed").onchange = (e) => {
  position = (position / speed) * Number(e.target.value) * 1000;
  speed = Number(e.target.value) * 1000;
  if(ambient&&audio.playing){
    const p=phaseOffset(audio.clock()??0);
    position=Math.max(0,Math.min(speed-5000,Math.round((position-p)/5000)*5000))+p;
  }
  loopInfo(program()?.length || (ambient?60:8));
  audio.seek();
  progress();
  reveal(true);
};
el("volume").oninput = (e) => {el("level2").value=e.target.value;audio.setVolume(+e.target.value / 100)};
screen.onclick = (e) => {
  if (e.target.closest("a,button")) return;
  if (!dock.hidden) {
    dock.hidden = true;
    pin = false;
    el("options").setAttribute("aria-expanded", "false");
    reveal();
  } else reveal(true);
};
station.addEventListener("click", (e) => {
  if (e.target.id === "retry") check();
});
station.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse")
    reveal(e.target.closest("#field") !== null && !e.target.closest(".scan"));
});
station.addEventListener("focusin", (e) => {
  if (e.target.matches(":focus-visible")) reveal();
});
dock.onfocusout = () => reveal();
details.onclose = () => {
  sync();
  reveal();
};
document.addEventListener("fullscreenchange", () => {
  const on = !!document.fullscreenElement;
  el("full").setAttribute(
    "aria-label",
    on ? "Exit full screen" : "Full screen",
  );
  el("full").title = (on ? "Exit full screen" : "Full screen") + " (F)";
  pin = false;
  reveal();
  wake();
});
document.addEventListener("keydown", (e) => {
  if (
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    details.open || playlist.open || contextPanel.open ||
    e.target.matches("input,select")
  )
    return;
  if (e.key === "Escape" && !document.fullscreenElement) {
    pin = false;
    dock.hidden = true;
    el("options").setAttribute("aria-expanded", "false");
    return;
  }
  if (
    e.key === " " &&
    e.target.closest("a,button") &&
    e.target.matches(":focus-visible")
  )
    return;
  const fn = {
    " ": toggle,
    home: () => {change(0,0);audio.seek();},
    arrowleft: () => {change(-1); audio.seek();},
    arrowright: () => {change(1); audio.seek();},
    m: sound,
    f: playback,
    s: openInfo,
  }[e.key.toLowerCase()];
  if (fn) {
    e.preventDefault();
    fn();
    reveal();
  }
});
document.addEventListener("visibilitychange", () => {
  sync();
  if (!document.hidden) {
    time();
    check();
  }
});
window.addEventListener("online", check);
reduce.addEventListener("change", () => {
  if (reduce.matches) {
    running = false;
    sync();
    reveal(true);
  }
});
setInterval(() => {
  if (!document.hidden) {
    time();
    buzz();
  }
}, 10000);
setInterval(() => {
  if (!document.hidden) check();
}, every);
setInterval(tick, 125);
function loopInfo(count){el("loopInfo").textContent = count+" scenes · "+(count*speed/60000).toLocaleString("en-US",{maximumFractionDigits:2})+" minutes per cycle at "+speed/1000+" seconds per scene. "+(ambient?"Historical and circuit charts recalculate from checked annual tables.":"Eight-scene brief.");}
el("speed").value=String(speed/1000);
if(ambient){el("scoreTitle").textContent="Common Ground"; el("scoreDescription").textContent="Eight original themes with six arrangements each. Change themes at the arrow beside Music or choose the classic Still Waters loop. All instruments use original synthesized sounds."; }else{el("mode").href="/court-report/";el("mode").textContent="30-min ambient";el("modeLink").href="/court-report/";el("modeLink").textContent="Switch to 30-minute ambient";}
const switcher=el("switcher");
switcher.href=el("mode").href;
switcher.textContent=ambient?"80-sec brief":"30-min report";
if(!ambient) document.title="The Court Report · 80-second brief | Kapukai";
time();
sync();
check();
reveal(!running);
