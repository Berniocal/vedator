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
const fixture={...content,episodes:[episode],questions:[],series:[]};
let origin;
const server=http.createServer((request,response)=>{
  const name=new URL(request.url,origin).pathname;
  const send=(type,body)=>{response.setHeader('content-type',type);response.end(body)};
  if(name==='/sw.js')return send('text/javascript','');
  if(name==='/content-v2.json'||name==='/content-v2-start.json')return send('application/json',JSON.stringify(fixture));
  const file=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){response.writeHead(404);return response.end()}
  send(({'.js':'text/javascript','.html':'text/html','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'})[path.extname(file)]||'application/octet-stream',fs.readFileSync(file));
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
  Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{
    getVoices:()=>[{name:'Local Czech test',lang:'cs-CZ',localService:true,default:true},{name:'Local Czech second',lang:'cs-CZ',localService:true},{name:'Remote Czech',lang:'cs-CZ',localService:false},{name:'Local Slovak test',lang:'sk-SK',localService:true}],
    speak:u=>{window.__spoken.push({text:u.text,lang:u.lang,rate:u.rate});window.__utterance=u},
    cancel:()=>{window.__cancels++}
  }});
  Object.defineProperty(window,'SpeechSynthesisUtterance',{configurable:true,value:class{constructor(t){this.text=t}}});
  window.__spoken=[];window.__cancels=0;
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
  await page.click(selector);
  await page.waitForFunction(()=>window.__yt&&document.querySelector('#video-dubbing-toggle-v2')&&!document.querySelector('#video-dubbing-toggle-v2').disabled);
  assert.equal(await page.$$eval('#video-dubbing-voice-v2 option',x=>x.length),2);
  await page.select('#video-dubbing-voice-v2','Local Czech second|cs-CZ');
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
      const selectors=['#player-v2','#player-video-panel-v2','#video-dubbing-v2','#video-dubbing-language-v2','#video-dubbing-voice-v2','#video-dubbing-toggle-v2','#video-dubbing-status-v2','#player-media-controls-v2'];
      return Object.fromEntries(selectors.map(s=>{const el=document.querySelector(s);if(!el)return [s,[-999,-999,0,0,0]];const r=el.getBoundingClientRect();return [s,[r.left,r.right,r.width,el.clientWidth,el.scrollWidth]]}));
    });
    for(const [name,[left,right,w,client,scroll]] of Object.entries(layout))assert(w>0&&left>=-1&&right<=width+1&&scroll<=client+2,JSON.stringify({name,width,font,layout}));
  }
  const old=await page.evaluate(()=>window.__cancels);
  await page.evaluate(()=>{window.__yt.time+=.3});await wait(250);
  assert.equal(await page.evaluate(()=>window.__cancels),old,'Do not cut off sentence at caption boundary');
  await page.evaluate(()=>window.__utterance.onend());await page.waitForFunction(()=>window.__spoken.length>=2);
  assert.equal(await page.evaluate(()=>window.__spoken.at(-1).text),cues[6].text.cs.replace(/\s+/gu,' ').trim());
  await page.evaluate(()=>window.__yt.pauseVideo());const count=await page.evaluate(()=>window.__spoken.length);await wait(300);
  assert.equal(await page.evaluate(()=>window.__spoken.length),count);
  await page.evaluate(()=>window.__yt.playVideo());await page.waitForFunction(n=>window.__spoken.length>n,{},count);
  await page.click(selector);assert(!await page.evaluate(()=>window.__yt.muted));
  await page.select('#video-dubbing-language-v2','sk');await page.click(selector);
  await page.waitForFunction(()=>window.__spoken.at(-1).lang==='sk-SK');
  await page.evaluate(()=>window.__utterance.onerror());
  assert(!await page.evaluate(()=>window.__yt.muted),'Broken voice restores original sound');
  assert.equal(errors.length,0,errors.join('\n'));
  await page.goto(origin+'/#episode=267');await page.waitForFunction(()=>document.documentElement.dataset.vedatorV2Ready==='1');
  assert.equal(await page.evaluate(()=>document.querySelector('#video-dubbing-toggle-v2')?.getAttribute('aria-pressed')||'false'),'false','Reload never opts in to dubbing automatically');
  console.log('Experimental dubbing browser OK: episode 267 actual captions, mock local voices/video clock, 320/360/390/1280 layout, mute, pause, language and error recovery.');
}finally{await browser.close();await new Promise(r=>server.close(r))}
