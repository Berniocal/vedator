import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const root=process.cwd(),require=createRequire(path.join(process.env.VEDATOR_TEST_DEPS||root,'package.json'));
const puppeteer=require('puppeteer-core'),{default:chromium}=await import(pathToFileURL(require.resolve('@sparticuz/chromium')));
const privateBytes=fs.readFileSync(process.env.VEDATOR_PRIVATE_TRACK||'captions/episode-242.json');
const source=JSON.parse(fs.readFileSync('content-v2.json','utf8'));
const numbers=[242];
const workingDraft=process.env.VEDATOR_LAYOUT_WORKING_DRAFT==='1';
const unregisteredFinal=process.env.VEDATOR_LAYOUT_UNREGISTERED_FINAL==='1';
const layoutReviewPath='captions/source/episode-242-layout-overrides.json';
const layoutReview=fs.existsSync(layoutReviewPath)?JSON.parse(fs.readFileSync(layoutReviewPath,'utf8')):null;
const originalInherentWraps=layoutReview?.inherentNaturalWraps||[];
if(layoutReview&&!workingDraft)assert.equal(crypto.createHash('sha256').update(privateBytes||fs.readFileSync('captions/episode-242.json')).digest('hex'),layoutReview.captionSha256,'Natural-wrap review must apply to the exact caption track');
function workingWrap(text){
 return text;
 const choices=[...text.matchAll(/ /g)].map(m=>m.index).filter(i=>i<=48&&text.length-i-1<=48&&!/(?:^| )[aikosuvz]$/i.test(text.slice(0,i))&&text.slice(0,i).split(' ').length>1&&text.slice(i+1).split(' ').length>1);
 if(!choices.length)return text;
 choices.sort((a,b)=>Math.abs(a-(text.length-1)/2)-Math.abs(b-(text.length-1)/2));
 return text.slice(0,choices[0])+'\n'+text.slice(choices[0]+1);
}
const captions=Object.fromEntries(numbers.map(n=>[n,workingDraft?{version:1,episode:n,guid:source.episodes.find(e=>e.number===n).id,youtubeId:source.episodes.find(e=>e.number===n).youtubeId,cues:JSON.parse(fs.readFileSync(process.env.VEDATOR_LAYOUT_FIXTURE||'captions/source/episode-'+n+'-manual-bilingual-draft.json','utf8')).cues.map(c=>({start:c.sourceStart,end:c.sourceEnd,text:Object.fromEntries(Object.entries(c.text).map(([lang,text])=>[lang,workingWrap(text)]))}))}:JSON.parse(privateBytes||fs.readFileSync('captions/episode-'+n+'.json','utf8'))]));
const sourceEnds=captions[242].presentation?.sourceEnds;
const inherentWraps=Array.isArray(sourceEnds)?sourceEnds.flatMap((hi,i)=>
  hi-(sourceEnds[i-1]??0)===1?originalInherentWraps.filter(c=>c.cue===hi).map(c=>({...c,cue:i+1})):[]):originalInherentWraps;
