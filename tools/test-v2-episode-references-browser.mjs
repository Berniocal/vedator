import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const data=JSON.parse(fs.readFileSync('content-v2.json','utf8')), source=Number(process.env.VEDATOR_REFERENCE_TEST_EPISODE||15);
const target19=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||12);
const fixtures={15:{target:6,at:1183.212},18:{target:12,at:133.963},
  19:target19===18?{target:18,at:217.202}:{target:12,at:55.602},
  367:{target:352,at:465.033},368:{target:348,at:2643.753}};
if(source===368){const links=data.episodes.find(e=>e.number===368).references;assert.deepEqual(links.map(r=>[r.episode,r.at,r.chapterAt]),[[348,2643.753,2643]]);assert(links[0]?.phrase?.cs&&links[0]?.phrase?.sk);}
if(source===1902){
  const e=data.episodes.find(e=>e.number===1902);
  assert(e&&e.references);
  assert.deepEqual(e.references.map(r=>[r.episode,r.chapterAt]),[[1901,11],[1901,3524]]);
  const ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const ref=e.references[ordinal];
  assert(ref?.phrase?.cs&&ref?.phrase?.sk);
  fixtures[1902]={target:1901,at:ref.at};
}
if(source===1513){
  const links=data.episodes.find(e=>e.number===1513).references;
  assert.deepEqual(links.map(e=>[e.episode,e.at,e.chapterAt]),[[33,52.512,48],[33,99.712,48],[33,2204.75,2195]]);
  const ref=links[Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0)];
  assert(ref?.phrase?.cs&&ref?.phrase?.sk);
  fixtures[1513]={target:33,at:ref.at};
}
if(source===1514){
  const links=data.episodes.find(e=>e.number===1514).references;
  assert.deepEqual(links.map(e=>[e.episode,e.chapterAt]),[[50,123],[50,516],[50,593],[50,743],[50,1815],[33,1889],[30,1889]]);
  const ref=links[0];
  assert(ref?.phrase?.cs&&ref?.phrase?.sk);
  fixtures[1514]={target:50,at:ref.at};
}
if(source===234){
  const links=data.episodes.find(e=>e.number===234).references;
  assert.deepEqual(links.map(e=>[e.episode,e.at,e.chapterAt]),[[1507,58.962,12]]);
  assert(links[0]?.phrase?.cs&&links[0]?.phrase?.sk);fixtures[234]={target:1507,at:58.962};
}
if(source===267){
  const e=data.episodes.find(e=>e.number===267);
  assert.deepEqual(e.references.map(r=>[r.episode,r.at,r.chapterAt]),[[10,73.642,12],[163,1434.52,1318],[225,1434.52,1318]]);
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||10),ref=e.references.find(r=>r.episode===target);
  assert(ref?.phrase?.cs&&ref?.phrase?.sk);
  fixtures[267]={target,at:ref.at};
}
if(source===54){
  const e=data.episodes.find(e=>e.number===54);
  assert.deepEqual(e.references.map(r=>[r.episode,r.chapterAt]),[[45,245],[49,245],[49,409],[49,1115],[42,1310],[36,1500]]);
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||45), ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const ref=e.references.filter(r=>r.episode===target)[ordinal];
  assert(ref?.phrase?.cs&&ref?.phrase?.sk);
  fixtures[54]={target,at:ref.at};
}
if(source===53){
  const e=data.episodes.find(e=>e.number===53);
  assert.deepEqual(e.references.map(r=>[r.episode,r.chapterAt]),[[51,85],[47,1030],[10,1855],[34,1855]]);
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||51);
  const ref=e.references.find(r=>r.episode===target);
  assert(ref?.phrase?.cs&&ref?.phrase?.sk);
  fixtures[53]={target,at:ref.at};
}
if(source===52){
  const links=data.episodes.find(e=>e.number===52).references;
  assert.deepEqual(links.map(e=>[e.episode,e.chapterAt]),[[28,989]]);
  fixtures[52]={target:28,at:links[0].at};
}
if(source===51){
  const links=data.episodes.find(e=>e.number===51).references;
  assert.deepEqual(links.map(e=>[e.episode,e.chapterAt]),[[41,240],[30,412],[34,646],[10,646],[34,646],[18,646]]);
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||30);
  const ref=links.find(e=>e.episode===target);
  assert(ref?.phrase?.cs&&ref?.phrase?.sk);
  fixtures[51]={target,at:ref.at};
}
if(source===50){
  const links=data.episodes.find(e=>e.number===50).references;
  assert.deepEqual(links.map(e=>[e.episode,e.chapterAt]),[[1,2283]]);
  const ref=links[0];
  assert(ref?.phrase?.cs&&ref?.phrase?.sk);
  fixtures[50]={target:1,at:ref.at};
}
if(source===49){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||34);
  const links=data.episodes.find(e=>e.number===49).references;
  assert.deepEqual(links.map(e=>[e.episode,e.chapterAt]),[[34,103],[40,193],[40,357],[32,580],[6,659],[27,2281]]);
  const ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const ref=links.filter(e=>e.episode===target&&e.phrase?.cs&&e.phrase?.sk)[ordinal];
  assert(ref); fixtures[49]={target,at:ref.at};
}
if(source===48){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||2);
  const links=data.episodes.find(e=>e.number===48).references;
  assert.deepEqual(links.map(e=>[e.episode,e.chapterAt]),[[2,67],[2,293],[42,635]]);
  const ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const ref=links.filter(e=>e.episode===target&&e.phrase?.cs&&e.phrase?.sk)[ordinal];
  assert(ref); fixtures[48]={target,at:ref.at};
}
if(source===47){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||16);
  const links=data.episodes.find(e=>e.number===47).references;
  assert.deepEqual(links.map(e=>[e.episode,e.chapterAt]),[[16,1888],[41,2046]]);
  const ref=links.find(e=>e.episode===target&&e.phrase?.cs&&e.phrase?.sk);
  assert(ref); fixtures[47]={target,at:ref.at};
}
if(source===46){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||6);
  const links=data.episodes.find(e=>e.number===46).references;
  assert.deepEqual(links.map(e=>[e.episode,e.chapterAt]),[[6,58],[44,58],[45,850],[42,1980],[9,2140]]);
  const ref=links.find(e=>e.episode===target&&e.phrase?.cs&&e.phrase?.sk);
  assert(ref); fixtures[46]={target,at:ref.at};
}
if(source===45){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||40);
  const chapter=Number(process.env.VEDATOR_REFERENCE_TEST_CHAPTER||780);
  const links=data.episodes.find(e=>e.number===45).references;
  assert.deepEqual([...new Set(links.map(e=>e.episode))].sort((a,b)=>a-b),[27,32,36,40]);
  const selected=links.filter(e=>e.episode===target&&e.chapterAt===chapter&&e.phrase?.cs&&e.phrase.sk);
  assert.equal(selected.length,1);
  fixtures[45]={target,at:selected[0].at};
}
if(source===43){
  const refs=data.episodes.find(e=>e.number===43).references;
  assert.deepEqual(refs.map(e=>[e.episode,e.chapterAt]),[[42,730]]);
  const ref=refs.find(e=>e.episode===42&&e.phrase?.cs&&e.phrase?.sk);
  assert(ref); fixtures[43]={target:42,at:ref.at};
}
if(source===42){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||13);
  const links=data.episodes.find(e=>e.number===42).references;
  assert.deepEqual(links.map(e=>[e.episode,e.chapterAt]),[[13,245],[36,1510],[14,1840]]);
  const ref=links.find(e=>e.episode===target&&e.phrase?.cs&&e.phrase?.sk);
  assert(ref); fixtures[42]={target,at:ref.at};
}
if(source===40){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||36), ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const known=[[36,42],[28,1578],[25,1732]];
  const refs=data.episodes.find(e=>e.number===40).references;
  assert.deepEqual(refs.map(r=>[r.episode,r.chapterAt]),known);
  const selected=refs.filter(r=>r.episode===target&&r.phrase?.cs&&r.phrase?.sk)[ordinal];
  assert(selected); fixtures[40]={target,at:selected.at};
}
if(source===37){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||18), ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const expected=[[18,401],[32,1555],[32,1793]];
  const refs=data.episodes.find(e=>e.number===37).references;
  assert.deepEqual(refs.map(r=>[r.episode,r.chapterAt]),expected);
  const selected=refs.filter(r=>r.episode===target&&r.phrase?.cs&&r.phrase?.sk)[ordinal];
  assert(selected); fixtures[37]={target,at:selected.at};
}
if(source===36){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||27), ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const expected=[[27,64],[32,64],[27,95],[27,706],[13,2549],[13,2845],[32,3047]];
  const refs=data.episodes.find(e=>e.number===36).references;
  assert.deepEqual(refs.map(r=>[r.episode,r.chapterAt]),expected);
  const selected=refs.filter(r=>r.episode===target&&r.phrase?.cs&&r.phrase?.sk)[ordinal];
  assert(selected); fixtures[36]={target,at:selected.at};
}
if(source===35){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||30), ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const known={30:[454],32:[454,2168]};
  const episode=data.episodes.find(e=>e.number===35);
  assert.deepEqual(episode.references.map(r=>[r.episode,r.chapterAt]),[[30,454],[32,454],[32,2168]]);
  const refs=episode.references.filter(r=>r.episode===target&&r.phrase?.cs&&r.phrase?.sk);
  assert.deepEqual(refs.map(r=>r.chapterAt),known[target]);
  assert(refs[ordinal]);
  fixtures[35]={target,at:refs[ordinal].at};
}
if(source===34){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||10), ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const known={"10":[110],"13":[1107],"14":[1876],"33":[2541]};
  const refs=data.episodes.find(e=>e.number===34).references.filter(r=>r.episode===target&&r.phrase);
  assert.deepEqual(refs.map(r=>r.chapterAt),known[target]);
  assert(refs[ordinal]);
  fixtures[34]={target,at:refs[ordinal].at};
}
if(source===33){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||13), ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const known={"13":[503],"27":[566,894],"30":[1179]};
  const refs=data.episodes.find(e=>e.number===33).references.filter(r=>r.episode===target&&r.phrase);
  assert.deepEqual(refs.map(r=>r.chapterAt),known[target]);
  assert(refs[ordinal]);
  fixtures[33]={target,at:refs[ordinal].at};
}
if(source===32){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||6), ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const known={6:[659,2163],21:[383],25:[41,80],27:[41,80,242,242,1953]};
  const refs=data.episodes.find(e=>e.number===32).references.filter(r=>r.episode===target&&r.phrase);
  assert.deepEqual(refs.map(r=>r.chapterAt),known[target]);
  assert(refs[ordinal]);
  fixtures[32]={target,at:refs[ordinal].at};
}
if(source===22){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||6), ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const refs=data.episodes.find(e=>e.number===22).references.filter(r=>r.episode===target&&r.phrase);
  const expectedChapter=target===6?1041:1437;
  assert.equal(refs.length,target===6?2:1);
  assert(refs[ordinal]&&refs.every(r=>r.chapterAt===expectedChapter));
  fixtures[22]={target,at:refs[ordinal].at};
}
if(source===23){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||17), ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const refs=data.episodes.find(e=>e.number===23).references.filter(r=>r.episode===target&&r.phrase);
  assert.deepEqual(refs.map(r=>r.chapterAt),target===17?[298]:[366,612]);
  assert(refs[ordinal]);
  fixtures[23]={target,at:refs[ordinal].at};
}
if(source===25){
  const refs=data.episodes.find(e=>e.number===25).references;
  assert.equal(refs.length,1);
  assert.equal(refs[0].episode,13);
  assert.equal(refs[0].chapterAt,1118);
  assert(refs[0].phrase?.cs&&refs[0].phrase?.sk);
  fixtures[25]={target:13,at:refs[0].at};
}
if(source===26){
  const refs=data.episodes.find(e=>e.number===26).references.filter(r=>r.episode===22&&r.phrase);
  assert.equal(refs.length,1);
  assert.equal(refs[0].chapterAt,1369);
  assert.equal(refs[0].phrase.cs,'Vesmírné zvuky');
  assert.equal(refs[0].phrase.sk,'Zvuky vesmírne');
  fixtures[26]={target:22,at:refs[0].at};
}
if(source===27){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||25), ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const links=data.episodes.find(e=>e.number===27).references;
  assert.deepEqual(links.map(r=>[r.episode,r.chapterAt]),[[25,74],[12,405]]);
  const matched=links.filter(r=>r.episode===target&&r.phrase?.cs&&r.phrase?.sk);
  assert(matched[ordinal]);
  fixtures[27]={target,at:matched[ordinal].at};
}
if(source===28){
  const target=Number(process.env.VEDATOR_REFERENCE_TEST_TARGET||11), ordinal=Number(process.env.VEDATOR_REFERENCE_TEST_MENTION||0);
  const links=data.episodes.find(e=>e.number===28).references;
  assert.deepEqual(links.map(r=>[r.episode,r.chapterAt]),[[11,136],[25,136],[27,1092],[27,1200],[13,1331],[14,1658],[22,2074]]);
  const matched=links.filter(r=>r.episode===target&&r.phrase?.cs&&r.phrase?.sk);
  assert(matched[ordinal]);
  fixtures[28]={target,at:matched[ordinal].at};
}
assert(fixtures[source],`No episode reference fixture for ${source}`);
const {target,at}=fixtures[source];
const track=JSON.parse(fs.readFileSync(`captions/episode-${source}.json`,'utf8'));
const cue=track.cues.find(x=>x.start===at);
const fixture=data.episodes.find(e=>e.number===source);
const verified=fixture.references.find(x=>x.episode===target&&x.at===cue.start);
assert(verified?.phrase?.cs&&verified.phrase.sk);
const e19=data.episodes.find(e=>e.number===19);
assert(e19?.references?.some(x=>x.episode===12&&Boolean(x.phrase)===Boolean(e19.captionFile)),
  'Episode 19 retains the earlier link and uses literal phrases when captions are available');

