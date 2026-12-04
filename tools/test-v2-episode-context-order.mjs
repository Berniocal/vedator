import fs from 'node:fs';
import {JSDOM} from 'jsdom';

const html=fs.readFileSync('v2.html','utf8').replace('<script src="./app-v2.js" defer></script>','');
const app=fs.readFileSync('app-v2.js','utf8');
const data=JSON.parse(fs.readFileSync('content-v2.json','utf8'));
const assert=(condition,message)=>{if(!condition)throw new Error(message)};
const dom=new JSDOM(html,{url:'https://example.test/v2.html',runScripts:'outside-only',pretendToBeVisual:true});
const {window}=dom;
window.XMLHttpRequest=class LocalV2CatalogXHR{
  open(_method,url){this.url=url}
  send(){
    Promise.resolve(window.fetch(this.url)).then(response=>response.json()).then(catalog=>{
      this.status=200;this.responseText=JSON.stringify(catalog);
      this.onprogress?.({lengthComputable:true,loaded:this.responseText.length,total:this.responseText.length});
      this.onload?.();
    }).catch(error=>this.onerror?.(error));
  }
};
window.fetch=async()=>({ok:true,status:200,json:async()=>data});
window.IntersectionObserver=class{observe(){}disconnect(){}};
window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});
window.HTMLElement.prototype.scrollIntoView=()=>{};
window.scrollTo=()=>{};
window.requestAnimationFrame=cb=>window.setTimeout(()=>cb(Date.now()),0);
window.cancelAnimationFrame=id=>window.clearTimeout(id);
window.HTMLMediaElement.prototype.play=function(){return Promise.resolve()};
window.HTMLMediaElement.prototype.pause=function(){};
window.HTMLMediaElement.prototype.load=function(){};
Object.defineProperty(window.navigator,'mediaSession',{value:{setActionHandler:()=>{},setPositionState:()=>{},metadata:null},configurable:true});
window.MediaMetadata=function(value){Object.assign(this,value)};

const ready=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('ready timeout')),5000);window.addEventListener('vedator-v2-ready',()=>{clearTimeout(timer);resolve()},{once:true})});
window.eval(app);window.document.dispatchEvent(new window.Event('DOMContentLoaded',{bubbles:true}));await ready;await new Promise(resolve=>setTimeout(resolve,40));

// Historical fixtures can move beyond the first lazy batch as new episodes arrive.
for(let page=0;!window.document.querySelector('#episodes-v2 .episode-card-v2[data-episode="346"]')&&page<data.episodes.length;page++){
  const more=window.document.querySelector('#episodes-v2 .parity-sentinel');
  assert(more,'Episode 346 missing from paginated catalog');
  more.click();await new Promise(resolve=>setTimeout(resolve,20));
}

const card346=window.document.querySelector('#episodes-v2 .episode-card-v2[data-episode="346"]');
assert(card346,'Episode 346 must be in the paginated catalog');
card346.querySelector('.actions .play').click();await new Promise(resolve=>setTimeout(resolve,20));
const prev=window.document.querySelector('#player-prev-v2'),next=window.document.querySelector('#player-next-v2');
assert(!prev.disabled&&!next.disabled,'Previous and next should be enabled around episode 346');

next.click();await new Promise(resolve=>setTimeout(resolve,20));
const ep347=data.episodes.find(episode=>Number(episode.number)===347);
assert(window.document.querySelector('#player-title-v2').textContent===(ep347?.i18n?.sk?.title||ep347?.title||''),'Next from episode 346 must increase the episode number to 347');

const refreshedCard346=window.document.querySelector('#episodes-v2 .episode-card-v2[data-episode="346"]');
assert(refreshedCard346,'Episode 346 disappeared after playing next track');
refreshedCard346.querySelector('.actions .play').click();await new Promise(resolve=>setTimeout(resolve,20));
prev.click();await new Promise(resolve=>setTimeout(resolve,20));
const ep345=data.episodes.find(episode=>Number(episode.number)===345);
assert(window.document.querySelector('#player-title-v2').textContent===(ep345?.i18n?.sk?.title||ep345?.title||''),'Previous from episode 346 must decrease the episode number to 345');

console.log(JSON.stringify({ok:true,episode:346,next:347,previous:345,numericNavigation:true},null,2));
window.close();
