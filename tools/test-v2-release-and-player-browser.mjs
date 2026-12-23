import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import puppeteer from 'puppeteer-core';
import {buildStartCatalog} from './build-start-catalog.mjs';

const root=process.cwd();
const production=fs.readFileSync('index.html','utf8');
const archive=JSON.parse(fs.readFileSync('content-v2.json','utf8'));
const newest=JSON.parse(fs.readFileSync('content-v2-start.json','utf8')).episodes[0];
const samplePath='__test-player-audio.mp3';
let audioUrl;
// One complete silent MP3 frame (32 kHz, mono, 32 kb/s, reservoir off).
// The encoder produced this same 144-byte frame throughout the 25-second fixture.
const silentFrame=Buffer.from('//sYxAADwAABpAAAACAAADSAAAAETEFNRTMuMTAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','base64');
assert.equal(silentFrame.length,144);
const sample=Buffer.concat(Array(696).fill(silentFrame));
function build(data){
  const first=buildStartCatalog(data),json=JSON.stringify(first);
  const hash=crypto.createHash('sha256').update(json).digest('hex').slice(0,12);
  return {first,hash,start:gzipSync(json),full:gzipSync(JSON.stringify(data)),
    html:production.replace(/content-v2-start\.json\?v=[0-9a-f]{12}/,'content-v2-start.json?v='+hash)
      .replace(/data-episodes="[0-9,]+"/,'data-episodes="'+first.episodes.map(e=>e.number).join(',')+'"')};
}
let release,next;
const counts=new Map();
let hold=null,releaseHold;
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),mount='/vedator/',name=url.pathname.slice(mount.length);
  const snapshot=release;
  counts.set(name,(counts.get(name)||0)+1);
  function reply(status,body,type='text/plain',headers={}){
    res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store',...headers}).end(body);
  }
  // Serve bytes through the test server rather than a synthetic intercepted response.
  // Serve a real same-origin, seekable MP3 for both page and worker requests.
  if(name===samplePath){
    const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
    const from=range?Number(range[1]):0,to=range&&range[2]?Math.min(sample.length-1,Number(range[2])):sample.length-1;
    if(from>to)return reply(416,'','audio/mpeg',{'Content-Range':'bytes */'+sample.length});
    return reply(range?206:200,req.method==='HEAD'?'':sample.subarray(from,to+1),'audio/mpeg',
      {'Accept-Ranges':'bytes','Content-Length':String(to-from+1),...(range?{'Content-Range':'bytes '+from+'-'+to+'/'+sample.length}:{})});
  }
  if(name===''||name==='index.html')return reply(200,snapshot.html,'text/html; charset=utf-8');
  if(name==='content-v2-start.json'){
    assert.equal(url.search,'?v='+snapshot.hash);
    return reply(200,snapshot.start,'application/json',{'Content-Encoding':'gzip'});
  }
  if(name==='content-v2.json'){
    if(hold)await hold;
    return reply(200,snapshot.full,'application/json',{'Content-Encoding':'gzip'});
  }
  const file=path.resolve(root,name);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return reply(404,'Not found');
  reply(200,fs.readFileSync(file),file.endsWith('.js')?'text/javascript':file.endsWith('.json')?'application/json':'application/octet-stream');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port+'/vedator/';
audioUrl=base+samplePath;
release=build({...archive,episodes:archive.episodes.map(e=>e.number===newest.number?{...e,enclosure:audioUrl,audioFile:undefined}:e)});
const incoming={...newest,number:9899,id:'local-release-only',date:'2090-01-02T00:00:00.000Z',
  title:'Nový zkušební díl',i18n:{cs:{title:'Nový zkušební díl'},sk:{title:'Nová skúšobná epizóda'}},enclosure:audioUrl,audioFile:undefined,references:[]};
