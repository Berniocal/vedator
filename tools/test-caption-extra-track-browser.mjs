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
  const layout=await page.$eval('#player-media-controls-v2',n=>{
    const rect=n.getBoundingClientRect();
    const elements=[...n.children].filter(e=>e.getBoundingClientRect().width);
    return {width:window.innerWidth,container:[rect.left,rect.right],children:elements.map(e=>{
      const r=e.getBoundingClientRect();return [e.id,r.left,r.right,e.scrollWidth,e.clientWidth];
    })};
  });
  assert(layout.width===360&&layout.children.length===3&&layout.children.every(([,l,r,scroll,w])=>l>=layout.container[0]-1&&r<=layout.container[1]+1&&scroll<=w+1),JSON.stringify(layout));
  await page.evaluate(()=>window.__testSubtitles.toggleVideo());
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
  console.log('English caption track: MP3, YouTube, reader, per-episode state, off and CS/SK defaults and stale-cache fallback OK at 360 px');
}finally{await browser.close();await new Promise(r=>server.close(r))}
