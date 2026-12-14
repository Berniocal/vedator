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
const audioUrl='https://example.test/vedator-regression.wav';
function wav(){
  const sampleRate=8000,length=sampleRate*25*2,b=Buffer.alloc(44+length);
  b.write('RIFF',0);b.writeUInt32LE(length+36,4);b.write('WAVEfmt ',8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(sampleRate,24);b.writeUInt32LE(sampleRate*2,28);
  b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(length,40);
  return b;
}
const sample=wav();
function build(data){
  const first=buildStartCatalog(data),json=JSON.stringify(first);
  const hash=crypto.createHash('sha256').update(json).digest('hex').slice(0,12);
  return {first,hash,start:gzipSync(json),full:gzipSync(JSON.stringify(data)),
    html:production.replace(/content-v2-start\.json\?v=[0-9a-f]{12}/,'content-v2-start.json?v='+hash)
      .replace(/data-episodes="[0-9,]+"/,'data-episodes="'+first.episodes.map(e=>e.number).join(',')+'"')};
}
let release=build({...archive,episodes:archive.episodes.map(e=>e.number===newest.number?{...e,enclosure:audioUrl}:e)});
const incoming={...newest,number:9899,id:'local-release-only',date:'2090-01-02T00:00:00.000Z',
  title:'Nový zkušební díl',i18n:{cs:{title:'Nový zkušební díl'},sk:{title:'Nová skúšobná epizóda'}},enclosure:audioUrl,references:[]};
const next=build({...archive,episodes:[...archive.episodes,incoming]});
const counts=new Map();
let hold=null,releaseHold;
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),mount='/vedator/',name=url.pathname.slice(mount.length);
  const snapshot=release;
  counts.set(name,(counts.get(name)||0)+1);
  function reply(status,body,type='text/plain',headers={}){
    res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store',...headers}).end(body);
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
    if(req.url()===audioUrl)return req.respond({status:200,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'},body:sample});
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
  await page.$eval(cards,node=>node.querySelector('.play').click());
  await page.waitForFunction(()=>document.querySelector('#audio-v2').currentTime>.18);
  const grip='#player-grip-v2',speaker='#player-expand-v2',dock='#player-bottom-grip-v2',arrow='#player-close-v2';
  await page.$eval(grip,button=>{
    const shell=button.parentElement.getBoundingClientRect(),tab=button.getBoundingClientRect();
    const inner=document.querySelector('#player-v2 .player-inner').getBoundingClientRect();
    if(getComputedStyle(button).position!=='absolute'||tab.top>=shell.top||Math.abs(tab.left+tab.width/2-innerWidth/2)>1||Math.abs(inner.top-shell.top)>1)
      throw new Error('Raised top grip must be centered and take no layout space');
  });
  const position=sel=>page.$eval(sel,node=>{const r=node.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}});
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
  await page.tap(arrow);await page.waitForSelector(dock,{visible:true});
  assert(await page.$eval('#audio-v2',el=>!el.paused&&el.hasAttribute('src')),'The down arrow must only collapse the player');
  await page.tap(speaker);await page.waitForSelector(grip,{visible:true});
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
  console.log('Verified new release, no bulk caption downloads or repaint, offline reopen, and real playback during touch collapse and expansion.');
  await ctx.close();
}finally{releaseHold?.();await browser.close();await new Promise(resolve=>server.close(resolve))}
