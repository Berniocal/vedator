import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(path.join(process.env.VEDATOR_TEST_DEPS||process.cwd(),'package.json'));
const puppeteer=require('puppeteer-core');
const content=JSON.parse(fs.readFileSync('content-v2.json','utf8'));
const ids=[367,14,352];
const episodes=content.episodes.filter(e=>ids.includes(e.number));
assert.equal(episodes.length,3);
const captionFiles=new Map(episodes.map(e=>['/'+e.captionFile,e]));
const testEpisode=episodes.find(e=>e.number===367);
assert.equal(testEpisode.captionEnglish,true);
const cue367=JSON.parse(fs.readFileSync(testEpisode.captionFile,'utf8')).cues.find(c=>c.start===465.033);
const phrase="I've talked about this before.";
assert(cue367.text.en.replace(/\s+/g,' ').includes(phrase));
let origin,legacyCaptionCache=false;
const server=http.createServer((request,response)=>{
  const name=new URL(request.url,origin).pathname;
  const send=(type,body)=>{response.setHeader('content-type',type);response.end(body)};
  if(name==='/sw.js')return send('text/javascript','');
  if(name==='/content-v2.json')return send('application/json',JSON.stringify({...content,episodes,questions:[],series:[]}));
  if(captionFiles.has(name)){
    const ep=captionFiles.get(name), data=JSON.parse(fs.readFileSync(ep.captionFile,'utf8'));
    if(ep.number===367){
      if(legacyCaptionCache){data.languages=2;for(const cue of data.cues)delete cue.text.en}
      return send('application/json',JSON.stringify(data));
    }
    const at=14;
    const cue={start:at,end:at+20,kind:'speech',text:{cs:'Česká věta.',sk:'Slovenská veta.'}};
    return send('application/json',JSON.stringify({...data,cues:[cue]}));
  }
  if(name==='/app-v2.js'){
    let js=fs.readFileSync('app-v2.js','utf8');
    const marker='  function syncYoutubeCaptions(){';
    assert(js.includes(marker));
    js=js.replace(marker,`  window.__testSubtitles={
      open:n=>openPlayback(state.data.episodes.find(e=>e.number===n),{autoplay:false}),
      reader:enterCaptionReader,exit:exitCaptionReader,sync:syncYoutubeCaptions,
      toggleVideo:toggleYoutubePlayback,
      clock:465.1
    };
`+marker).replace(
      'const seconds=youtubeActive()?youtubePlaybackClock().time:playbackClock().time;',
      'const seconds=window.__testSubtitles.clock;'
    );
    return send('text/javascript',js);
  }
  const file='.'+(name==='/'?'/index.html':name);
  if(!fs.existsSync(file)||!fs.statSync(file).isFile()){response.writeHead(404);return response.end()}
  send(({'.js':'text/javascript','.html':'text/html','.json':'application/json','.css':'text/css'})[path.extname(file)]||'application/octet-stream',fs.readFileSync(file));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
const candidates=[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser'].filter(Boolean);
const executablePath=candidates.find(file=>fs.existsSync(file));
assert(executablePath,`Chromium not found: ${candidates.join(', ')}`);
const browser=await puppeteer.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const page=await browser.newPage();
await page.setViewport({width:360,height:800,isMobile:true,hasTouch:true});
await page.evaluateOnNewDocument(()=>{
  window.YT={Player:class {
    constructor(frame,{events}){this.frame=frame;this.events=events;this.time=465.1;queueMicrotask(()=>events.onReady({target:this}))}
    seekTo(t){this.time=t}getCurrentTime(){return this.time}getDuration(){return 3176}setPlaybackRate(){}
    playVideo(){this.events.onStateChange({data:1})}pauseVideo(){this.events.onStateChange({data:2})}destroy(){this.frame.remove()}
  }};
});
const errors=[];page.on('pageerror',error=>errors.push(error.message));
await page.setRequestInterception(true);
page.on('request',r=>r.url().startsWith(origin)||r.url().startsWith('blob:')||r.url().startsWith('data:')?r.continue():r.abort());
const track='player-caption-track-v2',inline='player-caption-text-v2',toggle='player-caption-toggle-v2',reader='player-caption-reader-text-v2';
const waitText=(id,text)=>page.waitForFunction((id,text)=>document.getElementById(id).textContent.replace(/\s+/g,' ').includes(text),{},id,text);
try{
  await page.goto(origin+'/');await page.waitForFunction(()=>document.documentElement.dataset.vedatorV2Ready==='1');
  await page.$eval('.language-v2 [data-lang="cz"]',button=>button.click());
  await page.evaluate(()=>window.__testSubtitles.open(367));
  await waitText(inline,'Už jsem o tom mluvil.');
  assert.equal(await page.$eval('#'+track,n=>n.hidden),false);
  assert.equal(await page.$eval('#'+toggle,n=>n.hidden),true);
  await page.select('#'+track,'en');await waitText(inline,phrase);
  assert.equal(await page.$eval('#'+inline,n=>n.lang),'en');
  assert.match(await page.$eval('#'+track,n=>n.title),/titulků/);
  assert.equal(await page.$eval('#'+inline,n=>n.querySelector('a[data-episode-reference="352"]')?.textContent?.trim().replace(/\s+/g,' ')),phrase);
  await page.evaluate(()=>window.__testSubtitles.reader());await waitText(reader,phrase);
  assert.equal(await page.$eval('#'+reader,n=>n.lang),'en');
  await page.evaluate(()=>window.__testSubtitles.exit());
  await page.evaluate(()=>window.__testSubtitles.toggleVideo());await waitText('player-video-caption-v2',phrase);
  assert.equal(await page.$eval('#player-video-caption-v2',n=>n.lang),'en');
  // Check against the viewport, not merely against the media-control container:
  // the old single 1fr grid track let the entire player overflow on phones.
  for(const [width,rootSize] of [[360,16],[320,16],[320,24],[390,20],[360,24],[768,16],[1240,16]]){
    await page.setViewport({width,height:800,isMobile:true,hasTouch:true});
    await page.evaluate(rootSize=>{document.documentElement.style.fontSize=`${rootSize}px`;},rootSize);
    const layout=await page.evaluate(()=>{
      const boxes={};
      const check=[
        '#player-v2','.player-inner','.player-controls','.player-seek-row',
        '#player-video-panel-v2','#player-video-host-v2 iframe','#player-video-caption-v2','#player-media-controls-v2',
        '#player-next-v2','#player-video-v2','#player-seek-v2','#player-duration-v2',
        '#player-caption-track-v2','#player-caption-reader-button-v2','#player-video-fullscreen-v2'
      ];
      for(const selector of check){
        const field=document.querySelector(selector);const r=field.getBoundingClientRect();
        boxes[selector]=[r.left,r.right,r.width,field.scrollWidth,field.clientWidth];
      }
      return {viewport:document.documentElement.clientWidth,boxes};
    });
    assert.equal(layout.viewport,width);
    for(const [selector,[left,right,actualWidth]] of Object.entries(layout.boxes)){
      assert(actualWidth>0&&left>=-1&&right<=width+1,JSON.stringify({width,rootSize,selector,layout}));
    }
    assert(layout.boxes['#player-v2'][3]<=layout.boxes['#player-v2'][4]+1,JSON.stringify({width,rootSize,layout}));
    const captionRow=await page.evaluate(()=>{
      const track=document.getElementById('player-caption-track-v2');
      const reader=document.getElementById('player-caption-reader-button-v2');
      const full=document.getElementById('player-video-fullscreen-v2');
      const bounds=[track,reader,full].map(node=>{
        const {top,height,width}=node.getBoundingClientRect();
        return {center:top+height/2,height,width};
      });
      return {bounds,fontSize:parseFloat(getComputedStyle(full).fontSize),
        icon:getComputedStyle(full,'::before').content, name:full.getAttribute('aria-label')};
    });
    const rowY=captionRow.bounds.map(b=>b.center);
    assert(Math.max(...rowY)-Math.min(...rowY)<1,JSON.stringify({width,rootSize,reason:'media controls must stay on one row',captionRow}));
    if(width<=700){
      assert.equal(captionRow.fontSize,0,'Only the full-screen symbol is displayed on phones');
      assert.match(captionRow.icon,/⛶/);
      assert(captionRow.bounds[2].width>=44 && captionRow.bounds[2].height>=44,'Keep a 44px full-screen touch target');
      assert(captionRow.bounds[0].width>=105,'Keep the subtitle choice readable');
    }else{
      assert(captionRow.fontSize>0,'Keep desktop full-screen text');
    }
    assert.match(captionRow.name,/Video s titulky přes celou obrazovku/);
    for(const selector of ['#player-caption-track-v2','#player-caption-reader-button-v2','#player-video-fullscreen-v2']){
      const [left,right]=layout.boxes[selector];const [rowLeft,rowRight]=layout.boxes['#player-media-controls-v2'];
      assert(left>=rowLeft-1&&right<=rowRight+1,JSON.stringify({width,rootSize,selector,layout}));
    }
  }
  await page.setViewport({width:360,height:800,isMobile:true,hasTouch:true});
  await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
  await page.click('#player-video-fullscreen-v2');
  await page.waitForFunction(()=>document.querySelector('#player-video-fullscreen-v2').getAttribute('aria-pressed')==='true');
  await page.click('#player-video-fullscreen-close-v2');
  await page.waitForFunction(()=>document.querySelector('#player-video-fullscreen-v2').getAttribute('aria-pressed')==='false');
  await page.evaluate(()=>window.__testSubtitles.toggleVideo());
  assert.equal(await page.$eval('#player-video-fullscreen-v2',n=>getComputedStyle(n).display),'none');
  await page.evaluate(()=>{window.__testSubtitles.clock=14.1;return window.__testSubtitles.open(14)});
  await waitText(inline,'Česká věta.');
  assert.equal(await page.$eval('#'+track,n=>n.hidden),true);
  assert.equal(await page.$eval('#'+toggle,n=>n.hidden),false);
  await page.evaluate(()=>{window.__testSubtitles.clock=465.1;return window.__testSubtitles.open(367)});
  await waitText(inline,phrase);
  await page.select('#'+track,'off');
  assert.equal(await page.$eval('#'+inline,n=>n.classList.contains('hidden')),true);
  await page.select('#'+track,'auto');await waitText(inline,'Už jsem o tom mluvil.');
  await page.$eval('.language-v2 [data-lang="sk"]',button=>button.click());await waitText(inline,'Aj som o tom hovoril.');
  await page.select('#'+track,'en');await waitText(inline,phrase);
  legacyCaptionCache=true;
  await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.vedatorV2Ready==='1');
  await page.evaluate(()=>window.__testSubtitles.open(367));await waitText(inline,'Aj som o tom hovoril.');
  assert.equal(await page.$eval('#'+track,n=>n.options[1].disabled&&n.value==='auto'),true);
  assert.deepEqual(errors,[]);
  console.log('Single-row mobile media controls and full-screen button; English caption track: MP3, YouTube, reader, per-episode state, off and CS/SK defaults and stale-cache fallback OK; player fits 320–1240 px with default and enlarged text');
}finally{await browser.close();await new Promise(r=>server.close(r))}
