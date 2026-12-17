import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {gzipSync} from 'node:zlib';
import puppeteer from 'puppeteer-core';
import {buildStartCatalog} from './build-start-catalog.mjs';

const root=process.cwd();
const source=fs.readFileSync('content-v2.json');
const catalog=JSON.parse(source);
const preview=JSON.parse(fs.readFileSync('content-v2-start.json','utf8'));
const newest=[...catalog.episodes].sort((a,b)=>new Date(b.date)-new Date(a.date)||Number(b.number)-Number(a.number));
assert.equal(preview.episodes.length,20);
assert.deepEqual(preview.episodes,newest.slice(0,20));
assert.deepEqual(preview,buildStartCatalog(catalog));
const zipped={full:gzipSync(source),start:gzipSync(JSON.stringify(preview))};
assert(zipped.start.length<zipped.full.length/6,'Startup bundle is no longer substantially smaller');
const html=fs.readFileSync('index.html','utf8');
assert.match(html,/id="vedator-start-catalog"[^>]+content-v2-start\.json\?v=[0-9a-f]{12}/);
const files={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json'};
let fullGate=null,fullRequests=0,previewRequests=0,failArchiveOnce=false,failPreview=false,previewDelay=0;
const server=http.createServer(async(req,res)=>{
  const name=new URL(req.url,'http://127.0.0.1').pathname;
  const reply=(status,body,type='text/plain')=>res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store'}).end(body);
  if(name==='/sw.js')return reply(404,'Disabled in this archive test; online/offline cache is tested separately.');
  if(name==='/content-v2-start.json'){
    previewRequests++;
    if(previewDelay)await new Promise(resolve=>setTimeout(resolve,previewDelay));
    if(failPreview)return reply(503,'No startup data');
    return res.writeHead(200,{'Content-Type':'application/json','Content-Encoding':'gzip','Content-Length':zipped.start.length,'Cache-Control':'no-store'}).end(zipped.start);
  }
  if(name==='/content-v2.json'){
    fullRequests++;
    if(fullGate)await fullGate;
    if(failArchiveOnce){failArchiveOnce=false;return reply(503,'No full data yet')}
    return res.writeHead(200,{'Content-Type':'application/json','Content-Encoding':'gzip','Content-Length':zipped.full.length,'Cache-Control':'no-store'}).end(zipped.full);
  }
  const file=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return reply(404,'Not found');
  reply(200,fs.readFileSync(file),files[path.extname(file)]||'application/octet-stream');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const executablePath=[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser'].filter(Boolean).find(fs.existsSync);
assert(executablePath,'Chrome must be available');
const browser=await puppeteer.launch({headless:true,executablePath,args:['--no-sandbox','--disable-dev-shm-usage']});
const errors=[];
const ready=page=>page.waitForFunction(()=>document.documentElement.dataset.vedatorV2Ready==='1');
const cards='#episodes-v2 article.episode-card-v2';
const ids=page=>page.$$eval(cards,nodes=>nodes.map(node=>Number(node.dataset.episode)));
async function setup(width,language='cz'){
  const ctx=await browser.createBrowserContext();
  const page=await ctx.newPage();
  page.on('pageerror',error=>errors.push(String(error)));
  await page.setViewport({width,height:width<500?844:900,isMobile:width<500,hasTouch:width<500});
  await page.evaluateOnNewDocument(value=>localStorage.setItem('vedator-ui-language-v1',value),language);
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request',req=>req.url().startsWith(base+'/')?req.continue():req.abort());
  return {ctx,page};
}
let release;
const hold=()=>{fullGate=new Promise(resolve=>{release=resolve})};
const unblock=()=>{release?.();fullGate=null};
const timing=[];
try{
  // Episode 367 is the established chapter/link fixture. The newest feed item
  // need not have editor-authored chapters yet, but remains in the first-batch assertion.
  const chapterFixture=367;
  assert(newest.slice(0,20).some(e=>Number(e.number)===chapterFixture&&e.references?.some(ref=>ref.episode===352)), 'The known first-batch chapter fixture is absent');
  const chapterCard=cards+'[data-episode="'+chapterFixture+'"]';
  for(const [width,language] of [[390,'cz'],[1280,'sk']]){
    const {ctx,page}=await setup(width,language);
    hold();const afterRequests=fullRequests,afterPreview=previewRequests;
    await page.goto(base+'/',{waitUntil:'domcontentloaded'});
    await page.waitForSelector(cards);
    assert.deepEqual(await ids(page),newest.slice(0,20).map(e=>Number(e.number)));
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.vedatorV2Ready),undefined,'Full catalog did not actually wait');
    assert.equal(previewRequests-afterPreview,1,'Bootstrap preload was not reused');
    const before=await page.evaluate((selector,chapterSelector)=>{
      const root=document.querySelector('#episodes-v2'),card=root.querySelector(chapterSelector);
      card.querySelector('.episode-more-v2').click();
      const opened=root.querySelector(chapterSelector),details=opened.querySelector('details');
      if(!details)throw Error('Missing reviewed details for '+chapterSelector);
      details.open=true;scrollTo({top:Math.round(opened.offsetTop+90),behavior:'instant'});
      const button=opened.querySelector('.episode-more-v2');button.focus({preventScroll:true});
      const refs=[...opened.querySelectorAll('a[data-episode-reference]')].map(a=>a.dataset.episodeReference);
      window.testInitialCards=[...root.querySelectorAll(selector)];
      window.testInitialDetails=details;
      window.testChapterCard=opened;
      window.testInitialButton=button;
      window.testScroll=scrollY;
      return {t:performance.now(),refs,copy:opened.querySelector('.desc-v2').innerHTML};
    },cards,chapterCard);
    assert(before.refs.includes('352'),'First batch lacks the same chapter/description link as the full archive');
    await page.waitForFunction(selector=>document.querySelector(selector+' details')?.open,{},chapterCard);
    unblock();await ready(page);
    const result=await page.evaluate(selector=>{
      const items=[...document.querySelectorAll(selector)];
      return {t:performance.now(),sameNodes:window.testInitialCards.every((node,i)=>node===items[i]),
        details:window.testInitialDetails.open,open:window.testChapterCard.classList.contains('episode-open-v2'),
        focus:document.activeElement===window.testInitialButton,delta:scrollY-window.testScroll,
        copy:window.testChapterCard.querySelector('.desc-v2').innerHTML};
    },cards);
    assert(result.sameNodes&&result.details&&result.open&&result.focus&&Math.abs(result.delta)<=1&&result.copy===before.copy,
      'Archive handoff altered the existing cards, open state, focus, description or scroll: '+JSON.stringify({...result,copy:undefined}));
    assert.equal(fullRequests-afterRequests,1);
    // Append the next batch below the same original 20; no second boot or duplicate cards.
    await page.$eval('#episodes-v2 .parity-sentinel',button=>button.click());
    assert.deepEqual((await ids(page)).slice(0,40),newest.slice(0,40).map(e=>Number(e.number)));
    assert(await page.evaluate(selector=>window.testInitialCards.every((node,i)=>node===document.querySelectorAll(selector)[i]),cards));
    timing.push({width,firstCardsMs:Math.round(before.t),fullReadyMs:Math.round(result.t)});
    await ctx.close();
  }
  {
    const {ctx,page}=await setup(390);
    hold();const after=fullRequests;
    await page.goto(base+'/',{waitUntil:'domcontentloaded'});
    await page.waitForSelector(cards);
    failArchiveOnce=true;unblock();
    await page.waitForFunction(()=>document.querySelector('#episodes-v2 .parity-sentinel')?.textContent.includes('Zkusit znovu'));
    assert.equal((await ids(page)).length,20);
    await page.$eval('#episodes-v2 .parity-sentinel',button=>button.click());await ready(page);
    assert.equal(fullRequests-after,2);
    assert.deepEqual((await ids(page)).slice(0,40),newest.slice(0,40).map(e=>Number(e.number)));
    await ctx.close();
  }
  {
    // Find an old episode from a full catalog, not a misleading no-results
    // based on the 20 startup cards. Also handles a missing startup asset.
    const {ctx,page}=await setup(390);
    hold();
    await page.goto(base+'/',{waitUntil:'domcontentloaded'});
    await page.waitForSelector(cards);
    const older=catalog.episodes.find(e=>e.number===31);
    await page.$eval('#search-v2',(input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}))},older.i18n?.cs?.title||older.title);
    assert.equal((await ids(page)).length,20);
    unblock();await ready(page);
    await page.waitForSelector(cards+'[data-episode="31"]');
    failPreview=true;
    await page.goto(base+'/#episode=30',{waitUntil:'domcontentloaded'});await ready(page);
    await page.waitForSelector(cards+'[data-episode="30"]');
    await ctx.close();
  }
  {
    const {ctx,page}=await setup(390);await page.goto(base+'/',{waitUntil:'domcontentloaded'});
    await ready(page);assert.equal((await ids(page)).length,20);await ctx.close();
  }
  {
    // At 3.5 s the previous start timeout abandoned the first 20 and blocked
    // opening on the full archive. A slow new release must still open early.
    const {ctx,page}=await setup(390);
    hold();failPreview=false;previewDelay=4200;const episode=newest[0].number;
    await page.goto(base+'/#episode='+episode,{waitUntil:'domcontentloaded'});
    const target=cards+'[data-episode="'+episode+'"]';
    await page.waitForSelector(target+'.deep-target',{timeout:8500});
    assert.equal((await ids(page)).length,20,'Only the first twenty cards should be present');
    await page.$eval(target,node=>window.firstSharedEpisode=node);
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.vedatorV2Ready),undefined);
    previewDelay=0;unblock();await ready(page);
    assert(await page.$eval(target,node=>window.firstSharedEpisode===node),'Latest shared episode should not repaint');
    await ctx.close();
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({earlyCards:20,archive:catalog.episodes.length,startGzip:zipped.start.length,fullGzip:zipped.full.length,stableCards:true,stableFocusAndScroll:true,retry:true,olderSearchAndDeepLink:true,timing}));
}finally{unblock();await browser.close();await new Promise(resolve=>server.close(resolve))}

// Keep the release and touch regression on the same CI entry point.
await import('./test-v2-release-and-player-browser.mjs');
