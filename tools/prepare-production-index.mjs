import fs from 'node:fs';
import crypto from 'node:crypto';
import {writeStartCatalog} from './build-start-catalog.mjs';

const indexPath='index.html';
const appPath='app-v2.js';
if(!fs.existsSync(indexPath)||!fs.existsSync(appPath))throw new Error('Missing index.html or app-v2.js');

let html=fs.readFileSync(indexPath,'utf8');
const seriesTab=/<button class="tab-v2" data-view="series" type="button">Série(?: a témata)?<\/button>/;
if(!seriesTab.test(html))throw new Error('Series tab marker in index.html was not found');
html=html.replace(seriesTab,'<button class="tab-v2" data-view="series" type="button">Série a témata</button>');

let app=fs.readFileSync(appPath,'utf8');
const dataNotePattern=/<p class="data-note">\$\{text\('[^']*','[^']*'\)\}<\/p>/g;
const dataNotes=[...app.matchAll(dataNotePattern)];
if(dataNotes.length!==2)throw new Error(`Expected exactly 2 removable Data notes, found ${dataNotes.length}`);
app=app.replace(dataNotePattern,'');
fs.writeFileSync(appPath,app);

const appHash=crypto.createHash('sha256').update(app).digest('hex').slice(0,12);
const appScript=/<script src="\.\/app-v2\.js(?:\?v=[0-9a-f]+)?" defer><\/script>/;
if(!appScript.test(html))throw new Error('app-v2.js script marker in index.html was not found');
const versionedAppScript=`<script src="./app-v2.js?v=${appHash}" defer></script>`;
html=html.replace(appScript,versionedAppScript);
const startup=writeStartCatalog();
const startHash=crypto.createHash('sha256').update(startup).digest('hex').slice(0,12);
const startEpisodes=JSON.parse(startup).episodes.map(episode=>Number(episode.number)).join(',');
// The browser preload and application request share this exact URL. Older
// full-archive entry points and static developer fixtures need no new asset.
html=html.replace('</head>',`  <link id="vedator-start-catalog" rel="preload" as="fetch" href="./content-v2-start.json?v=${startHash}" crossorigin="anonymous" data-episodes="${startEpisodes}">
</head>`);

const summaryOpenState=`<script id="v2-summary-open-state">
(()=>{
  const root=document.getElementById('episodes-v2');
  if(!root||!('MutationObserver' in window))return;
  const selector='details.episode-summary-v2';
  const openEpisodes=new Set();
  const episodeOf=details=>details.closest('article[data-episode]')?.dataset.episode||'';
  const remember=details=>{
    if(!(details instanceof Element)||!details.matches(selector))return;
    const episode=episodeOf(details);if(!episode)return;
    if(details.open)openEpisodes.add(episode);else openEpisodes.delete(episode);
  };
  const restore=node=>{
    if(!(node instanceof Element))return;
    const summaries=[];
    if(node.matches(selector))summaries.push(node);
    summaries.push(...node.querySelectorAll(selector));
    for(const details of summaries){const episode=episodeOf(details);if(episode&&openEpisodes.has(episode))details.open=true}
  };
  root.querySelectorAll(selector+'[open]').forEach(remember);
  new MutationObserver(records=>{
    for(const record of records){
      if(record.type==='attributes'){remember(record.target);continue}
      for(const node of record.addedNodes)restore(node);
    }
  }).observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
})();
</script>`;
if(html.includes('id="v2-summary-open-state"')){
  html=html.replace(/<script id="v2-summary-open-state">[\s\S]*?<\/script>/,summaryOpenState);
}else{
  html=html.replace(versionedAppScript,`${versionedAppScript}\n${summaryOpenState}`);
}

const seriesOpenState=`<script id="v2-series-open-state">
(()=>{
  const root=document.getElementById('series-v2');
  if(!root||!('MutationObserver' in window))return;
  const STORAGE_KEY='vedator-series-open-v1';
  const selector='details.series[data-series-index]';
  const readOpen=()=>{
    try{
      const value=JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]');
      return new Set(Array.isArray(value)?value.map(String):[]);
    }catch{return new Set()}
  };
  const openSeries=readOpen();
  const keyOf=details=>details.querySelector(':scope>summary .deep-share[data-kind="series"][data-value]')?.dataset.value||'';
  const persist=()=>{
    try{localStorage.setItem(STORAGE_KEY,JSON.stringify([...openSeries].sort()))}catch{}
  };
  const remember=details=>{
    if(!(details instanceof Element)||!details.matches(selector))return;
    const key=keyOf(details);if(!key)return;
    const known=openSeries.has(key);
    if(details.open&&!known){openSeries.add(key);persist()}
    else if(!details.open&&known){openSeries.delete(key);persist()}
  };
  const restore=node=>{
    if(!(node instanceof Element))return;
    const cards=[];
    if(node.matches(selector))cards.push(node);
    cards.push(...node.querySelectorAll(selector));
    for(const details of cards){const key=keyOf(details);if(key&&openSeries.has(key)&&!details.open)details.open=true}
  };
  restore(root);
  new MutationObserver(records=>{
    for(const record of records){
      if(record.type==='attributes'){remember(record.target);continue}
      for(const node of record.addedNodes)restore(node);
    }
  }).observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
})();
</script>`;
if(html.includes('id="v2-series-open-state"')){
  html=html.replace(/<script id="v2-series-open-state">[\s\S]*?<\/script>/,seriesOpenState);
}else{
  html=html.replace(summaryOpenState,`${summaryOpenState}\n${seriesOpenState}`);
}

const swBootstrap=/<script>\s*\(\(\)=>\{if\(!\('serviceWorker' in navigator\)\)return;window\.addEventListener\('load',\(\)=>\{navigator\.serviceWorker\.register\('\.\/sw\.js',\{scope:'\.\/'\}\)\.then\(reg=>reg\.update\(\)\)\.catch\(err=>console\.warn\('SW registration failed',err\)\);\}\);\}\)\(\);\s*<\/script>/;
const productionBootstrap=`<script id="v2-service-worker-bootstrap">
(()=>{
  if(!('serviceWorker' in navigator))return;
  const CHECK_INTERVAL=30*60*1000;
  const MIN_CHECK_GAP=60*1000;
  window.addEventListener('load',async()=>{
    try{
      const reg=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
      const safeUpdate=()=>reg.update().catch(err=>console.warn('SW update check failed',err));
      await safeUpdate();
      let lastCheck=Date.now();
      const check=()=>{
        const now=Date.now();
        if(now-lastCheck<MIN_CHECK_GAP)return;
        lastCheck=now;
        safeUpdate();
      };
      document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check()});
      window.addEventListener('online',check);
      window.addEventListener('pageshow',check);
      setInterval(safeUpdate,CHECK_INTERVAL);
    }catch(err){console.warn('SW registration failed',err)}
  });
})();
</script>`;
if(html.includes('id="v2-service-worker-bootstrap"')){
  html=html.replace(/<script id="v2-service-worker-bootstrap">[\s\S]*?<\/script>/,productionBootstrap);
}else{
  if(!swBootstrap.test(html))throw new Error('Service worker bootstrap marker in index.html was not found');
  html=html.replace(swBootstrap,productionBootstrap);
}

fs.writeFileSync(indexPath,html);
console.log(`Prepared production index (app-v2.js?v=${appHash}).`);