next=build({...archive,episodes:[...archive.episodes,incoming]});
const executablePath=[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium'].filter(Boolean).find(fs.existsSync);
assert(executablePath);
const browser=await puppeteer.launch({headless:true,executablePath,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
const errors=[];
const ready=page=>page.waitForFunction(()=>document.documentElement.dataset.vedatorV2Ready==='1');
const cards='#episodes-v2 article.episode-card-v2';
const init=(ctx,width)=>ctx.newPage().then(async page=>{
  await page.setViewport({width,height:844,isMobile:width<500,hasTouch:true});
  page.on('pageerror',err=>errors.push(String(err)));
  await page.setRequestInterception(true);
  page.on('request',req=>{
    if(req.url().startsWith(base))return req.continue();
    return req.abort();
  });
  return page;
});
try{
  const ctx=await browser.createBrowserContext(),page=await init(ctx,360);
  await page.goto(base,{waitUntil:'domcontentloaded'});await ready(page);
  await page.evaluate(async()=>{await navigator.serviceWorker.ready});
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
  await page.waitForFunction(async()=>Boolean(await (await caches.open('vedator-v3-data-v1')).match('./content-v2.json')));
  const worker=await page.evaluate(()=>navigator.serviceWorker.controller.scriptURL);
  // A chapter button may precede the episode action inside a card.
  // The short fixture must start at zero, not at a chapter timestamp.
  await page.$eval(cards,node=>node.querySelector('.actions .play[data-seconds=""]').click());
  await page.waitForFunction(()=>{const a=document.querySelector('#audio-v2');return !a.paused&&!a.ended&&a.currentTime>.18&&a.currentTime<5});
  assert((counts.get(samplePath)||0)>0,'The player did not request the fixture MP3');
  const grip='#player-grip-v2',speaker='#player-expand-v2',dock='#player-bottom-grip-v2',arrow='#player-close-v2';
  await page.$eval(grip,button=>{
    const shell=button.parentElement.getBoundingClientRect(),tab=button.getBoundingClientRect();
    const inner=document.querySelector('#player-v2 .player-inner').getBoundingClientRect();
    if(getComputedStyle(button).position!=='absolute'||tab.top>=shell.top||Math.abs(tab.left+tab.width/2-innerWidth/2)>1||Math.abs(inner.top-shell.top)>1)
      throw new Error('Raised top grip must be centered and take no layout space');
  });
  const position=async selector=>{
    // A visible player control may still be moving after the CSS transition.
    // Wait for its center to stay stationary and hit-testable before real touch input.
    await page.evaluate(()=>{delete window.releaseTestPosition});
    const result=await page.waitForFunction(sel=>{
      const node=document.querySelector(sel);
      if(!node)return false;
      const r=node.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
      if(!r.width||!r.height||!node.contains(document.elementFromPoint(x,y))){
        delete window.releaseTestPosition;return false;
      }
      const previous=window.releaseTestPosition,now=performance.now();
      if(!previous||Math.abs(x-previous.x)>.25||Math.abs(y-previous.y)>.25){
        window.releaseTestPosition={x,y,at:now};return false;
      }
      return now-previous.at>=180&&{x,y};
    },{timeout:5000},selector);
    try{return await result.jsonValue()}finally{await result.dispose()}
  };
  // Keep the gesture assertions on real touch input. Exercise the independent
  // fallback buttons with a real mouse click: Chromium can deliver touchend
  // without synthesizing click after a drag moved the panel under the pointer.
  const click=async selector=>{const point=await position(selector);await page.mouse.click(point.x,point.y)};
  const swipe=async(sel,distance)=>{
    const point=await position(sel);
    const touch=await page.touchscreen.touchStart(point.x,point.y);
    await touch.move(point.x,point.y+distance/2);
    await touch.move(point.x,point.y+distance);
    await touch.end();
  };
  await swipe(grip,15);
  assert(await page.$eval('#player-v2',el=>!el.classList.contains('player-collapsed-v2')),'Short brushes must not close the panel');
  const start=await page.$eval('#audio-v2',el=>el.currentTime);
  await swipe(grip,70);
  await page.waitForSelector(speaker,{visible:true});
  await page.waitForFunction(t=>{const a=document.querySelector('#audio-v2');return !a.paused&&a.currentTime>t+.1},{timeout:4000},start);
  assert.equal(await page.$eval(speaker,n=>n.textContent),'🔊');
  await page.waitForSelector(dock,{visible:true});
  const placement=await page.evaluate((tab,icon)=>{
    const a=document.querySelector(tab),b=document.querySelector(icon),r=a.getBoundingClientRect(),s=b.getBoundingClientRect();
    return {centered:Math.abs(r.left+r.width/2-innerWidth/2)<1,edge:Math.abs(r.bottom-innerHeight)<1,
      separate:r.right<s.left,round:getComputedStyle(b).borderRadius==='50%',plain:getComputedStyle(b,'::before').content==='none',
      gray:getComputedStyle(a,'::after').backgroundColor};
  },dock,speaker);
  assert.deepEqual(placement,{centered:true,edge:true,separate:true,round:true,plain:true,gray:'rgb(129, 131, 140)'});
  await swipe(dock,-70);await page.waitForSelector(grip,{visible:true});
  assert.equal(await page.$eval('#audio-v2',el=>el.paused),false);
  assert.equal(await page.$eval(arrow,el=>el.textContent),'↓');
  await click(arrow);await page.waitForSelector(dock,{visible:true});
  assert(await page.$eval('#audio-v2',el=>!el.paused&&el.hasAttribute('src')),'The down arrow must only collapse the player');
  await click(speaker);await page.waitForSelector(grip,{visible:true});
  assert(await page.$eval(dock,el=>el.hidden),'Gentle tappable speaker remains separate from the bottom grip');

  const archiveBefore=counts.get('content-v2.json');
  const captionBefore=[...counts].filter(([key])=>key.startsWith('captions/')).reduce((n,[,v])=>n+v,0);
  release=next;hold=new Promise(resolve=>{releaseHold=resolve});
  const after=await init(ctx,390);
  await after.goto(base,{waitUntil:'domcontentloaded'});
  await after.waitForSelector(cards+'[data-episode="9899"]');
  assert.equal(await after.$$eval(cards,n=>n.length),20);
  assert.equal(await after.evaluate(()=>document.documentElement.dataset.vedatorV2Ready),undefined);
  await after.$eval(cards,node=>window.firstReleasedCard=node);
  assert.equal(await after.evaluate(()=>navigator.serviceWorker.controller.scriptURL),worker);
  await after.evaluate(async()=>{await (await navigator.serviceWorker.getRegistration()).update()});
  assert.equal([...counts].filter(([key])=>key.startsWith('captions/')).reduce((n,[,v])=>n+v,0),captionBefore,'Update requested old caption data');
  assert((counts.get('content-v2.json')||0)<=archiveBefore+1,'Update installed a second archive download');
  releaseHold();hold=null;await ready(after);
  assert(await after.$eval(cards,node=>window.firstReleasedCard===node));
  await after.waitForFunction(async()=>{const r=await (await caches.open('vedator-v3-data-v1')).match('./content-v2.json');return (await r?.json())?.episodes.some(e=>e.number===9899)});
  await after.setOfflineMode(true);await after.reload({waitUntil:'domcontentloaded'});await ready(after);
  await after.waitForSelector(cards+'[data-episode="9899"]');
  await after.waitForSelector(dock,{visible:true});
  assert(await after.$eval('#audio-v2',n=>n.paused),'Offline reload restores the mini player without autoplay');
  assert.deepEqual(errors,[]);
  console.log('Verified new release, no bulk caption downloads or repaint, offline reopen, and real playback during touch gestures and button activation.');
  await ctx.close();
}finally{releaseHold?.();await browser.close();await new Promise(resolve=>server.close(resolve))}
