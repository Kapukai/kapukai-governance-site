import {test} from 'node:test'
import {strict as a} from 'node:assert'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
const read=p=>fs.readFileSync(p,'utf8')
const names=['','evidence/','rules/','remedies/','correspondence/','repair/']
const root='public'
for (const prefix of [root,...(fs.existsSync('branded/pilot/index.html')?['branded']:[])]){
 const base=prefix==='public'?'https://kapukai-assurance-pilot.vercel.app':'https://kapukai.org'
 for(const suffix of names){
  test(prefix+' /pilot/'+suffix+' self-contained HTML, links, warnings and sharing',()=>{
   const path='/pilot/'+suffix,html=read(prefix+path+'index.html')
   a.match(html,/prototype|Experimental guide/i)
   a.match(html,/fictional|invented/i)
   a.match(html,/sensitive|private information/i)
   a.match(html,/form-action 'none'/);a.match(html,/base-uri 'none'/)
   a(!/<(script|img|iframe)[^>]+src="https?:/.test(html))
   a(!/\/authority\/|\/sealed\/|\?mode=legislative|\.mjs\b/.test(html))
   a(html.includes('rel="canonical" href="'+base+path+'"'))
   a(html.includes('property="og:url" content="'+base+path+'"'))
   a(html.includes('name="twitter:card" content="summary_large_image"'))
   a(html.includes('name="twitter:image:alt"'))
   const image=html.match(/property="og:image" content="([^"]+)"/)[1]
   a(image.startsWith(base+'/pilot/share/'))
   a(html.includes('name="twitter:image" content="'+image+'"'))
   a(fs.statSync(prefix+new URL(image).pathname).size>10000)
   a(html.includes('/pilot/favicon.ico'));a(html.includes('/pilot/apple-touch-icon.png'))
   for(const [,link] of html.matchAll(/(?:href|src)="([^"]+)"/g)){
    const resolved=new URL(link,base+path)
    if(resolved.origin!==base||!resolved.pathname.startsWith('/pilot/'))continue
    const f=prefix+resolved.pathname+(resolved.pathname.endsWith('/')?'index.html':'')
    a(fs.existsSync(f),link+' in '+path)
    if(resolved.hash&&resolved.pathname===path)a(html.includes('id="'+resolved.hash.slice(1)+'"'),link)
   }
  })
 }
 test(prefix+' independent acceptance, draft and disabled controls',()=>{
   const html=read(prefix+'/pilot/evidence/index.html')
   a.match(html,/I’m 18 or older.*fictional records only/)
   for(const control of ['choose','demo','paste','learnGrant','learnRevoke'])a(new RegExp('id="'+control+'"[^>]*disabled').test(html),control)
   a(html.includes('Try the $850 sample'));a(html.includes('Add sample receipt'))
   a(!/<form |<iframe|name="email"|action="https:/i.test(html))
   const policies=read(prefix+'/pilot/evidence/matrix-consent.js')
   for(const flag of ['realData','cloudAI','persistentEvidence','billing','researchIngestion','legalApproved','founderApproved'])a(policies.includes(flag+':false'))
   for(const f of ['terms','privacy','contribution']){
    a(policies.includes(createHash('sha256').update(fs.readFileSync(prefix+'/pilot/evidence/matrix-'+f+'.txt')).digest('hex')))
   }
   const mail=read(prefix+'/pilot/civic/mail.js')
   a(mail.includes("fetch('/pilot/civic/"));a(!/POST|\/send|Authorization|supabase/.test(mail))
 })
 test(prefix+' no private files, no remote scripts or broken imports',()=>{
   for(const f of fs.readdirSync(prefix+'/pilot',{recursive:true})){
    a(!/authority|sealed|\.env|\.mjs$|node_modules|^studio|server\//.test(f))
    if(!/\.(css|js)$/.test(f)||f.includes('.min.')||f.includes('tesseract-core'))continue
    const code=read(prefix+'/pilot/'+f)
    for(const [,x] of code.matchAll(/(?:from\s*|import\s*\(?\s*|new URL\(\s*)["'](\.{1,2}\/[^"']+\.js)["']/g))
      a(fs.existsSync(prefix+new URL(x,base+'/pilot/'+f).pathname),x+' in '+f)
    for(const [,x] of code.matchAll(/url\(['"]?(\/[^"')]+)['"]?\)/g))a(fs.existsSync(prefix+x),x)
   }
 })
}
