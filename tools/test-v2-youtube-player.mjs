import fs from 'node:fs';
import assert from 'node:assert/strict';
import {JSDOM,VirtualConsole} from 'jsdom';
import './test-video-catalog.mjs';
const html=fs.readFileSync('index.html','utf8'),app=fs.readFileSync('app-v2.js','utf8'),data=JSON.parse(fs.readFileSync('content-v2.json','utf8'));
const mappings=JSON.parse(fs.readFileSync('episode-videos.json','utf8'));
const captions=JSON.parse(fs.readFileSync('captions/episode-1.json','utf8'));
const captionAt=(time,lang)=>captions.cues.find(c=>c.start<=time&&time<c.end)?.text[lang]||'';
const unavailable=data.episodes.find(e=>!e.youtubeId);assert(unavailable);
const fixtureNumbers=new Set([1,2,3,4,10,11,142,1642,1701,1715,366,367,unavailable.number]);
const fixture={...data,episodes:data.episodes.filter(e=>fixtureNumbers.has(e.number)),series:[],questions:[]};
const wait=()=>new Promise(resolve=>setTimeout(resolve,25));
async function boot(storage={},api=true,captionMode='ok',nativeMode='ready',dubbingTest=false){
  const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e));
  const dom=new JSDOM(html,{url:'https://example.test/vedator/'+(dubbingTest?'?dabing=1':''),runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc}),w=dom.window;
  for(const [key,value] of Object.entries(storage))w.localStorage.setItem(key,value);
  w.localStorage.setItem('vedator-ui-language-v1','cz');
  w.XMLHttpRequest=class{open(){}send(){queueMicrotask(()=>{this.status=200;this.responseText=JSON.stringify(fixture);this.onload()})}};
  const captionRequests=[];let resolveCaptions;
  w.fetch=async url=>{
    if(String(url).includes('captions/')){
      captionRequests.push(String(url));
      if(captionMode==='delay')await new Promise(resolve=>{resolveCaptions=resolve});
      return {ok:captionMode!=='error',status:captionMode==='error'?404:200,json:async()=>JSON.parse(fs.readFileSync(String(url).replace(/^\.\//,''),'utf8'))};
    }
    return {ok:true,json:async()=>fixture};
  };w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.matchMedia=()=>({matches:false,addEventListener(){}});w.alert=()=>{};
  w.HTMLCanvasElement.prototype.getContext=()=>({font:'',measureText:value=>({width:value.length*9})});
  const media=w.HTMLMediaElement.prototype;
  Object.defineProperty(media,'paused',{get(){return this._paused!==false}});
  Object.defineProperty(media,'duration',{get(){return this._loaded?1800:NaN}});
  Object.defineProperty(media,'readyState',{get(){return this._loaded?4:0}});
  media.pause=function(){const wasPlaying=!this.paused;this._paused=true;if(wasPlaying)this.dispatchEvent(new w.Event('pause'))};
  media.play=function(){this._paused=false;this.dispatchEvent(new w.Event('play'));return Promise.resolve()};
  media.load=function(){this._loaded=false;this.currentTime=0;const version=this._version=(this._version||0)+1;if(this.getAttribute('src')){const finish=()=>{if(version!==this._version)return;this._loaded=true;this.dispatchEvent(new w.Event('loadedmetadata'))};if(nativeMode==='delay')this._resolveMetadata=finish;else queueMicrotask(finish)}};
  const spoken=[],voiceList=[
    {name:'Remote Czech',lang:'cs-CZ',localService:false,default:true},
    {name:'Local Czech',lang:'cs-CZ',localService:true,default:true},
    {name:'Local Czech 2',lang:'cs-CZ',localService:true,default:false},
    {name:'Local Slovak',lang:'sk-SK',localService:true,default:false},
    {name:'Remote English',lang:'en-US',localService:false,default:true},
    {name:'Local English',lang:'en-GB',localService:true,default:false}
  ];let cancelled=0;
  const wakeLocks=[];
  if(dubbingTest){
    Object.defineProperty(w.navigator,'wakeLock',{configurable:true,value:{request:async()=>{const lock=new w.EventTarget();lock.released=false;lock.release=async()=>{lock.released=true;lock.dispatchEvent(new w.Event('release'))};wakeLocks.push(lock);return lock}}});
    w.SpeechSynthesisUtterance=class{constructor(t){this.text=t}};
    w.speechSynthesis={getVoices:()=>voiceList,speak:u=>{spoken.push(u)},cancel:()=>{cancelled++}};
  }
  const players=[];
  class Player{
    constructor(frame,{events}){this.frame=frame;this.events=events;this.time=0;this.destroyed=false;this.paused=true;this.muted=false;this.playerState=-1;players.push(this);}
    ready(){this.events.onReady({target:this});}
    emit(value){this.playerState=value;this.events.onStateChange({target:this,data:value});}
    playVideo(){this.paused=false;this.emit(1)}
    pauseVideo(){this.paused=true;this.emit(2)}
    seekTo(time){if(!this.delaySeek)this.time=time;this.lastSeek=time}
    setPlaybackRate(speed){this.speed=speed}
    getPlayerState(){return this.playerState}
    isMuted(){return this.muted}mute(){this.muted=true}unMute(){this.muted=false}
    getCurrentTime(){return this.time}
    getDuration(){return 1800}
    destroy(){this.destroyed=true;this.frame.remove()}
  }
  if(api)w.YT={Player};
  const ready=new Promise(resolve=>w.addEventListener('vedator-v2-ready',resolve,{once:true}));
  w.eval(app);w.document.dispatchEvent(new w.Event('DOMContentLoaded'));await ready;await wait();
  const $=selector=>w.document.querySelector(selector),audio=$('#audio-v2');
  const sort=$('#parity-sort-v2');sort.value='old';sort.dispatchEvent(new w.Event('change',{bubbles:true}));await wait();
  async function play(n){$(`.episode-card-v2[data-episode="${n}"] > .actions .play`).click();await wait();}
  async function click(selector){$(selector).click();await wait();}
  async function captionLanguage(value){
    const toggle=$('#player-caption-toggle-v2');
    if(value==='off'){if(toggle.getAttribute('aria-pressed')==='true')toggle.click()}
    else{if(toggle.getAttribute('aria-pressed')==='false')toggle.click();$('.language-v2 [data-lang="'+(value==='sk'?'sk':'cz')+'"]').click()}
    await wait();
  }
  return {dom,w,$,audio,players,play,click,errors,spoken,voiceList,cancelled:()=>cancelled,captionLanguage,captionRequests,resolveCaptions:()=>resolveCaptions?.(),wakeLocks,snapshot:()=>Object.fromEntries(Object.keys(w.localStorage).map(k=>[k,w.localStorage.getItem(k)]))};
}
const t=await boot({'vedator-youtube-caption-language-v1':JSON.stringify('sk')});
try{
  assert(!t.$('#player-caption-language-v2'),'Caption language selector is removed');
  assert(!t.$('#video-dubbing-v2'),'No dubbing controls before opening an episode');
  await t.play(1);assert(!t.$('#player-video-v2').disabled);assert.equal(t.captionRequests.length,1,'MP3 captions load once when available');
  t.audio.currentTime=153.5;t.audio.dispatchEvent(new t.w.Event('timeupdate'));await wait();
  assert.equal(t.$('#player-caption-text-v2').textContent,captionAt(153.5,'cs'));
  await t.click('#player-video-v2');let player=t.players.at(-1),frame=t.$('#player-youtube-frame-v2');
  assert(frame.src.includes('/P_QuPTRbtc8?'));assert.equal(new URL(frame.src).searchParams.get('start'),'153');
  assert.equal(new URL(frame.src).searchParams.get('origin'),'https://example.test');
  assert.equal(frame.referrerPolicy,'strict-origin-when-cross-origin');assert(t.audio.paused);assert.equal(t.audio.getAttribute('src'),null);
  player.ready();await wait();assert(!player.paused);
  assert.equal(t.$('#player-video-caption-v2').textContent,captionAt(153.5,'cs'));
  const panel=t.$('#player-video-panel-v2'),fullscreenButton=t.$('#player-video-fullscreen-v2');
  let fullscreenElement=null;
  Object.defineProperty(t.w.document,'fullscreenElement',{configurable:true,get:()=>fullscreenElement});
  panel.requestFullscreen=async()=>{fullscreenElement=panel;t.w.document.dispatchEvent(new t.w.Event('fullscreenchange'))};
  t.w.document.exitFullscreen=async()=>{fullscreenElement=null;t.w.document.dispatchEvent(new t.w.Event('fullscreenchange'))};
  assert.equal(new URL(frame.src).searchParams.get('fs'),'0','Native iframe fullscreen must not hide the sibling captions');
  assert(!frame.allowFullscreen&&frame.allow.includes("fullscreen 'none'"),'Only the shared parent may request fullscreen');
  await t.click('#player-video-fullscreen-v2');
  assert.equal(fullscreenElement,panel);assert(panel.contains(frame)&&panel.contains(t.$('#player-video-caption-v2')));
  assert.equal(fullscreenButton.getAttribute('aria-pressed'),'true');assert.equal(t.$('#player-youtube-frame-v2'),frame);
  assert.equal(player.time,153.5);assert(!player.paused,'Fullscreen must preserve the current iframe, clock and playback');
  await t.w.document.exitFullscreen();await wait();
  assert(!panel.classList.contains('video-fullscreen-v2'));assert.equal(fullscreenButton.getAttribute('aria-pressed'),'false');
  panel.requestFullscreen=()=>Promise.reject(new Error('Fullscreen denied'));
  await t.click('#player-video-fullscreen-v2');
  assert(panel.classList.contains('video-fullscreen-v2'));assert(t.w.history.state.vedatorVideoFullscreen);
  t.w.document.dispatchEvent(new t.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await wait();
  assert(!panel.classList.contains('video-fullscreen-v2'));assert(!t.w.document.body.classList.contains('vedator-video-fullscreen'));
  assert.equal(t.$('#player-youtube-frame-v2'),frame,'Fullscreen fallback must never reparent or reload the iframe');
  await t.click('#player-video-fullscreen-v2');t.w.history.back();
  for(let retry=0;retry<30&&panel.classList.contains('video-fullscreen-v2');retry++)await wait();
  assert(!panel.classList.contains('video-fullscreen-v2'),'Back exits the fallback without leaving the application');
  panel.requestFullscreen=async()=>{fullscreenElement=panel;t.w.document.dispatchEvent(new t.w.Event('fullscreenchange'))};
  const seek=t.$('#player-seek-v2');seek.value='201';seek.dispatchEvent(new t.w.Event('change'));assert.equal(player.lastSeek,201);
  await t.captionLanguage('sk');assert.equal(t.$('#player-video-caption-v2').textContent,captionAt(201,'sk'));
  await t.captionLanguage('off');assert(t.$('#player-video-caption-v2').classList.contains('hidden'));assert(!player.paused,'Caption toggle never stops video');
  await t.captionLanguage('cs');await t.click('#player-forward10-v2');assert.equal(player.lastSeek,211);
  await t.click('#player-speed-v2');assert.equal(player.speed,1.25);
  await t.click('#player-video-fullscreen-v2');
  await t.click('#player-video-v2');assert(player.destroyed);assert(!t.$('#player-youtube-frame-v2'));
  assert.equal(fullscreenElement,null);assert(!t.w.document.body.classList.contains('vedator-video-fullscreen'),'Switching to MP3 exits video fullscreen');
  assert(t.audio.src.includes('podcast_ep1.mp3'));assert.equal(t.audio.currentTime,211);assert(!t.audio.paused);
  assert.equal(t.$('#player-caption-text-v2').textContent,captionAt(211,'cs'),'Existing MP3 captions survive the handoff');
  await t.click('#player-video-v2');player=t.players.at(-1);player.ready();await wait();
  await t.click('#player-video-fullscreen-v2');
  const requests=t.captionRequests.length;
  for(const number of [11,142,1642,1701,1715].filter(n=>!mappings.find(m=>m.episode===n)?.captionFile)){
    const mapping=mappings.find(e=>e.episode===number);assert(mapping);
    const stale=t.players.at(-1);await t.play(number);const current=t.players.at(-1);current.ready();await wait();
    assert(t.$('#player-youtube-frame-v2').src.includes('/'+mapping.youtubeId+'?'),`Correct video for internal episode ${number}`);
    assert.equal(fullscreenElement,panel,'Changing video episodes preserves the shared fullscreen parent');
    assert(t.$('#player-captions-v2').classList.contains('hidden'),'New video links do not create subtitle controls');
    stale.emit(0);await wait();assert(t.$('#player-youtube-frame-v2').src.includes('/'+mapping.youtubeId+'?'),'Old player callback cannot change a newer episode');
  }
  assert.equal(t.captionRequests.length,requests,'Video-only episodes must not request subtitle files');
  await t.play(unavailable.number);assert(t.$('#player-video-v2').disabled);assert(!t.$('#player-youtube-frame-v2'));assert(!t.audio.paused);
  assert.equal(t.w.localStorage.getItem('vedator-youtube-enabled-v1'),'true','Unavailable video does not erase preference');
  await t.play(11);player=t.players.at(-1);player.ready();await wait();player.events.onAutoplayBlocked();
  assert.equal(t.$('#player-play-v2').textContent,'▶');player.events.onError({data:150});
  assert(t.$('#player-video-status-v2 a').href.includes(mappings.find(e=>e.episode===11).youtubeId),'Unembeddable video offers its correct direct link');
  await wait();
  assert.equal(t.errors.length,0,t.errors.map(String).join('\n'));
}finally{await wait();t.dom.window.close()}
// A source can be switched again before MP3 metadata or YouTube readiness.
const delayed=await boot({'vedatorPlaybackProgressV1':JSON.stringify({'episode-1':{currentTime:153.5,duration:1800,completed:false}})},true,'ok','delay');
try{
  await delayed.play(1);assert.equal(delayed.audio.currentTime,0,'Decoder deliberately has no metadata yet');
  assert.equal(delayed.$('#player-current-v2').textContent,'2:33','Pending MP3 retains the intended shared time');
  await delayed.click('#player-video-v2');let player=delayed.players.at(-1);
  player.delaySeek=true;player.ready();await wait();assert.equal(player.lastSeek,153.5,'YouTube inherits the pending MP3 position');
  const actualNow=delayed.w.Date.now;delayed.w.Date.now=()=>actualNow()+5000;
  await delayed.click('#player-video-v2');delayed.w.Date.now=actualNow;
  assert.equal(delayed.$('#player-current-v2').textContent,'2:33','A stale zero from an unbuffered YouTube seek cannot replace the shared position');
  await delayed.click('#player-video-v2');player=delayed.players.at(-1);player.ready();await wait();
  player.time=275.25;await delayed.click('#player-play-v2');assert(player.paused);
  await delayed.click('#player-video-v2');assert(delayed.audio.paused,'Paused video stays paused as MP3');
  assert.equal(delayed.$('#player-current-v2').textContent,'4:35');
  await delayed.click('#player-video-v2');player=delayed.players.at(-1);player.ready();await wait();
  assert.equal(player.lastSeek,275.25);assert(player.paused,'Fast paused round trip preserves time and pause');
  await delayed.click('#player-caption-reader-button-v2');await delayed.click('#caption-reader-forward-v2');
  assert.equal(player.lastSeek,285.25,'Reader seeks the same YouTube clock');
  await delayed.click('#caption-reader-close-v2');await delayed.captionLanguage('sk');
  assert.equal(player.time,285.25,'Reader exit and application language keep the exact position');
  await delayed.captionLanguage('off');await delayed.captionLanguage('cs');assert.equal(player.time,285.25);
  await delayed.click('#player-video-v2');
  const seek=delayed.$('#player-seek-v2');seek.value='301';seek.dispatchEvent(new delayed.w.Event('change'));
  delayed.audio._resolveMetadata();await wait();assert.equal(delayed.audio.currentTime,301,'The latest seek wins when metadata eventually arrives');
  await delayed.click('#player-caption-reader-button-v2');await delayed.click('#caption-reader-forward-v2');
  assert.equal(delayed.audio.currentTime,311);await delayed.click('#caption-reader-close-v2');
  await delayed.click('#player-video-v2');player=delayed.players.at(-1);player.ready();await wait();
  assert.equal(player.lastSeek,311,'MP3 reader position transfers back into video');
  assert.equal(delayed.errors.length,0,delayed.errors.map(String).join('\n'));
}finally{delayed.dom.window.close()}
console.log('YouTube player OK: expanded regular/special episode catalog, exact iframe IDs, seek, language/off, MP3 handoff, video-only episodes, unavailable links and stale callbacks.');

if(mappings.find(m=>m.episode===366)?.captionFile){
  const actual=JSON.parse(fs.readFileSync('captions/episode-366.json','utf8'));
  const cue=actual.cues.find(c=>c.start>60&&c.end-c.start>1.5);
  const middle=(cue.start+cue.end)/2;
  const t366=await boot();
  try{
    await t366.play(366);
    assert.deepEqual(t366.captionRequests,['./captions/episode-366.json']);
    for(const lang of ['cs','sk']){
      await t366.captionLanguage(lang);
      t366.audio.currentTime=middle;t366.audio.dispatchEvent(new t366.w.Event('timeupdate'));await wait();
      assert.equal(t366.$('#player-caption-text-v2').textContent,cue.text[lang]);
    }
    await t366.click('#player-video-v2');
    const p=t366.players.at(-1);p.ready();await wait();
    assert(t366.$('#player-youtube-frame-v2').src.includes('/duPHf5o86Mw?'));
    assert.equal(t366.$('#player-video-caption-v2').textContent,cue.text.sk);
    await t366.captionLanguage('cs');
    assert.equal(t366.$('#player-video-caption-v2').textContent,cue.text.cs);
    assert.equal(t366.errors.length,0,t366.errors.map(String).join('\n'));
    console.log('Episode 366 Czech and Slovak captions rendered in MP3 and YT player fixtures.');
  }finally{t366.dom.window.close()}
}

// Native ended must advance exactly one item, only once the final dubbing
// utterance has finished; it must also advance when no narration remains.
for(const finalOutstanding of [true,false]){
  const end=await boot({},true,'ok','ready',true);
  try{
    await end.play(1);
    const title=end.$('#player-title-v2').textContent;
    const cards=[...end.w.document.querySelectorAll('#episodes-v2 .episode-card-v2')];
    const index=cards.findIndex(c=>c.dataset.episode==='1');
    const nextNumber=Number(cards[index+1].dataset.episode);
    const nextEpisode=fixture.episodes.find(e=>e.number===nextNumber);
    assert(nextEpisode&&nextNumber!==1);
    const last=captions.cues.at(-1);
    end.audio.currentTime=finalOutstanding?last.start+.01:last.end+.5;
    end.audio.dispatchEvent(new end.w.Event('timeupdate'));
    await end.click('#video-dubbing-toggle-v2');
    assert(end.audio.muted);
    assert.equal(end.spoken.length,finalOutstanding?1:0);
    end.audio.currentTime=1800;
    end.audio.dispatchEvent(new end.w.Event('ended'));
    if(finalOutstanding){
      assert.equal(end.$('#player-title-v2').textContent,title,'Media end must not cut off the final spoken sentence');
      assert(end.audio.muted);
      end.spoken.at(-1).onend();
    }
    await wait();
    assert(end.audio.getAttribute('src').endsWith(new URL(nextEpisode.enclosure).pathname),'Advance exactly to next episode after final narration');
    assert.equal(end.$('#video-dubbing-toggle-v2').getAttribute('aria-pressed'),'true','Dubbing preference survives automatic episode advance');
    assert.equal(end.audio.muted,Boolean(nextEpisode.captionFile||nextEpisode.number===2),'Next episode keeps dubbing if captions exist, otherwise restores original audio');
    assert.equal(end.errors.length,0);
  }finally{end.w.close()}
}

const dub=await boot({'vedator-local-dubbing-voices-v1':JSON.stringify({cs:'Local Czech 2|cs-CZ'})},true,'ok','ready',true);
const cueText=(cue,lang)=>cue.text[lang].replace(/\s+/gu,' ').trim();
const intro=captions.cues.slice(2,5).map(c=>cueText(c,'cs')).join(' ');
const tickWait=()=>new Promise(r=>setTimeout(r,150));
try{
  await dub.play(1);const experimental=dub.$('#video-dubbing-v2');
  assert(!experimental.hidden,'Controls visible even in audio mode');
  assert.equal(dub.$('#video-dubbing-toggle-v2').parentElement,dub.$('#player-media-controls-v2'));
  dub.audio.currentTime=captions.cues[4].end-.15;dub.audio.dispatchEvent(new dub.w.Event('timeupdate'));
  await dub.click('#video-dubbing-toggle-v2');assert(dub.audio.muted,'MP3 original audio muted');assert.equal(dub.players.length,0,'MP3 does not start YouTube');assert.equal(dub.spoken.at(-1).text,intro);
  const firstRate=dub.spoken.at(-1).rate,initialCount=dub.spoken.length;
  Object.defineProperty(dub.w.document,'hidden',{configurable:true,get:()=>true});dub.w.document.dispatchEvent(new dub.w.Event('visibilitychange'));
  dub.spoken.at(-1).onend();await tickWait();assert(dub.spoken.length>initialCount,'MP3 narration continues after hiding document');
  assert(Math.abs(dub.spoken.at(-1).rate-firstRate)<=.041,'Bounded smooth rate change');assert(dub.audio.muted);
  dub.audio.pause();await tickWait();const paused=dub.spoken.length;await tickWait();assert.equal(dub.spoken.length,paused);await dub.audio.play();await tickWait();assert(dub.spoken.length>paused);
  Object.defineProperty(dub.w.document,'hidden',{configurable:true,get:()=>false});dub.w.document.dispatchEvent(new dub.w.Event('visibilitychange'));
  await dub.click('#video-dubbing-toggle-v2');assert(!dub.audio.muted,'MP3 mute restored');dub.spoken.length=0;
  await dub.click('#player-video-v2');let p=dub.players.at(-1);p.ready();await wait();
  assert(!dub.$('#video-dubbing-toggle-v2').disabled);
  assert(!dub.$('#video-dubbing-language-v2')&&!dub.$('#video-dubbing-voice-v2'),'No dubbing dropdowns');
  assert.equal(dub.$('#video-dubbing-toggle-v2').textContent,'Dabing');
  p.time=captions.cues[4].end-.15;
  await dub.click('#video-dubbing-toggle-v2');assert(p.muted);assert.equal(dub.spoken.length,1);
  assert.equal(dub.spoken[0].text,intro,'One multi-cue sentence group, no dropped ending');assert.equal(dub.spoken[0].voice.name,'Local Czech 2');
  assert(dub.spoken[0].rate>=.88&&dub.spoken[0].rate<=1.18);
  const firstCancel=dub.cancelled();p.time+=.3;await tickWait();
  assert.equal(dub.cancelled(),firstCancel,'Natural caption boundary must not cancel an unfinished sentence');assert.equal(dub.spoken.length,1);
  dub.spoken[0].onend();await tickWait();assert.equal(dub.spoken[1].text,cueText(captions.cues[5],'cs'),'Next whole sentence starts up to two seconds early');
  const started=dub.spoken.length;const pauseCancel=dub.cancelled();p.pauseVideo();await tickWait();assert(dub.cancelled()>pauseCancel);assert.equal(dub.spoken.length,started);
  p.playVideo();await tickWait();assert.equal(dub.spoken.at(-1).text,cueText(captions.cues[5],'cs'),'Pause resumes the unfinished group');
  p.emit(3);const count=dub.spoken.length;await tickWait();assert.equal(dub.spoken.length,count,'Never read while YouTube buffers');
  p.emit(1);await tickWait();assert(dub.spoken.length>count);
  // Seek cancels stale speech and starts from the new group, not old backlog.
  p.time=captions.cues[9].start+.05;await tickWait();assert.equal(dub.spoken.at(-1).text,cueText(captions.cues[9],'cs'));
  const catchUpCancel=dub.cancelled(),catchUpSpeech=dub.spoken.at(-1);
  for(let i=0;i<22&&!p.paused;i++){p.time+=.6;await tickWait()}
  assert(p.paused,'An excessively slow voice temporarily holds video instead of skipping words');
  assert.equal(dub.cancelled(),catchUpCancel);assert.equal(dub.spoken.at(-1),catchUpSpeech);
  catchUpSpeech.onend();await tickWait();assert.notEqual(dub.spoken.at(-1),catchUpSpeech,'Backlogged sentence is read, not discarded');
  for(let i=0;i<4&&p.paused;i++){dub.spoken.at(-1).onend();await tickWait()}
  assert(!p.paused,'Video resumes after speech catches up');
  assert.equal(dub.$('#video-dubbing-toggle-v2').textContent,'✓ Dabing');
  p.time=captions.cues[0].start+.05;await dub.click('.language-v2 [data-lang=sk]');await tickWait();
  assert(p.muted,'Changing app language preserves active dubbing');
  assert.equal(dub.spoken.at(-1).voice.name,'Local Slovak');assert.equal(dub.spoken.at(-1).text,cueText(captions.cues[0],'sk'));
  dub.spoken.at(-1).onerror();await wait();assert(!p.muted,'TTS failure restores original sound');
  assert.equal(dub.$('#video-dubbing-toggle-v2').getAttribute('aria-pressed'),'true','A failed voice never erases opt-in');
  await dub.click('#video-dubbing-toggle-v2'); // explicit off after failure
  dub.voiceList.splice(1);const before=dub.spoken.length;await dub.click('#video-dubbing-toggle-v2');assert(!p.muted);assert.equal(dub.spoken.length,before,'Never use a cloud voice');assert.match(dub.$('#video-dubbing-status-v2').textContent,/Chýba miestny hlas/);assert(!dub.$('#video-dubbing-status-v2').hidden);
  await dub.click('#video-dubbing-toggle-v2');dub.voiceList.push({name:'Local Slovak',lang:'sk-SK',localService:true});p.mute();await dub.click('#video-dubbing-toggle-v2');assert(p.muted);
  await dub.click('#video-dubbing-toggle-v2');assert(p.muted,'Preserves pre-existing mute');
  p.unMute();await dub.click('#video-dubbing-toggle-v2');assert(p.muted);await dub.captionLanguage('off');assert(p.muted,'Turning captions off must not stop dubbing');
  await dub.click('#video-dubbing-toggle-v2');assert(!p.muted);await dub.click('#video-dubbing-toggle-v2');assert(p.muted,'Single click starts dubbing with captions off');assert.equal(dub.$('#player-caption-toggle-v2').getAttribute('aria-pressed'),'false');
  await dub.click('#player-video-v2');await tickWait();assert(!p.muted,'Old video mute restored before destruction');assert(dub.audio.muted,'Dubbing resumes on new MP3 source');assert.equal(dub.$('#video-dubbing-toggle-v2').getAttribute('aria-pressed'),'true');
  await dub.click('#player-video-v2');p=dub.players.at(-1);p.ready();await tickWait();assert(p.muted,'Dubbing resumes on new video source');
  Object.defineProperty(dub.w.document,'hidden',{configurable:true,get:()=>true});dub.w.document.dispatchEvent(new dub.w.Event('visibilitychange'));await tickWait();assert(!p.muted);assert(dub.audio.muted,'Background video-to-MP3 handoff keeps dubbing');assert.equal(dub.$('#video-dubbing-toggle-v2').getAttribute('aria-pressed'),'true');
  Object.defineProperty(dub.w.document,'hidden',{configurable:true,get:()=>false});dub.w.document.dispatchEvent(new dub.w.Event('visibilitychange'));await wait();p=dub.players.at(-1);p.ready();await tickWait();assert(p.muted,'Foreground video restore keeps dubbing');
  await dub.click('#video-dubbing-toggle-v2');assert(!p.muted,'Only explicit off disables dubbing');
  assert(!experimental.hidden,'Control remains discoverable in MP3');assert.equal(dub.errors.length,0,dub.errors.map(String).join('\n'));
  console.log('Local dubbing: single toggle, caption independence, source/background continuity, automatic language, local voice and error recovery passed.');
}finally{dub.dom.window.close()}

const independent=await boot({'vedator-youtube-caption-language-v1':JSON.stringify('off')},true,'delay','ready',true);
try{
  await independent.play(1);assert.equal(independent.captionRequests.length,0);assert.equal(independent.$('#player-caption-toggle-v2').getAttribute('aria-pressed'),'false');
  await independent.click('#video-dubbing-toggle-v2');assert.equal(independent.captionRequests.length,1);assert.equal(independent.$('#video-dubbing-toggle-v2').getAttribute('aria-pressed'),'true');assert(!independent.audio.muted,'Wait for available narration before muting');
  assert(independent.$('.vedator-caption-wake-video'),'Cold caption fetch: tiny wake video starts immediately with captions off');
  assert(independent.wakeLocks.some(l=>!l.released));
  independent.resolveCaptions();await wait();assert(independent.audio.muted);assert.equal(independent.$('#player-caption-toggle-v2').getAttribute('aria-pressed'),'false');
  independent.audio.pause();await wait();assert(!independent.$('.vedator-caption-wake-video'),'Paused dubbing with captions off releases wake video');assert(independent.wakeLocks.every(l=>l.released));
  await independent.click('#player-play-v2');await wait();assert(independent.$('.vedator-caption-wake-video'),'Resuming dubbing restores wake video');
  await independent.click('#player-close-v2');assert(independent.$('.vedator-caption-wake-video'),'Collapsed player keeps active dubbing awake');
  const saved=independent.snapshot();assert.equal(saved['vedator-local-dubbing-enabled-v1'],'true');
  Object.defineProperty(independent.w.document,'hidden',{configurable:true,get:()=>true});independent.w.document.dispatchEvent(new independent.w.Event('visibilitychange'));independent.audio.pause();await wait();assert.equal(independent.$('#video-dubbing-toggle-v2').getAttribute('aria-pressed'),'true');
  Object.defineProperty(independent.w.document,'hidden',{configurable:true,get:()=>false});independent.w.document.dispatchEvent(new independent.w.Event('visibilitychange'));await wait();assert(!independent.audio.paused,'Unexpected background pause recovers when visible');assert(independent.audio.muted);
  await independent.click('#video-dubbing-toggle-v2');assert(!independent.audio.muted);assert.equal(independent.snapshot()['vedator-local-dubbing-enabled-v1'],'false');assert(!independent.$('.vedator-caption-wake-video'));assert(independent.wakeLocks.every(l=>l.released));
}finally{independent.w.close()}

// A background speech-engine error or a missing completion callback must
// never silently consume a muted MP3's listening position.
for(const failure of ['error','silent','frozen']){
  const t=await boot({'vedator-youtube-caption-language-v1':JSON.stringify('off')},true,'ok','ready',true);
  try{
    await t.play(1);const initial=captions.cues[4].end-.15;
    t.audio.currentTime=initial;t.audio.dispatchEvent(new t.w.Event('timeupdate'));
    await t.click('#video-dubbing-toggle-v2');assert(t.audio.muted);
    const unfinished=t.spoken.at(-1),now=t.w.performance.now.bind(t.w.performance);
    let elapsed=0;Object.defineProperty(t.w.performance,'now',{configurable:true,value:()=>now()+elapsed});
    Object.defineProperty(t.w.document,'hidden',{configurable:true,get:()=>true});
    t.w.document.dispatchEvent(new t.w.Event('visibilitychange'));
    if(failure==='error')unfinished.onerror();
    else{
      elapsed=90000;t.audio.currentTime=initial+90;
      if(failure==='silent')t.audio.dispatchEvent(new t.w.Event('timeupdate'));
    }
    if(failure!=='frozen'){
      await wait();assert(t.audio.paused,failure+' must not leave the muted clock advancing');
      assert(t.audio.currentTime<=initial,failure+' rewinds to the unfinished group');
      assert.equal(t.$('#video-dubbing-toggle-v2').getAttribute('aria-pressed'),'true');
      assert(!t.$('#video-dubbing-status-v2').hidden);
    }
    Object.defineProperty(t.w.document,'hidden',{configurable:true,get:()=>false});
    t.w.document.dispatchEvent(new t.w.Event('visibilitychange'));await tickWait();
    assert(t.audio.currentTime<=initial,failure+' preserves listening position on foreground');
    assert(!t.audio.paused,failure+' resumes playback');
    assert(t.audio.muted);assert.equal(t.spoken.at(-1).text,unfinished.text,failure+' replays unfinished sentence');
    assert.equal(t.$('#player-caption-toggle-v2').getAttribute('aria-pressed'),'false');
    assert.equal(t.errors.length,0,t.errors.map(String).join('\n'));
  }finally{t.w.close()}
}
console.log('Background speech failures: explicit error, missing callback, frozen JS preserve unfinished sentence.');

// The only registered English pilot has a separate explicit toggle; subtitles
// remain independent and ordinary episodes never use the English voice.
const en=await boot({'vedator-youtube-caption-language-v1':JSON.stringify('off')},true,'ok','ready',true);
try{
  const tracks=JSON.parse(fs.readFileSync('captions/episode-367.json','utf8'));assert.equal(tracks.languages,3);
  await en.play(367);assert(!en.$('#video-dubbing-english-v2').hidden);assert.equal(en.$('#player-caption-track-v2').value,'off');
  en.audio.currentTime=tracks.cues[0].start+.01;en.audio.dispatchEvent(new en.w.Event('timeupdate'));
  await en.click('#video-dubbing-english-v2');await tickWait();assert(en.audio.muted);
  assert.equal(en.spoken.at(-1).lang,'en-GB');assert(en.spoken.at(-1).text.startsWith(cueText(tracks.cues[0],'en')));
  assert.equal(en.$('#video-dubbing-english-v2').getAttribute('aria-pressed'),'true');assert.equal(en.$('#video-dubbing-toggle-v2').getAttribute('aria-pressed'),'false');
  assert.equal(en.$('#player-caption-track-v2').value,'off');assert(en.$('.vedator-caption-wake-video'));
  await en.click('#video-dubbing-toggle-v2');await tickWait();assert(en.audio.muted);assert.equal(en.spoken.at(-1).lang,'cs-CZ');
  await en.click('#video-dubbing-english-v2');await tickWait();assert.equal(en.spoken.at(-1).lang,'en-GB');
  await en.click('#player-video-v2');const player=en.players.at(-1);player.ready();await tickWait();assert(player.muted);assert.equal(en.$('#video-dubbing-english-v2').getAttribute('aria-pressed'),'true');
  player.time=tracks.cues[0].start+.01;await tickWait();assert.equal(en.spoken.at(-1).lang,'en-GB');
  await en.play(1);const ordinary=en.players.at(-1);ordinary.ready();ordinary.time=captions.cues[0].start+.01;await tickWait();assert(en.$('#video-dubbing-english-v2').hidden);assert.equal(en.spoken.at(-1).lang,'cs-CZ');
  await en.play(367);const noVoice=en.players.at(-1);noVoice.ready();await tickWait();
  await en.click('#video-dubbing-english-v2'); // turn off prior English preference
  for(let i=en.voiceList.length-1;i>=0;i--)if(en.voiceList[i].lang.startsWith('en')&&en.voiceList[i].localService)en.voiceList.splice(i,1);
  await en.click('#video-dubbing-english-v2');await tickWait();assert(!noVoice.muted,'Missing local English voice restores original audio');assert.match(en.$('#video-dubbing-status-v2').textContent,/anglický hlas/);
  assert.equal(en.errors.length,0,en.errors.map(String).join('\n'));
  console.log('English pilot: exact English captions, only local English voice, independent subtitles, MP3/video switching and ordinary Czech fallback passed.');
}finally{en.w.close()}