const reviewedSegments=process.env.VEDATOR_LAYOUT_REVIEWED_SEGMENTS==='1'?JSON.parse(fs.readFileSync('captions/source/episode-242-segmentation-review.json','utf8')):null;
if(reviewedSegments)assert(workingDraft,'Text-only reviewed-segment preview requires the explicit working fixture');
const layoutCues=reviewedSegments?reviewedSegments.groups.flatMap(g=>g.parts.map(text=>({text}))):captions[242].cues;
const audio=Object.fromEntries(numbers.map(n=>[n,fs.readFileSync(path.join(process.env.VEDATOR_CAPTION_AUDIO,'episode-'+n+'.mp3'))]));
const diagnostics=process.env.VEDATOR_CAPTION_DIAGNOSTIC==='1';
let base;
const errors=[],failures=[];
const check=(condition,label,detail)=>{if(!condition){failures.push({label,detail});if(!diagnostics)assert(condition,label+' '+JSON.stringify(detail))}};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),name=url.pathname;
  if(name==='/sw.js'){res.setHeader('Content-Type','text/javascript');res.end('');return}
  if((workingDraft||process.env.VEDATOR_PRIVATE_TRACK)&&name==='/captions/episode-242.json'){
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(captions[242]));return;
  }
  if(name==='/content-v2.json'){
    const data={...source,episodes:source.episodes.filter(e=>numbers.includes(e.number)).map(e=>({...e,enclosure:base+'/episode-'+e.number+'.mp3',...((workingDraft||unregisteredFinal)?{captionFile:'captions/episode-'+e.number+'.json'}:{})})),series:[],questions:[]};
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
  }
  if(name==='/audio-seek-index.json'){
    const data=JSON.parse(fs.readFileSync(process.env.VEDATOR_PRIVATE_SEEK||'audio-seek-index.json','utf8'));
    const entries=Object.fromEntries(numbers.map(n=>[base+'/episode-'+n+'.mp3',data.entries[source.episodes.find(e=>e.number===n).enclosure]]).filter(([,entry])=>entry));
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({version:1,entries}));return;
  }
  const match=name.match(/^\/(?:audio\/)?episode-(\d+)\.mp3$/);
  if(name==='/episode-5.mp3'){res.writeHead(503);res.end('Simulated unavailable original episode 5 CDN');return}
  if(match&&numbers.includes(Number(match[1]))){
    const bytes=audio[match[1]],range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    let start=range?Number(range[1]):0,end=range&&range[2]?Math.min(bytes.length-1,Number(range[2])):bytes.length-1;
    if(start>=bytes.length){res.writeHead(416);res.end();return}
    res.writeHead(range?206:200,{'Content-Type':'audio/mpeg','Content-Length':end-start+1,'Accept-Ranges':'bytes',...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+bytes.length}:{})});
    res.end(req.method==='HEAD'?undefined:bytes.subarray(start,end+1));return;
  }
  const file=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return}
  let bytes=fs.readFileSync(file);
  if(name==='/app-v2.js'){
    let code=bytes.toString();
    const marker='  function syncYoutubeCaptions(){';
    assert(code.includes(marker));
    code=code.replace(marker,String.raw`  window.__captionTest={
      open:(number,start=0,continuous=false)=>{
        const available=[...state.data.episodes].sort((a,b)=>a.number-b.number);
        const index=available.findIndex(e=>e.number===number),episode=available[index];
        const items=[episode,available[(index+1)%available.length]].map(e=>({episode:e,ref:epRef(e.number)}));
        youtubeEnabled=false;
        return openPlayback(episode,{start,autoplay:true,context:continuous?{type:'episodes',label:'Test',index:0,items}:null});
      },
      clock:playbackClock,sync:syncYoutubeCaptions,seek:seekPlayback,language:setLanguage,
      part:()=>continuousPlayer?.part(),engine:()=>continuousPlayer,
      video:toggleYoutubePlayback,
      reader:enterCaptionReader,exitReader:exitCaptionReader,renderReader:(value,scale)=>{captionReaderScale=scale;captionReaderValue=value;layoutCaptionReader()}
    };
`+marker);
    bytes=Buffer.from(code);
  }
  res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.json':'application/json','.mp4':'video/mp4','.svg':'image/svg+xml','.png':'image/png'})[path.extname(file)]||'application/octet-stream');res.end(bytes);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||await chromium.executablePath(),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--single-process','--no-zygote','--disable-gpu','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage();await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith(base)||r.url().startsWith('blob:')||r.url().startsWith('data:')?r.continue():r.abort());
