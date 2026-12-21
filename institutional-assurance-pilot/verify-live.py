import concurrent.futures, hashlib, json,sys, pathlib,subprocess,datetime
root=sys.argv[1] if len(sys.argv)>1 else 'https://kapukai-assurance-pilot.vercel.app'
mode='branded' if root=='https://kapukai.org' else 'public'
if mode=='public': assert root=='https://kapukai-assurance-pilot.vercel.app' or root.endswith('.vercel.app')
files=json.load(open(mode+'.json'))
def hit(f):
 p=f['file'];url=root+'/'+(p[:-10] if p.endswith('index.html') else p)
 r=subprocess.run(['curl','-q','-sS','--max-time','22','--retry','1','-H','Authorization:','-H','Cookie:','-w','\n%{http_code} %{content_type}',url],capture_output=True)
 payload,code=r.stdout.rsplit(b'\n',1)
 code=code.decode(errors='replace')
 t={'js':'javascript','wasm':'application/wasm','html':'text/html','css':'text/css','png':'image/png','jpg':'image/jpeg','svg':'image/svg+xml','pdf':'application/pdf','json':'application/json'}.get(p.split('.')[-1],'')
 ok=code.startswith('200') and t in code and hashlib.sha256(payload).hexdigest()==f['sha256']
 return dict(path=p,match=ok,code=code,size=len(payload),digest=hashlib.sha256(payload).hexdigest())
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:results=list(pool.map(hit,[f for f in files if f['file']!='vercel.json']))
fail=[(x['path'],x['code'],x['size']) for x in results if not x['match']]
print(len(results),len(fail),'failures',fail[:12])
json.dump({'host':root,'checked':datetime.datetime.now(datetime.timezone.utc).isoformat(),'verified':len(results)-len(fail),'total':len(results),'data':results},open('verify-'+mode+'.json','w'),indent=2)
sys.exit(bool(fail))
