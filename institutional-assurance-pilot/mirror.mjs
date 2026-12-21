import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
const root=new URL('./',import.meta.url).pathname
const target=path.resolve(root,'branded')
for(const f of JSON.parse(fs.readFileSync(path.join(root,'branded.json'),'utf8'))){
 assert(/^pilot\/[a-z0-9._/-]+$/i.test(f.file)&&!f.file.includes('..'))
 const src=path.join(root,'public',f.file)
 let buf=fs.readFileSync(src)
 if(f.file.endsWith('.html'))buf=Buffer.from(buf.toString().replaceAll('https://kapukai-assurance-pilot.vercel.app/pilot/','https://kapukai.org/pilot/'))
 assert.equal(createHash('sha256').update(buf).digest('hex'),f.sha256,f.file)
 const dest=path.join(target,f.file)
 fs.mkdirSync(path.dirname(dest),{recursive:true})
 fs.writeFileSync(dest,buf)
}
console.log('Branded copy reproduced from the checked Vercel build.')
