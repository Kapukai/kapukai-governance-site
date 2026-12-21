import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {stage} from '../public/court-report/channel/feed.js';
import {validate,receiver} from '../public/court-report/channel/guard.js';
import {ambientProgram,timing} from '../public/court-report/channel/ambient.js';
import {audit,withChanges,contextView} from '../public/court-report/channel/changes.js';
import {conductor} from '../public/court-report/channel/conductor.js';
import {themes,cueAt} from '../public/court-report/channel/suite.js';
import {bank} from '../public/court-report/channel/voices.js';
const root=new URL('../public/court-report/',import.meta.url);
const file=name=>read(new URL(name,root));
const paths=readdirSync(root,{recursive:true}).filter(x=>x.includes('.')&&!x.startsWith('.'));
const digest=x=>createHash('sha256').update(x).digest('hex');
const get=(reject='')=>async (u,o)=>{
  const url=new URL(u,'https://kapukai.org');
  assert.equal(url.origin,'https://kapukai.org');
  assert.ok(url.pathname.startsWith('/court-report/channel/'));
  assert.equal(o.redirect,'error');
  return new Response(url.pathname.endsWith(reject)&&reject?'bad':file(url.pathname.slice(14)));
};
const view=u=>import(new URL('../public'+u,import.meta.url));
const load=async (bad='')=>stage(null,null,get(bad),view);
test('Only approved aggregate report and public assets are served',async()=>{
 assert.equal(paths.length,28);
 for(const name of paths){
   assert.match(name,/^(index\.html|channel\/[a-z0-9.-]+|fonts\/[A-Za-z0-9.-]+)$/);
   if(!/\.(html|js|css|json)$/.test(name))continue;
   const text=file(name).toString();
   assert.doesNotMatch(text,/studio xl|\/pools\/|observatory|remedy=|research-|getUserMedia|indexedDB|localStorage|sessionStorage|document\.cookie|\/api\/|chatgpt\.site|@kapukai\.org|\bsecret\b/i);
   for(const [,src] of text.matchAll(/["']\/court-report\/((?:channel|fonts)\/[A-Za-z0-9.-]+)/g))assert.ok(paths.includes(src),src);
 }
 assert.match(file('index.html').toString(),/script-src 'self'/);
});
test('6 years of national totals reconcile to the 94 district rows',async()=>{
 const {data}=await load();assert.equal(validate(data),data);
 const a=audit(data);assert.deepEqual([a.net,a.habeas,a.rest,a.share],[84433,78110,6323,'92.5%']);
 assert.equal(Object.keys(data.district).length,94);
 const bad=structuredClone(data);bad.district.AK[0][0]++;
 assert.throws(()=>validate(bad));
});
test('8 short and 60 long scenes, with source context and expected duration',async()=>{
 const edition=await load();assert.equal(edition.stories.length,8);
 const {stories}=withChanges({...edition,stories:ambientProgram(edition.data,edition.stories)});
 assert.deepEqual([stories.length,timing().cycleMs],[60,1800000]);
 for(const s of stories){
  assert.ok(s.context?.refs.length);
  assert.doesNotMatch(s.frame+contextView(s.context),/NaN|undefined|Infinity|<script|<iframe|javascript:|\/remedy\//i);
 }
 assert.match(stories[0].title,/27\.8%/);assert.match(stories[1].title,/83 of 94/);
});
test('Damaged releases are rejected and the existing edition is retained',async()=>{
 for(const key of ['screen.js','screen.css','current.json','tables.json'])await assert.rejects(load(key));
 let fail=false;const rx=receiver(()=>load(fail?'tables.json':''));
 await rx.check();rx.cut(()=>{}); const prior=rx.state.mounted;fail=true;
 await rx.check(); assert.ok(rx.state.problem);assert.equal(rx.state.mounted,prior);
});
test('Three original FLAC assets match the exact player digests',()=>{
 for(const [path,hash] of [[bank.path,bank.digest],['kapukai-theme.flac','4394fab33d02b8859fbf278cdefdf9ad990335b09ee8be7181329dade9b7277a'],['ambient-handpan.flac','86e286a60cc8a3b2f0cd266f2178899c48c67bb5529396ed71434f4bcc176d41']]){
  let buf=file('channel/'+path);assert.equal(digest(buf),hash);assert.equal(buf.subarray(0,4).toString(),'fLaC');
 }
 assert.equal(themes.length,8);
 for(let i=0;i<48;i++)assert.equal(cueAt(i*1800).id,i%8);
});
test('Unavailable audio output leaves every visual ready',async()=>{
 const edition=await load();
 const messages=[],modes=[];const audio=conductor(m=>modes.push(m),m=>messages.push(m));
 await audio.toggle();
 assert.equal(audio.playing,false);assert.equal(modes.at(-1),'off');assert.match(messages.at(-1),/charts will continue/);
 assert.equal(ambientProgram(edition.data,edition.stories).length,60);
});

test('The preview, Join link, gold K and public files match the release',()=>{
 const html=file('index.html').toString();
 const icon=file('channel/mark.svg').toString();
 const card='channel/court-report-fy2026.jpg';
 const url='https://kapukai.org/court-report/'+card;
 for(const tag of ['og:image','twitter:image']){
   assert.ok(html.includes(tag+'" content="'+url+'"'));
   assert.ok(html.includes(tag+':alt" content="The Court Report'));
 }
 assert.ok(html.includes('name="twitter:card" content="summary_large_image"'));
 assert.ok(html.includes('href="https://kapukai.org/join/"'));
 assert.ok(html.includes('href="/court-report/channel/mark.svg?v=k1"'));
 assert.ok(icon.includes('aria-label="Kapukai K"'));
 const mark=icon.match(/<path fill="#f1ca86" d="[^"]+"\/>/)[0];
 assert.ok(html.includes(mark));
 const jpg=file(card);
 assert.equal(jpg.readUInt16BE(0),0xffd8);
 const frame=jpg.indexOf(Buffer.from([0xff,0xc0]));
 assert.ok(frame>0);
 assert.deepEqual([jpg.readUInt16BE(frame+7),jpg.readUInt16BE(frame+5)],[1200,630]);
 const {files}=JSON.parse(read(new URL('../release-manifest.json',import.meta.url)));
 assert.deepEqual(Object.keys(files).sort(),[...paths].sort());
 for (const name of paths) assert.equal(digest(file(name)),files[name],name);
});
