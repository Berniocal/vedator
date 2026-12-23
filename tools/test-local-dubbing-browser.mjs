import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(path.join(process.env.VEDATOR_TEST_DEPS||process.cwd(),'package.json'));
const puppeteer=require('puppeteer-core');
const root=process.cwd();
const content=JSON.parse(fs.readFileSync('content-v2.json','utf8'));
const episode=content.episodes.find(e=>e.number===267);
assert(episode?.captionFile&&episode.youtubeId);
const cues=JSON.parse(fs.readFileSync(episode.captionFile,'utf8')).cues;
// Real MP3 when supplied; deterministic silent PCM otherwise for browser transport.
const mediaPath=process.env.VEDATOR_DUBBING_AUDIO,media=mediaPath?fs.readFileSync(mediaPath):Buffer.alloc(44+8000*2*90);
if(!mediaPath){media.write('RIFF',0);media.writeUInt32LE(media.length-8,4);media.write('WAVEfmt ',8);media.writeUInt32LE(16,16);media.writeUInt16LE(1,20);media.writeUInt16LE(1,22);media.writeUInt32LE(8000,24);media.writeUInt32LE(16000,28);media.writeUInt16LE(2,32);media.writeUInt16LE(16,34);media.write('data',36);media.writeUInt32LE(media.length-44,40)}
const englishEpisode=content.episodes.find(e=>e.number===367);assert(englishEpisode?.captionEnglish&&englishEpisode.captionFile);
const englishCues=JSON.parse(fs.readFileSync(englishEpisode.captionFile,'utf8')).cues;
const englishMediaPath=process.env.VEDATOR_DUBBING_ENGLISH_AUDIO,englishMedia=englishMediaPath?fs.readFileSync(englishMediaPath):media;
const fixture={...content,episodes:[{...episode,enclosure:'/dubbing-test-audio'}],questions:[],series:[]};
let englishFixture=false;
let origin;
const server=http.createServer((request,response)=>{
  const name=new URL(request.url,origin).pathname;
  const send=(type,body)=>{response.setHeader('content-type',type);response.end(body)};
  if(name==='/sw.js')return send('text/javascript','');
  if(name==='/dubbing-test-audio'){
    const asset=englishFixture?englishMedia:media,mp3=englishFixture?(englishMediaPath||mediaPath):mediaPath;
    const range=request.headers.range?.match(/^bytes=(\d+)-(\d*)$/),start=range?Number(range[1]):0,end=range&&range[2]?Math.min(asset.length-1,Number(range[2])):asset.length-1;
    if(start>=asset.length){response.writeHead(416);return response.end()}
    response.writeHead(range?206:200,{'Content-Type':mp3?'audio/mpeg':'audio/wav','Content-Length':end-start+1,'Accept-Ranges':'bytes',...(range?{'Content-Range':`bytes ${start}-${end}/${asset.length}`}:{})});return response.end(asset.subarray(start,end+1));
  }
  if(name==='/content-v2.json'||name==='/content-v2-start.json')return send('application/json',JSON.stringify(fixture));
  const file=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){response.writeHead(404);return response.end()}
  send(({'.js':'text/javascript','.html':'text/html','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.mp4':'video/mp4'})[path.extname(file)]||'application/octet-stream',fs.readFileSync(file));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
const executablePath=[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser'].filter(Boolean).find(file=>fs.existsSync(file));
assert(executablePath);
const browser=await puppeteer.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.setRequestInterception(true);
page.on('request',r=>r.url().startsWith(origin)||r.url().startsWith('blob:')||r.url().startsWith('data:')?r.continue():r.abort());
await page.evaluateOnNewDocument(()=>{
  if(window.top!==window||!/^https?:/.test(location.protocol))return;
  localStorage.setItem('vedator-ui-language-v1','cz');
  localStorage.setItem('vedator-youtube-enabled-v1','false');
  localStorage.setItem('vedator-local-dubbing-voices-v1',JSON.stringify({cs:'Local Czech second|cs-CZ'}));
  Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{
    getVoices:()=>[{name:'Local Czech test',lang:'cs-CZ',localService:true,default:true},{name:'Local Czech second',lang:'cs-CZ',localService:true},{name:'Remote Czech',lang:'cs-CZ',localService:false},{name:'Local Slovak test',lang:'sk-SK',localService:true},{name:'Remote English',lang:'en-US',localService:false,default:true},{name:'Local English test',lang:'en-GB',localService:true}],
    speak:u=>{window.__spoken.push({text:u.text,lang:u.lang,rate:u.rate});window.__utterance=u},
    cancel:()=>{window.__cancels++}
  }});
  Object.defineProperty(window,'SpeechSynthesisUtterance',{configurable:true,value:class{constructor(t){this.text=t}}});
  window.__spoken=[];window.__cancels=0;window.__wakeLocks=[];
  Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async()=>{const lock=new EventTarget();lock.released=false;lock.release=async()=>{lock.released=true;lock.dispatchEvent(new Event('release'))};window.__wakeLocks.push(lock);return lock}}});
  window.YT={Player:class {
    constructor(frame,{events}){this.frame=frame;this.events=events;this.time=0;this.state=-1;this.muted=false;window.__yt=this;queueMicrotask(()=>events.onReady({target:this}))}
    seekTo(t){this.time=t}getCurrentTime(){return this.time}getDuration(){return 2733}setPlaybackRate(){}
    playVideo(){this.state=1;this.events.onStateChange({data:1})}pauseVideo(){this.state=2;this.events.onStateChange({data:2})}
    getPlayerState(){return this.state}isMuted(){return this.muted}mute(){this.muted=true}unMute(){this.muted=false}
    destroy(){this.frame.remove()}
  }};
});
const selector='#video-dubbing-toggle-v2';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
try{
  await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
  await page.goto(origin+'/#episode=267');await page.waitForFunction(()=>document.documentElement.dataset.vedatorV2Ready==='1');
  await page.waitForSelector('.episode-card-v2[data-episode="267"] > .actions .play');
  await page.$eval('.episode-card-v2[data-episode="267"] > .actions .play',b=>b.click());
  await page.waitForFunction(()=>document.querySelector('#video-dubbing-toggle-v2')&&!document.querySelector('#video-dubbing-v2').hidden);
  await page.waitForFunction(()=>!document.querySelector('#video-dubbing-toggle-v2').disabled&&document.querySelector('#audio-v2').readyState>0);
  await page.evaluate(async t=>{const a=document.querySelector('#audio-v2');a.currentTime=t;await new Promise(r=>a.addEventListener('seeked',r,{once:true}));await a.play()},cues[5].end-.1);
  await page.click(selector);await page.waitForFunction(()=>window.__spoken.length>0);
  assert(await page.evaluate(()=>document.querySelector('#audio-v2').muted&&!window.__yt));
  const first=await page.evaluate(()=>window.__spoken.at(-1).rate);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));window.__utterance.onend()});
  await page.waitForFunction(()=>window.__spoken.length>=2);
  assert(Math.abs(first-await page.evaluate(()=>window.__spoken.at(-1).rate))<=.041,'Smooth tempo in hidden MP3');
  assert(await page.evaluate(()=>document.querySelector('#audio-v2').muted));
  const interrupted=await page.evaluate(()=>({time:document.querySelector('#audio-v2').currentTime,text:window.__utterance.text,spoken:window.__spoken.length}));
  await page.evaluate(()=>window.__utterance.onerror());
  await page.waitForFunction(()=>{const a=document.querySelector('#audio-v2');return a.paused&&!a.seeking&&!document.querySelector('#video-dubbing-status-v2').hidden});
  assert(await page.evaluate(t=>document.querySelector('#audio-v2').currentTime<=t+4.05,interrupted.time),'Hidden TTS failure cannot silently consume MP3');
  assert.equal(await page.$eval(selector,b=>b.getAttribute('aria-pressed')),'true');
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});document.dispatchEvent(new Event('visibilitychange'))});
  await page.waitForFunction(n=>!document.querySelector('#audio-v2').paused&&window.__spoken.length>n,{},interrupted.spoken);
  assert.equal(await page.evaluate(()=>window.__utterance.text),interrupted.text,'Return repeats unfinished sentence');
  await page.click(selector);assert(!await page.evaluate(()=>document.querySelector('#audio-v2').muted));await page.evaluate(()=>{window.__spoken.length=0});
  await page.click('#player-video-v2');
  await page.waitForFunction(()=>window.__yt&&document.querySelector('#video-dubbing-toggle-v2')&&!document.querySelector('#video-dubbing-toggle-v2').disabled);
  assert.equal(await page.$$eval('#video-dubbing-voice-v2,#video-dubbing-language-v2',x=>x.length),0,'No dubbing dropdowns');
  await page.evaluate(()=>window.__yt.playVideo());
  await page.waitForFunction(()=>window.__yt.getPlayerState()===1);
  await page.evaluate(t=>{window.__yt.time=t},cues[5].end-.1);
  await page.click(selector);
  await page.waitForFunction(()=>window.__spoken.length>0);
  assert.equal(await page.evaluate(()=>window.__spoken[0].text),cues.slice(4,6).map(c=>c.text.cs.replace(/\s+/gu,' ').trim()).join(' '));
  assert(await page.evaluate(()=>window.__yt.muted));
  for(const [width,font] of [[320,16],[360,16],[390,20],[1280,16]]){
    await page.setViewport({width,height:844,isMobile:true,hasTouch:true});
    await page.evaluate(font=>document.documentElement.style.fontSize=font+'px',font);
    const layout=await page.evaluate(()=>{
      const selectors=['#player-v2','#player-video-panel-v2','#video-dubbing-toggle-v2','#player-caption-toggle-v2','#player-caption-reader-button-v2','#player-media-controls-v2'];
      return Object.fromEntries(selectors.map(s=>{const el=document.querySelector(s);if(!el)return [s,[-999,-999,0,0,0]];const r=el.getBoundingClientRect();return [s,[r.left,r.right,r.width,el.clientWidth,el.scrollWidth]]}));
    });
    for(const [name,[left,right,w,client,scroll]] of Object.entries(layout))assert(w>0&&left>=-1&&right<=width+1&&scroll<=client+2,JSON.stringify({name,width,font,layout}));
  }
  const style=await page.evaluate(()=>{const a=getComputedStyle(document.querySelector('#video-dubbing-toggle-v2')),b=getComputedStyle(document.querySelector('#player-caption-toggle-v2'));return ['backgroundColor','borderRadius','borderColor','fontSize','fontWeight','minHeight','color'].map(k=>[k,a[k],b[k]])});
  assert(style.every(([,a,b])=>a===b),JSON.stringify(style));
  assert(await page.evaluate(()=>document.querySelector('#video-dubbing-status-v2').hidden));
  const old=await page.evaluate(()=>window.__cancels);
  await page.evaluate(()=>{window.__yt.time+=.3});await wait(250);
  assert.equal(await page.evaluate(()=>window.__cancels),old,'Do not cut off sentence at caption boundary');
  await page.evaluate(()=>window.__utterance.onend());await page.waitForFunction(()=>window.__spoken.length>=2);
  assert.equal(await page.evaluate(()=>window.__spoken.at(-1).text),cues[6].text.cs.replace(/\s+/gu,' ').trim());
  await page.evaluate(()=>window.__yt.pauseVideo());const count=await page.evaluate(()=>window.__spoken.length);await wait(300);
  assert.equal(await page.evaluate(()=>window.__spoken.length),count);
  await page.evaluate(()=>window.__yt.playVideo());await page.waitForFunction(n=>window.__spoken.length>n,{},count);
  await page.click('.language-v2 [data-lang=sk]');
  assert(await page.evaluate(()=>window.__yt.muted));
  await page.waitForFunction(()=>window.__spoken.at(-1).lang==='sk-SK');
  await page.evaluate(()=>window.__utterance.onerror());
  assert(!await page.evaluate(()=>window.__yt.muted),'Broken voice restores original sound');
  assert.equal(await page.$eval(selector,b=>b.getAttribute('aria-pressed')),'true');await page.click(selector);
  await page.click('#player-caption-toggle-v2');
  assert.equal(await page.$eval('#player-caption-toggle-v2',b=>b.getAttribute('aria-pressed')),'false');
  await page.click(selector);await page.waitForFunction(()=>window.__yt.muted);
  assert.equal(await page.$eval('#player-caption-toggle-v2',b=>b.getAttribute('aria-pressed')),'false');
  await page.waitForFunction(()=>{const v=document.querySelector('.vedator-caption-wake-video');return v?.readyState>=2&&!v.paused&&window.__wakeLocks.some(l=>!l.released)});
  const wakeTime=await page.$eval('.vedator-caption-wake-video',v=>v.currentTime);
  await wait(550);assert.notEqual(await page.$eval('.vedator-caption-wake-video',v=>v.currentTime),wakeTime,'Actual silent loop advances with visual captions off');
  await page.click('#player-video-v2');await page.waitForFunction(()=>document.querySelector('#audio-v2').readyState>0&&document.querySelector('#audio-v2').muted);
  assert.equal(await page.$eval(selector,b=>b.getAttribute('aria-pressed')),'true');
  await page.waitForFunction(()=>!!document.querySelector('.vedator-caption-wake-video'));
  await page.click(selector);assert(!await page.$eval('#audio-v2',a=>a.muted));
  await page.waitForFunction(()=>!document.querySelector('.vedator-caption-wake-video')&&window.__wakeLocks.every(l=>l.released));
  assert.equal(errors.length,0,errors.join('\n'));
  await page.goto(origin+'/#episode=267');await page.waitForFunction(()=>document.documentElement.dataset.vedatorV2Ready==='1');
  assert.equal(await page.evaluate(()=>document.querySelector('#video-dubbing-toggle-v2')?.getAttribute('aria-pressed')||'false'),'false','Explicit opt-out remains off after reload');
  englishFixture=true;fixture.episodes=[{...englishEpisode,enclosure:'/dubbing-test-audio'}];
  await page.goto(origin+'/?english-pilot=1#episode=367');await page.waitForFunction(()=>document.documentElement.dataset.vedatorV2Ready==='1');
  await page.waitForSelector('.episode-card-v2[data-episode="367"] > .actions .play');await page.$eval('.episode-card-v2[data-episode="367"] > .actions .play',b=>b.click());
  await page.waitForFunction(()=>document.querySelector('#audio-v2').readyState>0&&!document.querySelector('#video-dubbing-english-v2').hidden);
  await page.evaluate(async t=>{const a=document.querySelector('#audio-v2');a.currentTime=t;await new Promise(r=>a.addEventListener('seeked',r,{once:true}));await a.play()},englishCues[0].start+.05);
  await page.click('#video-dubbing-english-v2');await page.waitForFunction(()=>window.__spoken.at(-1)?.lang==='en-GB');
  assert(await page.evaluate(text=>window.__spoken.at(-1).text.startsWith(text),englishCues[0].text.en.replace(/\s+/gu,' ').trim()));
  assert.equal(await page.$eval('#player-caption-track-v2',x=>x.value),'off');
  assert(await page.$eval('#audio-v2',a=>a.muted));
  for(const width of [320,360,390,1280]){await page.setViewport({width,height:844,isMobile:true,hasTouch:true});for(const id of ['#video-dubbing-toggle-v2','#video-dubbing-english-v2','#player-caption-track-v2','#player-caption-reader-button-v2']){const r=await page.$eval(id,b=>{const r=b.getBoundingClientRect();return [r.left,r.right,r.width]});assert(r[0]>=-1&&r[1]<=width+1&&r[2]>0,JSON.stringify({id,width,r}))}}
  // EN narration uses whole sentences, and Czech/Slovak subtitles must
  // follow the actual spoken word boundary rather than native media time.
  const normalized=s=>s.replace(/\s+/gu,' ').trim();
  const waitCaption=(selector,value)=>page.waitForFunction((sel,v)=>document.querySelector(sel)?.textContent.replace(/\s+/gu,' ').trim()===v,{timeout:6000},selector,normalized(value));
  const groupText=englishCues.slice(2,4).map(c=>normalized(c.text.en)).join(' '),secondOffset=normalized(englishCues[2].text.en).length+1;
  const inline='#player-caption-text-v2',overlay='#player-video-caption-v2',reader='#player-caption-reader-text-v2';
  await page.select('#player-caption-track-v2','auto');
  await page.evaluate(async t=>{const a=document.querySelector('#audio-v2');window.__oldEnglishUtterance=window.__utterance;a.currentTime=t;await new Promise(r=>a.addEventListener('seeked',r,{once:true}));await a.play()},englishCues[2].start+.05);
  await page.waitForFunction(expected=>window.__utterance?.text===expected,{},groupText);
  assert.equal(await page.$eval(inline,n=>n.textContent),'','Do not show the translated cue before voice starts');
  await page.evaluate(()=>{window.__utterance.onstart();window.__utterance.onboundary({name:'word',charIndex:0})});
  await waitCaption(inline,englishCues[2].text.cs);
  await page.evaluate(offset=>window.__utterance.onboundary({name:'word',charIndex:offset}),secondOffset);
  await waitCaption(inline,englishCues[3].text.cs);
  assert(await page.$eval('#audio-v2',(a,t)=>a.currentTime<t,englishCues[3].start),'Czech cue follows the English boundary ahead of the muted media clock');
  await page.evaluate(()=>window.__oldEnglishUtterance.onboundary?.({name:'word',charIndex:0}));
  await waitCaption(inline,englishCues[3].text.cs);
  await page.click('.language-v2 [data-lang=sk]');
  await waitCaption(inline,englishCues[3].text.sk);
  assert.equal(await page.evaluate(()=>window.__utterance.lang),'en-GB','Switching subtitles does not switch the English voice');
  await page.select('#player-caption-track-v2','en');await waitCaption(inline,englishCues[3].text.en);
  await page.select('#player-caption-track-v2','auto');await waitCaption(inline,englishCues[3].text.sk);
  // The listening reader follows the same current part, not the native clock.
  await page.click('#player-caption-reader-button-v2');await waitCaption(reader,englishCues[3].text.sk);
  await page.evaluate(()=>document.querySelector('#caption-reader-close-v2').click());
  await page.waitForFunction(()=>document.querySelector('#player-caption-reader-overlay-v2').hidden);
  await page.click('#video-dubbing-english-v2');assert(!await page.$eval('#audio-v2',a=>a.muted));
  await page.evaluate(async t=>{const a=document.querySelector('#audio-v2');a.currentTime=t;await new Promise(r=>a.addEventListener('seeked',r,{once:true}));await a.play()},englishCues[4].start+.1);
  await waitCaption(inline,englishCues[4].text.sk);
  // A local engine without word-boundary events falls back to the learned
  // speech velocity, still independent of the video position. The test video
  // clock is deliberately stationary inside the first cue.
  await page.click('#player-video-v2');await page.waitForFunction(()=>window.__yt&&document.querySelector('#video-dubbing-english-v2')&&!document.querySelector('#video-dubbing-english-v2').hidden);
  await page.evaluate(t=>{window.__yt.time=t;window.__yt.playVideo()},englishCues[2].start+.05);
  await page.click('#video-dubbing-english-v2');await page.waitForFunction(expected=>window.__utterance?.text===expected&&window.__yt.muted,{},groupText);
  await page.evaluate(()=>window.__utterance.onstart());await waitCaption(overlay,englishCues[2].text.sk);
  await waitCaption(overlay,englishCues[3].text.sk);
  assert(await page.evaluate(t=>window.__yt.time<t,englishCues[3].start),'No-boundary fallback uses voice duration, not video position');
  await page.click('#video-dubbing-english-v2');assert(!await page.evaluate(()=>window.__yt.muted));
  await waitCaption(overlay,englishCues[2].text.sk);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('English dubbing synced to actual CS/SK/EN captions in MP3, video and reader; word events, fallback, stale events, and original timing after opt-out OK.');
  console.log('English pilot and actual foreground silent video with independent captions OK.');
  console.log('Experimental dubbing browser OK: episode 267 actual captions, mock local voices/video clock, 320/360/390/1280 layout, mute, pause, language and error recovery.');
}finally{await browser.close();await new Promise(r=>server.close(r))}
