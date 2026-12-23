import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import puppeteer from 'puppeteer-core';

const root=process.cwd();
assert(fs.existsSync('sliby/audit-archive.json'),'Test the prepared production report');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
// Real, seekable silent PCM; no external podcast/CDN is required by this UI test.
const sampleRate=8000,duration=7200,bodyBytes=sampleRate*duration,header=Buffer.alloc(44);
header.write('RIFF',0);header.writeUInt32LE(36+bodyBytes,4);header.write('WAVEfmt ',8);
header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);
header.writeUInt32LE(sampleRate,24);header.writeUInt32LE(sampleRate,28);
header.writeUInt16LE(1,32);header.writeUInt16LE(8,34);header.write('data',36);header.writeUInt32LE(bodyBytes,40);
const size=44+bodyBytes;
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'),n=url.pathname;
 if(n==='/sw.js')return res.writeHead(404).end();
 if(n==='/fixture.wav'){
   const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/),start=range?Number(range[1]):0,end=range&&range[2]?Math.min(size-1,Number(range[2])):size-1;
   if(start>=size||end<start)return res.writeHead(416,{'Content-Range':'bytes */'+size}).end();
   res.writeHead(range?206:200,{'Content-Type':'audio/wav','Accept-Ranges':'bytes','Content-Length':end-start+1,...(range?{'Content-Range':`bytes ${start}-${end}/${size}`}:{})});
   if(req.method==='HEAD')return res.end();
   const b=Buffer.alloc(end-start+1,128);if(start<44)header.copy(b,0,start,Math.min(44,end+1));return res.end(b);
 }
 const file=path.resolve(root,'.'+(n.endsWith('/')?n+'index.html':n));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
 res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
 fs.createReadStream(file).pipe(res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const executablePath=[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser'].filter(Boolean).find(fs.existsSync);
assert(executablePath);
const browser=await puppeteer.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
const errors=[];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function exercise(w,h,embedded){
 const context=await browser.createBrowserContext(),page=await context.newPage();
 page.on('pageerror',err=>errors.push(String(err)));
 await page.setViewport({width:w,height:h,isMobile:w<500,hasTouch:w<500});
 await page.setBypassServiceWorker(true);await page.setRequestInterception(true);
 page.on('request',req=>{
  if(req.url().startsWith(base+'/')||req.url().startsWith('blob:')||req.url().startsWith('data:'))return req.continue();
  if(req.resourceType()==='media'||/\.mp3(?:\?|#|$)/i.test(req.url()))return req.respond({status:302,headers:{location:base+'/fixture.wav'}});
  return req.abort();
 });
 await page.goto(base+(embedded?'/':'/sliby/'),{waitUntil:'domcontentloaded'});
 let frame=page;
 if(embedded){
  await page.waitForFunction(()=>document.documentElement.dataset.vedatorV2Ready==='1');
  await page.click('.tab-v2[data-view="sliby"]');
  await page.waitForFunction(()=>document.querySelector('#sliby-frame-v2')?.dataset.slibyReady==='true');
  frame=await (await page.$('#sliby-frame-v2')).contentFrame();
 }
 const card='#cards article.finding:first-child',link=card+' .episode-mentions a.time';
 await frame.waitForSelector(card);await frame.click(card+' .topic-toggle');await frame.waitForSelector(link,{visible:true});
 const clickTimestamp=async()=>{await frame.$eval(link,a=>a.scrollIntoView({block:'center',behavior:'instant'}));await frame.click(link)};
 const started=()=>frame.waitForFunction(()=>{const a=document.querySelector('#audio');return !a.paused&&a.readyState>=2});
 const stopped=()=>frame.waitForFunction(()=>document.querySelector('#audio').paused&&document.querySelector('#audio-panel').hidden);
 const checkControls=async()=>{
  if(embedded)assert(await page.evaluate(()=>document.querySelector('#sliby-frame-v2').getBoundingClientRect().bottom<=innerHeight+1),'Iframe playback panel is outside the viewport');
  const visible=await frame.evaluate(()=>{const b=document.querySelector('#audio-close'),rect=b.getBoundingClientRect();return rect.top>=0&&rect.bottom<=innerHeight+1&&document.elementFromPoint((rect.left+rect.right)/2,(rect.top+rect.bottom)/2)===b});
  assert(visible,'Stop button is not visible/clickable');
 };
 await clickTimestamp();await started();await checkControls();
 assert((await frame.$eval(link,a=>a.textContent)).startsWith('■'));
 await clickTimestamp();await stopped();
 const t=await frame.$eval('#audio',a=>a.currentTime);await delay(200);
 assert.equal(await frame.$eval('#audio',a=>a.currentTime),t,'Audio continues after stopping');
 assert((await frame.$eval(link,a=>a.textContent)).startsWith('▶'));
 await clickTimestamp();await started();await checkControls();
 await frame.click('#audio-close');await stopped();
 if(embedded){
  await clickTimestamp();await started();await page.click('.tab-v2[data-view="episodes"]');await stopped();
 }
 await context.close();
 console.log('PASS Sliby playback',w,h,embedded?'embedded':'standalone');
}
try{
 await exercise(1280,720,true);
 await exercise(1366,768,true);
 await exercise(390,844,true);
 await exercise(1280,720,false);
 assert.deepEqual(errors,[]);
}finally{await browser.close();await new Promise(r=>server.close(r))}