const realFile=process.env.VEDATOR_REFERENCE_TEST_AUDIO;
const audio=realFile?fs.readFileSync(realFile):null;
const errors=[];
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.mp3':'audio/mpeg','.svg':'image/svg+xml','.png':'image/png','.mp4':'video/mp4'};
const base=()=>`http://127.0.0.1:${server.address().port}`;
const server=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://127.0.0.1').pathname;
  if(name==='/sw.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end('');return}
  if(name==='/content-v2.json'&&audio){
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({...data,episodes:data.episodes.map(e=>e.number===source?{...e,enclosure:base()+'/reference-audio.mp3'}:e)}));return;
  }
  if(name==='/audio-seek-index.json'&&audio&&(source===52||source===54||source===234||source===267||source===1513||source===368)){
    const idx=JSON.parse(fs.readFileSync('audio-seek-index.json','utf8'));
    idx.entries[base()+'/reference-audio.mp3']=idx.entries[fixture.enclosure];
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(idx));return;
  }
  if(name==='/reference-audio.mp3'&&audio){
    const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    const start=range?Number(range[1]):0,end=range&&range[2]?Math.min(audio.length-1,Number(range[2])):audio.length-1;
    if(start>end){res.writeHead(416);res.end();return}
    res.writeHead(range?206:200,{'Content-Type':'audio/mpeg','Content-Length':end-start+1,'Accept-Ranges':'bytes',...(range?{'Content-Range':`bytes ${start}-${end}/${audio.length}`}:{})});
    res.end(req.method==='HEAD'?undefined:audio.subarray(start,end+1));return;
  }
  const file=path.resolve(process.cwd(),'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(process.cwd()+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}
  let bytes=fs.readFileSync(file);
  if(name==='/app-v2.js'){
    const marker='  function syncYoutubeCaptions(){';
    const src=bytes.toString();
    assert(src.includes(marker));
    let patched=src.replace(marker,`  window.__referenceTest={
      open:(number,start)=>{if(true)youtubeEnabled=false;return openPlayback(episodeByNumber(number),{start,autoplay:false})},
      current:()=>state.current?.episode?.number,
      sync:syncYoutubeCaptions
    };\n`+marker);
    if(!audio)patched=patched.replace("  function playbackClock(){", "  function playbackClock(){\n    if(Number.isFinite(window.__referenceClock))return {time:window.__referenceClock,duration:1424};");
    bytes=Buffer.from(patched);
  }
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
  res.end(bytes);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const executablePath=[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&fs.existsSync(p));
assert(executablePath);
const browser=await puppeteer.launch({headless:true,executablePath,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
const ready=page=>page.waitForFunction(()=>document.documentElement.dataset.vedatorV2Ready==='1');
const active=async(page,n,stage)=>{
  try{await page.waitForFunction(number=>window.__referenceTest.current()===number&&location.hash==='#episode='+number,{timeout:8500},n)}
  catch(error){throw new Error(stage+': '+JSON.stringify(await page.evaluate(()=>({hash:location.hash,current:window.__referenceTest?.current(),click:window.__lastReferenceClick}))),{cause:error})}
};
const cardNumber=n=>`#episodes-v2 .episode-card-v2[data-episode="${n}"]`;
const norm=s=>s.replace(/\s+/g,' ').trim();
const link=`a[data-episode-reference="${target}"]`;
const inline='#player-caption-text-v2',reader='#player-caption-reader-text-v2';
const results=[];
try{
  for(const [width,lang] of [[360,'cs'],[390,'sk'],[1240,'cs']]){
    // Each viewport represents a separate device, not a recently saved page on another screen.
    const context=await browser.createBrowserContext();
    const page=await context.newPage(),mobile=width<500;
    await page.setViewport({width,height:mobile?830:900,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
    await page.setRequestInterception(true);
    page.on('request',req=>req.url().startsWith(base())||req.url().startsWith('blob:')||req.url().startsWith('data:')?req.continue():req.abort());
    page.on('pageerror',err=>errors.push(err.message));
    await page.evaluateOnNewDocument(()=>document.addEventListener('click',e=>{window.__lastReferenceClick={selector:e.target.className,text:e.target.textContent?.slice(0,100),number:e.target.dataset?.episodeReference,x:e.clientX,y:e.clientY}},true));
    try{
      const primary=async selector=>{
        await page.$eval(selector,el=>el.scrollIntoView({block:'center',behavior:'instant'}));
        await new Promise(resolve=>setTimeout(resolve,130));
        if(source===1902){
          const pt=await page.evaluate(async sel=>{
            let last=null;
            for(let attempt=0;attempt<80;attempt++){
              const el=document.querySelector(sel);
              if(!el)throw Error('Control disappeared: '+sel);
              const v=window.visualViewport, left=v?.offsetLeft||0, top=v?.offsetTop||0, width=v?.width||innerWidth, height=v?.height||innerHeight;
              const candidates=[...el.getClientRects()].filter(r=>r.width>1&&r.height>1).flatMap(r=>[.5,.25,.75].map(f=>({x:r.x+r.width*f,y:r.y+r.height/2})));
              const target=candidates.find(({x,y})=>{if(x<left+1||x>left+width-1||y<top+1||y>top+height-1)return false;const hit=document.elementFromPoint(x,y);return hit&&(el===hit||el.contains(hit));});
              if(target&&last&&Math.abs(last.x-target.x)<.25&&Math.abs(last.y-target.y)<.25)return {x:(target.x-left)*(v?.scale||1),y:(target.y-top)*(v?.scale||1)};
              last=target||candidates[0]||null;
              if(attempt%12===0)el.scrollIntoView({block:'center',behavior:'instant'});
              await new Promise(resolve=>requestAnimationFrame(resolve));
            }
            throw Error('Control never reached its tappable location: '+sel+' '+JSON.stringify(last));
          },selector);
          if(mobile)await page.touchscreen.tap(pt.x,pt.y);else await page.mouse.click(pt.x,pt.y);
        }else if(mobile)await page.tap(selector);else await page.click(selector);
      };
      await page.goto(base()+`/#episode=${source}`,{waitUntil:'domcontentloaded'});
      await ready(page);
      await page.$eval(`button[data-lang="${lang==='cs'?'cz':'sk'}"]`,el=>el.click());
      const card=cardNumber(source);
      await page.waitForSelector(card+' .episode-more-v2',{visible:true});
      assert.equal(await page.$(card+' .episode-references-description-v2'),null,'Read more links should not be visible when collapsed');
      await primary(card+' .episode-more-v2');
      const list=card+' .episode-references-description-v2';
      await page.waitForSelector(list+' '+link,{visible:true});
      assert.equal(await page.$$eval(list+' '+link,links=>links.length),1,'Unique destination in the Read more list');
      assert.match(await page.$eval(list,el=>el.textContent),lang==='cs'?/Díly zmiňované/:/Diely spomínané/);
      await primary(list+' '+link);
      await active(page,target,'read-more');
      await page.goto(base()+`/?surface=summary#episode=${source}`,{waitUntil:'domcontentloaded'});await ready(page);
      await primary(card+' .episode-summary-v2 > summary');
      const summaryLink=(source===35||source===51)
        ? card+' .episode-chapter-v2:has(button[data-seconds="'+(verified.chapterAt-5)+'"]) .episode-references-summary-v2 '+link
        : (source===36||source===37||source===40||source===42||source===43||source===45||source===46||source===47||source===48||source===49||source===54||source===234||source===267||source===1513||source===1902||source===368)
          ? card+' .episode-chapter-v2:has(button[data-seconds="'+verified.chapterAt+'"]) .episode-references-summary-v2 '+link
          : card+' .episode-references-summary-v2 '+link;
      await page.waitForSelector(summaryLink,{visible:true});
      if(source===51||source===35||source===36||source===37||source===40||source===42||source===43||source===45||source===46||source===47||source===48||source===49||source===54||source===234||source===267||source===1513||source===1902||source===368)assert.equal(await page.$$eval(summaryLink,els=>els.length),1,'FAQ link is attached to the exact source-time chapter');
      await primary(summaryLink);
      await active(page,target,'summary');

      const showCue=async()=>{
        await page.evaluate(async({n,t,real})=>{
          window.__referenceClock=real?undefined:t;
          await window.__referenceTest.open(n,t);
          if(real){
            const audio=document.getElementById('audio-v2');
            if(audio.readyState<1)await Promise.race([new Promise(resolve=>audio.addEventListener('loadedmetadata',resolve,{once:true})),new Promise((_,reject)=>setTimeout(()=>reject(new Error('MP3 metadata unavailable')),8500))]);
            audio.currentTime=t;
            if(audio.seeking)await Promise.race([new Promise(resolve=>audio.addEventListener('seeked',resolve,{once:true})),new Promise((_,reject)=>setTimeout(()=>reject(new Error('MP3 seek did not settle')),8500))]);
          }
          window.__referenceTest.sync();
        },{n:source,t:cue.start+.3,real:Boolean(audio)});
        await page.waitForSelector(inline+' '+link,{visible:true,timeout:14000});
      };
      await showCue();
      const spoken=await page.$eval(inline,(el,selector)=>({text:el.textContent,phrase:el.querySelector(selector).textContent,style:getComputedStyle(el.querySelector(selector)).textDecorationLine}),link);
      assert.equal(spoken.text,cue.text[lang],'The subtitle string and line break must remain exactly the same');
      assert.equal(norm(spoken.phrase),verified.phrase[lang]);
      assert.match(spoken.style,/underline/);
      await primary(inline+' '+link);
      await active(page,target,'inline');

      await showCue();
      await primary('#player-caption-reader-button-v2');
      await page.waitForSelector(reader+' '+link,{visible:true});
      assert.equal(norm(await page.$eval(reader,el=>el.textContent)),norm(cue.text[lang]));
      await primary(reader+' '+link);
      await active(page,target,'reading');
      await page.waitForFunction(()=>document.getElementById('player-caption-reader-overlay-v2').hidden);
      await showCue();
      await primary('#player-caption-reader-button-v2');
      await page.waitForSelector(reader+' '+link,{visible:true});
      // The centre text is a real link in this fixture; tap a blank part of
      // the overlay to reveal the reader's existing controls.
      if(mobile)await page.touchscreen.tap(22,160);else await page.mouse.click(22,160);
      await page.waitForSelector('#caption-reader-mode-v2',{visible:true,timeout:8500});
      await page.$eval('#caption-reader-mode-v2',button=>button.click());
      await page.waitForSelector('.caption-book-line-v2',{visible:true,timeout:8500});
      if(!await page.$('.caption-book-line-v2 '+link)){
        // A cue can cross the natural page break, depending on font and viewport.
        await page.$eval('#caption-reader-forward-v2',button=>button.click());
      }
      try{await page.waitForSelector('.caption-book-line-v2 '+link,{visible:true,timeout:5000})}
      catch(error){throw new Error('Book '+width+' '+lang+' '+JSON.stringify(await page.$eval(reader,el=>({text:el.textContent?.slice(0,250),anchors:el.querySelectorAll('a').length,page:document.getElementById('caption-book-progress-v2').textContent})))+' '+errors.join('; '),{cause:error})}
      // Click through an actual line laid out by the paginated reader.
      await primary('.caption-book-line-v2 '+link);
      await active(page,target,'book');
      if(width===360){
        for(const [n,cases] of (source===1513?[[1513,[[33,"00:48"],[33,"36:35"]]]]:source===234?[[234,[[1507,"00:12"]]]]:source===267?[[267,[[10,"00:12"],[163,"21:58"],[225,"21:58"]]]]:source===54?[[54,[[45,"04:05"],[49,"04:05"],[49,"06:49"],[49,"18:35"],[42,"21:50"],[36,"25:00"]]]]:source===53?[[53,[[51,"01:25"],[47,"17:10"],[34,"30:55"],[10,"30:55"]]]]:source===52?[[52,[[28,"16:29"]]]]:source===51?[[51,[[41,"04:00"],[30,"06:52"],[34,"10:46"],[10,"10:46"],[18,"10:46"]]]]:source===1514?[[1514,[[50,"02:03"],[50,"08:36"],[50,"09:53"],[50,"12:23"],[50,"30:15"],[33,"31:29"],[30,"31:29"]]]]:source===1902?[[1902,[[1901,"00:11"],[1901,"58:44"]]]]:source===49?[[49,[[34,"01:43"],[40,"03:13"],[40,"05:57"],[32,"09:40"],[6,"10:59"],[27,"38:01"]]]]:source===48?[[48,[[2,"01:07"],[2,"04:53"],[42,"10:35"]]]]:source===47?[[47,[[16,"31:28"],[41,"34:06"]]]]:source===46?[[46,[[6,"00:58"],[44,"00:58"],[45,"14:10"],[42,"33:00"],[9,"35:40"]]]]:source===43?[[43,[[42,"12:10"]]]]:source===42?[[42,[[13,"04:05"],[36,"25:10"],[14,"30:40"]]]]:source===40?[[40,[[36,"00:42"],[28,"26:18"],[25,"28:52"]]]]:source===37?[[37,[[18,"06:41"],[32,"25:55"],[32,"29:53"]]]]:source===36?[[36,[[27,"01:04"],[32,"01:04"],[27,"01:35"],[27,"11:46"],[13,"42:29"],[13,"47:25"],[32,"50:47"]]]]:source===35?[[35,[[30,"07:34"],[32,"07:34"],[32,"36:08"]]]]:source===34?[[34,[[10,"01:50"],[13,"18:27"],[14,"31:16"],[33,"42:21"]]]]:source===33?[[33,[[13,"08:23"],[27,"09:26"],[27,"14:54"],[30,"19:39"]]]]:source===32?[[32,[[25,"00:41"],[27,"00:41"],[25,"01:20"],[27,"01:20"],[27,"04:02"],[21,"06:23"],[6,"10:59"],[27,"32:33"],[6,"36:03"]]]]:source===28?[[28,[[11,"02:16"],[25,"02:16"],[27,"18:12"],[27,"20:00"],[13,"22:11"],[14,"27:38"],[22,"34:34"]]]]:source===27?[[27,[[25,"01:14"],[12,"06:45"]]]]:source===26?[[26,[[22,'22:49']]]]:source===25?[[25,[[13,'18:38']]]]:source===23?[[23,[[17,'04:58'],[10,'06:06'],[10,'10:12']]]]:source===22?[[22,[[6,'17:21'],[16,'23:57']]]]:source===368?[[368,[[348,'44:03']]]]:source===367?[[367,[[352,'07:29']]]]:source===19?[[19,[[12,'00:52'],[18,'02:46']]]]:source===18?[[18,[[12,'02:04']]]]:[[19,[[12,'00:52']]],[22,[[16,'23:57']]],[50,[[1,'38:03']]],[365,[[2,'18:51'],[363,'36:05'],[360,'38:00']]]])){
          await page.goto(base()+`/?placement=${n}#episode=${n}`,{waitUntil:'domcontentloaded'});
          await ready(page);
          const episodeCard=cardNumber(n);
          await page.waitForSelector(episodeCard+' .episode-summary-v2',{visible:true});
          const observed=await page.$eval(episodeCard+' .episode-summary-body-v2',body=>({
            outside:[...body.querySelectorAll('a[data-episode-reference]')].filter(a=>!a.closest('.episode-chapter-v2')).length,
            inside:[...body.querySelectorAll('.episode-chapter-v2 a[data-episode-reference]')].map(a=>[
              Number(a.dataset.episodeReference),a.closest('.episode-chapter-v2').querySelector('.episode-chapter-play-v2').textContent.trim().split(/\s+/).at(-1)
            ])
          }));
          assert.equal(observed.outside,0,`Episode ${n} has a detached summary link`);
          if(n===1513||n===234||n===267||n===54||n===52||n===51||n===23||n===35||n===36||n===37||n===40||n===42||n===43||n===46||n===47||n===48||n===1902||n===1514)assert.equal(observed.inside.length,cases.length,'Each verified mention is linked in its own chapter');
          for(const [target,time] of cases){
            const normalized=s=>s.split(':').reduce((sum,v)=>sum*60+Number(v),0);
            assert(observed.inside.some(([number,shown])=>number===target&&normalized(shown)===normalized(time)),`Episode ${n}, link to ${target} is not in chapter ${time}: ${JSON.stringify(observed.inside)}`);
          }
        }
      }
      results.push({width,lang,readMore:true,summary:true,inline:true,listeningReader:true,bookReader:true,realMp3:Boolean(audio)});
    }finally{await context.close()}
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({ok:true,source,target,results},null,2));
}finally{await browser.close();await new Promise(r=>server.close(r))}
