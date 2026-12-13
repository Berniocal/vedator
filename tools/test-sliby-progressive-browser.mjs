import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {gzipSync} from 'node:zlib';
import puppeteer from 'puppeteer-core';
import {cardIndex} from './prepare-production-sliby.cjs';

const root=process.cwd();
const archive=JSON.parse(fs.readFileSync('sliby/audit-archive.json','utf8'));
const auto=JSON.parse(fs.readFileSync('sliby/admin/catalog.json','utf8'));
const smallHtml=fs.readFileSync('sliby/index.html','utf8');
const small=JSON.parse(smallHtml.match(/<script[^>]+id="audit-data"[^>]*>([\s\S]*?)<\/script>/)[1]);
assert.deepEqual(small.findings,archive.findings.map(cardIndex),'Rendered data must be identical to its full backing records');
assert(archive.readingProgress.files.length>250,'Export lost the audit history');
assert(archive.findings.some(row=>row.stav==='Budoucí slib'&&row.adminNote),'The automatic status overrode manual decisions');
const future=archive.findings.find(row=>row.stav==='Budoucí slib'&&auto.findings.find(x=>x.index===row.index)?.stav!=='Budoucí slib');
assert(future&&auto.findings.some(row=>row.index===future.index&&row.stav==='Nesplněno'),'Admin must show true automatic status');
assert(!small.readingProgress&&!small.findings.some(row=>Object.hasOwn(row,'targets')),'Export-only payload leaked into initial HTML');
assert(gzipSync(smallHtml).length<450000,'First-load package got too large');

