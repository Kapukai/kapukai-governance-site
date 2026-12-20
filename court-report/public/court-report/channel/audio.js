// No remote playback service. Unlock the output context from an explicit user gesture.
import { sha } from "./guard.js";
export function score(onChange, onIssue, theme = {path:"kapukai-theme.flac",hash:"4394fab33d02b8859fbf278cdefdf9ad990335b09ee8be7181329dade9b7277a",duration:80}, position=()=>0) {
  let context,
    gain,
    node,
    buffer,
    active = false,
    loading = false,
    allowed = true,
    volume = 0.4,
    pauseTimer;
  function sync() {
    if (!context || !gain) return;
    clearTimeout(pauseTimer);
    const sound = active && allowed;
    const a = gain.gain,
      t = context.currentTime;
    a.cancelScheduledValues(t);
    a.setValueAtTime(a.value, t);
    a.linearRampToValueAtTime(sound ? volume : 0, t + (sound ? 0.8 : 0.22));
    if (sound) {
      context.resume().catch(() => {
        active = false;
        onChange("off");
        onIssue("Audio paused. Select Music to retry.");
      });
    } else {
      pauseTimer = setTimeout(() => {
        if (!active || !allowed) context.suspend().catch(() => {});
      }, 265);
    }
  }
  function restart(){
    if(!buffer)return;
    if(node){try{node.stop();}catch{} node.disconnect();}
    node=context.createBufferSource(); node.buffer=buffer; node.loop=true; node.connect(gain); node.start(0,Math.max(0,position())%buffer.duration);
  }
  return {
    seek(){restart();},
    setVolume(x) {
      volume = x;
      sync();
    },
    allow(v) {
      allowed = v;
      sync();
    },
    async toggle() {
      if (loading) return;
      if (node) {
        active = !active;
        onChange(active ? "on" : "off");
        sync();
        return;
      }
      loading = true;
      onChange("loading");
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        context = new AC();
        gain = context.createGain();
        gain.gain.value = 0;
        gain.connect(context.destination);
        await context.resume();
        const res = await fetch("/court-report/channel/"+theme.path, {
          credentials: "same-origin",
          redirect: "error",
          signal: AbortSignal.timeout(35000),
        });
        if (!res.ok) throw Error("Theme unavailable");
        const bin = await res.arrayBuffer();
        if (
          (await sha(bin)) !==
          theme.hash
        )
          throw Error("Theme integrity");
        const loop = await context.decodeAudioData(bin);
        if (Math.abs(loop.duration - theme.duration) > 0.01 || loop.numberOfChannels !== 2)
          throw Error("Audio length");
        buffer=loop; restart();
        active = true;
        onChange("on");
        sync();
      } catch {
        if (context) context.close().catch(() => {});
        context = node = gain = buffer = null;
        active = false;
        onChange("off");
        onIssue(
          "Music unavailable. The report can play silently. Select Music to retry.",
        );
      } finally {
        loading = false;
      }
    },
  };
}