page.on('pageerror',e=>errors.push(e.message));
await page.evaluateOnNewDocument(()=>{
  window.__wakeRequests=0;window.__wakeReleases=0;window.__wakeLocks=[];
  Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async()=>{
    window.__wakeRequests++;const lock=new EventTarget();lock.released=false;lock.release=async()=>{if(lock.released)return;lock.released=true;window.__wakeReleases++;lock.dispatchEvent(new Event('release'))};window.__wakeLocks.push(lock);return lock;
  }}});
  class Player{
    constructor(frame,{events}){this.events=events;this.frame=frame;this.time=0;window.__yt=this;queueMicrotask(()=>events.onReady({target:this}))}
    seekTo(t){this.time=t}getCurrentTime(){return this.time}getDuration(){return 944.43102}setPlaybackRate(){}
    playVideo(){this.events.onStateChange({data:1})}pauseVideo(){this.events.onStateChange({data:2})}destroy(){this.frame.remove()}
  }
  window.YT={Player};
});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
try{
 await page.goto(base+'/index.html',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.documentElement.dataset.vedatorV2Ready==='1');
 assert.equal(crypto.createHash('sha256').update(audio[242]).digest('hex'),captions[242].source.audioSha256);
 assert.equal(source.episodes.find(e=>e.number===242).enclosure,captions[242].source.audio);
 const track=captions[242].cues;const checks=[];
 const gap=track.findIndex((c,i)=>i+1<track.length&&c.end<track[i+1].start);assert(gap>=0);
 const samples=[track[0].start+.15,...[.17,.35,.55,.72,.90].map(f=>{const c=track[Math.floor(f*track.length)];return (c.start+c.end)/2}),track.at(-1).end-.15,(track[gap].end+track[gap+1].start)/2];
 const norm=s=>s.replace(/\s+/g,' ').trim();
 for(const lang of ['cs','sk']){
  await page.$eval('.language-v2 [data-lang="'+(lang==='cs'?'cz':'sk')+'"]',b=>b.click());
  await page.evaluate(()=>window.__captionTest.open(242));
  await page.waitForFunction(()=>document.getElementById('audio-v2').readyState>=2);
  await page.evaluate(()=>document.getElementById('audio-v2').pause());
  for(const time of samples){
   await page.evaluate(t=>{document.getElementById('audio-v2').currentTime=t},time);
   await page.waitForFunction(()=>!document.getElementById('audio-v2').seeking&&window.__captionTest.clock().ready);
   const v=await page.evaluate(()=>{window.__captionTest.sync();return {clock:window.__captionTest.clock().time,text:document.getElementById('player-caption-text-v2').textContent}});
   const expected=track.find(c=>c.start<=v.clock&&v.clock<c.end)?.text[lang]||'';
   assert(Math.abs(v.clock-time)<.15,JSON.stringify({lang,time,v}));
   assert.equal(norm(v.text),norm(expected),JSON.stringify({lang,time,v,expected}));
   checks.push({mode:'native MP3',lang,time,clock:v.clock,match:true,isProgramGap:!expected});
  }
  // Native position is in a gap; select a real speech block before trying reader.
  await page.evaluate(t=>{document.getElementById('audio-v2').currentTime=t},samples[2]);
  await page.waitForFunction(()=>!document.getElementById('audio-v2').seeking);
  await page.evaluate(()=>{window.__captionTest.sync();window.__captionTest.reader()});
  await wait(100);
  const reader=await page.evaluate(()=>({inline:document.getElementById('player-caption-text-v2').textContent,reader:document.getElementById('player-caption-reader-text-v2').textContent}));
  assert.equal(norm(reader.reader),norm(reader.inline));checks.push({mode:'reader text clock only (layout separately tested)',lang,match:true});
  await page.evaluate(()=>window.__captionTest.exitReader());
  await page.evaluate(()=>window.__captionTest.video());await page.waitForFunction(()=>window.__yt);
  for(const time of samples){await page.evaluate(t=>{window.__yt.time=t;window.__captionTest.sync()},time);
   const actual=await page.$eval('#player-video-caption-v2',n=>n.textContent);
   const expected=track.find(c=>c.start<=time&&time<c.end)?.text[lang]||'';
   assert.equal(norm(actual),norm(expected));checks.push({mode:'simulated YouTube player clock (not independent acoustic proof)',lang,time,match:true});
  }
  await page.evaluate(t=>window.__captionTest.open(242,t,true),samples[4]);
  await page.waitForFunction(()=>window.__captionTest.clock().ready&&window.__captionTest.clock().time>10,{timeout:30000});
  const mse=await page.evaluate(()=>{const a=document.getElementById('audio-v2');a.pause();window.__captionTest.sync();return {clock:window.__captionTest.clock().time,approximate:window.__captionTest.part()?.approximate,partStart:window.__captionTest.part()?.start,text:document.getElementById('player-caption-text-v2').textContent}});
  assert(!mse.approximate);assert(Math.abs(mse.clock-samples[4])<2);
  assert.equal(norm(mse.text),norm(track.find(c=>c.start<=mse.clock&&mse.clock<c.end)?.text[lang]||''));
  checks.push({mode:'MSE exact index seek',lang,target:samples[4],mse});
 }
 assert.equal(errors.length,0);
 console.log(JSON.stringify({episode:242,trackHash:crypto.createHash('sha256').update(privateBytes).digest('hex'),audioHash:captions[242].source.audioSha256,checks,pageErrors:errors},null,2))
}finally{await browser.close();server.close()}