const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
let fullGate=null,release,archiveRequests=0,reportNavigations=0,failArchiveOnce=false;
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),pathname=url.pathname;
  if(pathname==='/sw.js')return res.writeHead(404).end();
  if(pathname==='/sliby/'||pathname==='/sliby/index.html')reportNavigations++;
  if(pathname==='/sliby/audit-archive.json'){
    archiveRequests++;
    if(fullGate)await fullGate;
    if(failArchiveOnce){failArchiveOnce=false;return res.writeHead(503).end('Simulated archive failure')}
  }
  const rel=pathname.endsWith('/')?pathname+'index.html':pathname;
  const file=path.resolve(root,'.'+rel);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
  fs.createReadStream(file).pipe(res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const executablePath=[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser'].filter(Boolean).find(fs.existsSync);
assert(executablePath,'Chrome must be available');
const browser=await puppeteer.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const errors=[];
const hold=()=>{fullGate=new Promise(r=>{release=r})};
const unblock=()=>{release?.();fullGate=null};
const cards='#cards article.finding';
const count=ctx=>ctx.$$eval(cards,n=>n.length);
const anchor=rows=>rows.map(row=>Number(row.dataset.candidate));
async function start(width,manual=true){
  const ctx=await browser.createBrowserContext(),page=await ctx.newPage();
  page.on('pageerror',err=>errors.push(String(err)));
  await page.setViewport({width,height:width<500?844:900,isMobile:width<500,hasTouch:width<500});
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request',req=>req.url().startsWith(base+'/')?req.continue():req.abort());
  await page.evaluateOnNewDocument(manual=>{
    if(manual)delete window.IntersectionObserver;
    const make=URL.createObjectURL;
    URL.createObjectURL=function(blob){
      if(blob.type.startsWith('application/json'))blob.text().then(text=>{window.testExport=JSON.parse(text)});
      return make.call(this,blob);
    };
    const click=HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click=function(){if(!this.download)click.call(this)};
  },manual);
  return {ctx,page};
}
let scene=0;
try{
  {
    hold();const calls=archiveRequests;
    const {ctx,page}=await start(390);
    await page.goto(base+'/sliby/',{waitUntil:'domcontentloaded'});
    await page.waitForSelector(cards);
    assert.equal(await count(page),20);
    const expected=archive.findings.filter(r=>r.section===archive.sections.default).slice(0,20).map(r=>r.candidate);
    assert.deepEqual(await page.$$eval(cards,anchor),expected);
    const first=await page.evaluate(selector=>{
      const all=[...document.querySelectorAll(selector)],c=all[0];
      c.querySelector('.topic-toggle').click();
      scrollTo({top:c.offsetTop+50,behavior:'instant'});
      const button=c.querySelector('.topic-toggle');button.focus({preventScroll:true});
      window.testCards=all;window.testFocus=button;window.testY=scrollY;
      return {text:c.querySelector('.explanation').textContent,open:button.getAttribute('aria-expanded')};
    },cards);
    assert.equal(first.text,archive.findings.find(r=>r.candidate===expected[0]).vysvetleni);
    assert.equal(first.open,'true');
    await page.waitForFunction(()=>document.querySelectorAll('#cards article.finding').length===20);
    assert.equal(await page.evaluate(()=>window.testExport),undefined);
    unblock();
    await page.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('audit-archive.json')&&r.responseEnd));
    const result=await page.evaluate(selector=>{
      const current=[...document.querySelectorAll(selector)];
      return {same:window.testCards.every((n,i)=>n===current[i]),focus:document.activeElement===window.testFocus,
        delta:scrollY-window.testY,open:current[0].querySelector('.topic-toggle').getAttribute('aria-expanded')};
    },cards);
    assert.deepEqual(result,{same:true,focus:true,delta:0,open:'true'});
    await page.$eval('#export-json',button=>button.click());
    await page.waitForFunction(()=>window.testExport);
    assert.equal(archiveRequests-calls,1,'Export did not reuse the scheduled archive request');
    const saved=await page.evaluate(()=>({count:window.testExport.findings.length,
      full:window.testExport.findings.some(row=>Array.isArray(row.targets)&&row.targets.length)}));
    assert.deepEqual(saved,{count:archive.findings.length,full:true});
    await page.$eval('.promise-more',button=>button.click());
    assert.equal(await count(page),40);
    assert(await page.evaluate(selector=>window.testCards.every((n,i)=>n===document.querySelectorAll(selector)[i]),cards));
    const later=archive.findings.filter(r=>r.section===archive.sections.default).at(-3);
    await page.$eval('#q',(input,q)=>{input.value=q;input.dispatchEvent(new Event('input',{bubbles:true}))},later.tema);
    assert((await page.$$eval(cards,anchor)).includes(later.candidate),'Search missed an episode outside the first batch');
    await ctx.close();scene++;
  }
  {
    const {ctx,page}=await start(1280);
    hold();const reports=reportNavigations;
    await page.goto(base+'/',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.documentElement.dataset.vedatorV2Ready==='1');
    assert.equal(reportNavigations-reports,0,'Opening the episode list must not transfer Sliby');
    await page.click('.tab-v2[data-view="sliby"]');
    await page.waitForFunction(()=>document.querySelector('#sliby-frame-v2')?.dataset.slibyReady==='true');
    const frame=await (await page.$('#sliby-frame-v2')).contentFrame();
    assert.equal(await count(frame),20);
    assert.equal(reportNavigations-reports,1,'Iframe HTML loaded more than once');
    assert(await frame.$('#vedator-sliby-order'),'Missing sorting in integrated view');
    const newest=await frame.$$eval(cards,anchor);
    await frame.select('#vedator-sliby-order','oldest');
    const oldest=await frame.$$eval(cards,anchor);
    assert.notDeepEqual(oldest,newest);
    await frame.$eval(cards+' .topic-toggle',button=>button.click());
    await frame.evaluate(selector=>{window.testCards=[...document.querySelectorAll(selector)];},cards);
    unblock();
    await frame.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('audit-archive.json')&&r.responseEnd));
    assert.deepEqual(await frame.$$eval(cards,anchor),oldest);
    assert(await frame.evaluate(selector=>window.testCards.every((n,i)=>n===document.querySelectorAll(selector)[i])&&
      window.testCards[0].querySelector('.topic-toggle').getAttribute('aria-expanded')==='true',cards));
    await frame.$eval('.promise-more',button=>button.click());
    assert.equal(await count(frame),40);
    assert.equal(reportNavigations-reports,1,'Background archive replaced the iframe');
    await ctx.close();scene++;
  }
  {
    hold();const {ctx,page}=await start(390);
    await page.goto(base+'/sliby/',{waitUntil:'domcontentloaded'});
    await page.waitForSelector(cards);
    failArchiveOnce=true;unblock();
    await page.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('audit-archive.json')&&r.responseEnd));
    assert.equal(await count(page),20);
    await page.$eval('.promise-more',button=>button.click());
    assert.equal(await count(page),40,'Cards should still work even when archive download fails');
    await page.$eval('#export-json',button=>button.click());
    await page.waitForFunction(()=>window.testExport);
    await page.goto(base+'/sliby/admin/',{waitUntil:'domcontentloaded'});
    const admin=await page.evaluate(async index=>{const rows=await readReport();return rows.find(r=>r.index===index).stav},future.index);
    assert.equal(admin,'Nesplněno','Admin catalog lost the automatic value');
    await ctx.close();scene++;
  }
  {
    const {ctx,page}=await start(390,false);
    await page.goto(base+'/sliby/',{waitUntil:'domcontentloaded'});
    await page.waitForSelector(cards);
    assert.equal(await count(page),20);
    const first20=await page.$$eval(cards,anchor);
    await page.$eval('.promise-more',button=>button.scrollIntoView({block:'end',behavior:'instant'}));
    await page.waitForFunction(()=>document.querySelectorAll('#cards article.finding').length>=40);
    assert.deepEqual((await page.$$eval(cards,anchor)).slice(0,20),first20);
    await ctx.close();scene++;
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({scenes:scene,firstVisible:20,records:archive.findings.length,bytesGzip:gzipSync(smallHtml).length,
    completeExport:true,noReloadOrCardReplace:true,embeddedOneRequest:true,olderSearch:true,admin:true}));
}finally{unblock();await browser.close();await new Promise(r=>server.close(r))}
