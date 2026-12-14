import fs from 'node:fs';

const html=fs.readFileSync('index.html','utf8');
if(!/id="vedator-start-catalog"[^>]+href="\.\/content-v2-start\.json\?v=[0-9a-f]{12}"/.test(html))throw new Error('Missing versioned startup catalog');
for(const file of ['app-v2.js','content-v2-start.json','content-v2.json','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png']){
  if(!fs.existsSync(file))throw new Error(`Missing production file: ${file}`);
}

// Keep the worker byte-identical across episode releases. Versioned startup
// resources are fetched on demand; the archive and captions never trigger a
// new worker install or a prefetch of every previously published caption.
const source=String.raw`const APP_CACHE="vedator-v3-app-shell-v2";
const APP_CACHE_PREFIX="vedator-v3-app-";
const LEGACY_APP_CACHE_PREFIX="vedator-v2-app-";
const DATA_CACHE="vedator-v3-data-v1";
const DATA_URL="./content-v2.json";
const OFFLINE_AUDIO_CACHE="vedator-offline-audio-v1";
const APP_FILES=new Set(["wake-loop.mp4","audio-seek-index.json","manifest.webmanifest","icon.svg","icon-192.png","icon-512.png"]);
const RELATIVE_PATH=new URL('./',self.location.href).pathname;
const APP_PAGES=new Set([RELATIVE_PATH,RELATIVE_PATH+'index.html']);
const delay=ms=>new Promise(resolve=>setTimeout(()=>resolve(null),ms));
const legacyCache=key=>key!==APP_CACHE&&(key.startsWith(APP_CACHE_PREFIX)||key.startsWith(LEGACY_APP_CACHE_PREFIX));

async function offlineResponse(cache,key,legacyKey){
  const cached=await cache.match(key);
  if(cached||!legacyKey)return cached;
  // Leave the previous installation readable for previously cached captions
  // and media, but never confuse a different version of an immutable asset.
  for(const name of (await caches.keys()).reverse()){
    if(!legacyCache(name))continue;
    const match=await (await caches.open(name)).match(legacyKey);
    if(match)return match;
  }
}

function networkFirst(event,cacheName,key,timeoutMs,legacyKey){
  const cache=caches.open(cacheName);
  const network=fetch(event.request,{cache:'no-cache'}).then(response=>response.ok?response:null).catch(()=>null);
  event.waitUntil(Promise.all([cache,network.then(response=>response?.clone())]).then(([storage,response])=>
    response?storage.put(key,response):null
  ).catch(()=>{}));
  return (async()=>{
    const first=await Promise.race([network,delay(timeoutMs)]);
    if(first)return first;
    const storage=await cache;
    return await offlineResponse(storage,key,legacyKey)||await network||Response.error();
  })();
}

async function rememberVersion(cache,key,response){
  await cache.put(key,response);
  const path=new URL(key,self.location.href).pathname;
  const versions=(await cache.keys()).filter(request=>{
    const url=new URL(request.url);return url.pathname===path&&url.searchParams.has('v');
  });
  // Bound storage without deleting the versions used by an older open tab.
  await Promise.all(versions.slice(0,-4).map(request=>cache.delete(request)));
}

function versionedFirst(event){
  const cache=caches.open(APP_CACHE);
  const key=event.request.url;
  const delivery=cache.then(async storage=>{
    const cached=await offlineResponse(storage,key,key);
    if(cached)return {response:cached};
    try{
      const response=await fetch(event.request);
      if(!response.ok)return {response};
      return {response,write:rememberVersion(storage,key,response.clone()).catch(()=>{})};
    }catch{return {response:Response.error()}}
  });
  event.waitUntil(delivery.then(result=>result.write));
  return delivery.then(result=>result.response);
}

self.addEventListener('install',event=>event.waitUntil((async()=>{
  // The navigation that registered us is already loading the archive. Prepare
  // only the document and its two small startup resources, even on first install.
  const app=await caches.open(APP_CACHE);
  try{
    const response=await fetch('./');
    if(response.ok){
      const html=await response.clone().text();
      const js=html.match(/<script src="(\.\/app-v2\.js\?v=[0-9a-f]{12})" defer>/)?.[1];
      const seed=html.match(/id="vedator-start-catalog"[^>]+href="(\.\/content-v2-start\.json\?v=[0-9a-f]{12})"/)?.[1];
      const assets=await Promise.all([js,seed].filter(Boolean).map(async url=>[url,await fetch(url)]));
      if(js&&seed&&assets.every(([,asset])=>asset.ok)){
        await Promise.all(assets.map(([key,asset])=>app.put(key,asset)));
        await app.put('./index.html',response);
      }
    }
  }catch{}
  await self.skipWaiting();
})()));

self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin||!url.pathname.startsWith(RELATIVE_PATH))return;
  const name=url.pathname.slice(RELATIVE_PATH.length);

  if(request.mode==='navigate'){
    if(APP_PAGES.has(url.pathname))event.respondWith(networkFirst(event,APP_CACHE,'./index.html',1600,'./index.html'));
    return;
  }
  if(name==='content-v2-start.json'||name==='app-v2.js'){
    if(/^\?v=[0-9a-f]{12}$/.test(url.search))event.respondWith(versionedFirst(event));
    else if(name==='app-v2.js')event.respondWith(networkFirst(event,APP_CACHE,'./app-v2.js',1600,'./app-v2.js'));
    return;
  }
  if(name==='content-v2.json'){
    event.respondWith(networkFirst(event,DATA_CACHE,DATA_URL,1600,DATA_URL));
    return;
  }
  if(/^captions\/episode-[1-9]\d*\.json$/.test(name)||APP_FILES.has(name)){
    const key='./'+name;
    event.respondWith(networkFirst(event,APP_CACHE,key,1100,key));
  }
});
`;
fs.writeFileSync('sw.js',source);
console.log('Prepared stable service worker; startup assets are cached by version.');
