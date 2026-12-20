import c from '@sparticuz/chromium';
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const server=createServer((req,res)=>{
 const pathname=req.url.split('/').pop()||'index.html';
 if(!['app.js','index.html','style.css'].includes(pathname)){res.writeHead(404);res.end();return}
 res.setHeader('Content-Type',{'app.js':'text/javascript','index.html':'text/html','style.css':'text/css'}[pathname]);
 res.end(readFileSync(new URL('../../public/join/zoom/'+pathname,import.meta.url)));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({args:c.args,executablePath:await c.executablePath()});
try{
 const page=await browser.newPage(); const errors=[],requests=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**/*',async route=>{
  if(!route.request().url().endsWith('/functions/v1/kapukai-zoom-signup'))return route.abort();
  requests.push(route.request().postDataJSON());
  return route.fulfill({status:requests.length===1?503:202,json:{ok:true,code:'REQUEST_RECEIVED'},headers:{'access-control-allow-origin':'*'}});
 });
 await page.goto('http://127.0.0.1:'+server.address().port+'/join/zoom/');
 for(const [width,height] of [[1440,1050],[375,800],[320,780]]){
  await page.setViewportSize({width,height});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(process.env.SHOTS)await page.screenshot({path:'shot'+width+'.png',fullPage:true});
 }
 assert.equal(await page.locator('input:checked').count(),0);
 await page.fill('#email','fixture@example.invalid');await page.check('#adult');
 await page.click('#send');await page.getByText('Select at least one interest.').waitFor();
 await page.check('#classes');await page.click('#send');await page.getByText(/Choose at least one Zoom/).waitFor();
 await page.check('input[value=weekly]');await page.check('input[value=popup]');
 await page.check('#tester');await page.check('input[value=timeline]');await page.uncheck('#tester');
 await page.check('#brief');await page.selectOption('#cadence','every_other_week');
 await page.waitForTimeout(1300);await page.click('#send');await page.getByText(/couldn’t verify/).waitFor({timeout:3500});
 await page.click('#send');await page.getByText(/Request received/).waitFor({timeout:3500});
 assert.equal(requests.length,2);assert.equal(requests[0].request_id,requests[1].request_id);
 assert.deepEqual(requests[1].zoom_slots,['weekly','popup']);
 assert.deepEqual(requests[1].tool_interests,[]);assert.equal(requests[1].newsletter_cadence,'every_other_week');
 assert.ok(await page.isDisabled('#send'));assert.deepEqual(errors,[]);
 console.log('PASS 1440/375/320 layout, blank state, validation, hidden tool, retry ID, double-submit guard. Simulated network only.');
}finally{await browser.close();server.close();}
