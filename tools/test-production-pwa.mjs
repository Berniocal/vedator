import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const fail=message=>{throw new Error(message)};
const html=fs.readFileSync('index.html','utf8');
const sw=fs.readFileSync('sw.js','utf8');
const app=fs.readFileSync('app-v2.js','utf8');

if(!html.includes('data-view="series" type="button">Série a témata</button>'))fail('Production index still exposes the old Série label');
if(!/app-v2\.js\?v=[0-9a-f]{12}/.test(html))fail('app-v2.js is not content-versioned in production index');
if(!html.includes("updateViaCache:'none'"))fail('Service worker update check may use stale HTTP cache');
if(!html.includes("visibilitychange"))fail('Service worker is not rechecked when the app becomes visible');
if(!html.includes("setInterval(safeUpdate,CHECK_INTERVAL)"))fail('Periodic service worker update check is missing');

const summaryState=html.match(/<script id="v2-summary-open-state">([\s\S]*?)<\/script>/)?.[1];
if(!summaryState)fail('Episode summary open-state preservation is missing');
if(!summaryState.includes("details.episode-summary-v2"))fail('Summary-state helper is not scoped to episode summaries');
if(!summaryState.includes("attributeFilter:['open']"))fail('Summary-state helper does not observe the open state');
if(!summaryState.includes('openEpisodes.has(episode)'))fail('Summary-state helper does not restore open episodes');
try{new Function(summaryState)}catch(error){fail(`Summary-state helper has invalid JavaScript: ${error.message}`)}

const seriesState=html.match(/<script id="v2-series-open-state">([\s\S]*?)<\/script>/)?.[1];
if(!seriesState)fail('Series/topic open-state persistence is missing');
if(!seriesState.includes("const STORAGE_KEY='vedator-series-open-v1'"))fail('Series/topic open state has no isolated storage key');
if(!seriesState.includes("details.series[data-series-index]"))fail('Series/topic state helper is not scoped to series cards');
if(!seriesState.includes(".deep-share[data-kind=\"series\"][data-value]"))fail('Series/topic state does not use a stable series identifier');
if(!seriesState.includes('openSeries.has(key)'))fail('Series/topic state helper does not restore saved open cards');
if(!seriesState.includes("attributeFilter:['open']"))fail('Series/topic state helper does not observe only open-state changes');
if(!seriesState.includes('localStorage.setItem(STORAGE_KEY'))fail('Series/topic open state is not persisted locally');
try{new Function(seriesState)}catch(error){fail(`Series/topic state helper has invalid JavaScript: ${error.message}`)}

if(!sw.includes('const APP_CACHE_PREFIX="vedator-v3-app-";'))fail('New app cache namespace is missing');
if(!sw.includes('const DATA_CACHE="vedator-v3-data-v1";'))fail('Separate data cache is missing');
if(!sw.includes("request.mode==='navigate'"))fail('Navigation handler is missing');
if(!sw.includes("networkFirst(request,APP_CACHE,'./index.html',1600)"))fail('Navigation is not network-first');
if(!sw.includes("networkFirst(request,DATA_CACHE,DATA_URL,1600)"))fail('content-v2.json is not network-first');
if(!sw.includes("networkFirst(request,APP_CACHE,'./app-v2.js',1600)"))fail('app-v2.js is not network-first');
if(sw.match(/const APP_URLS=.*content-v2\.json/))fail('content-v2.json must not invalidate the whole app cache');
const startUrl=html.match(/id="vedator-start-catalog"[^>]+href="([^"]+)"/)?.[1];
assert.match(startUrl||'',/^\.\/content-v2-start\.json\?v=[0-9a-f]{12}$/);
assert(sw.includes(`const START_URL=${JSON.stringify(startUrl)};`),'Startup catalog cache key differs from the HTML preload');
assert(sw.includes("cacheFirst(request,APP_CACHE,START_URL)"),'Offline startup bundle is not served from the versioned app cache');
assert.equal(JSON.parse(fs.readFileSync('content-v2-start.json','utf8')).episodes.length,20);


if(app.includes('class="data-note"'))fail('Obsolete Data-tab notes are still present in production app');
if(app.includes('V2 používá stejné formáty dat jako původní aplikace'))fail('Legacy Data-tab migration note is still present');
if(app.includes('Tato akce proběhne pouze po dalším výslovném potvrzení.'))fail('Redundant Data-tab confirmation note is still present');

if(!app.includes('V2_SEARCH_HIGHLIGHT_CONSISTENCY_V1'))fail('Unified search highlight layer is missing');
if(!app.includes('afterAppend?.(container);applySearchHighlights(container)'))fail('Lazy-rendered search results are not highlighted');
if(!app.includes("if(state.view==='series'){renderSeries();applySearchHighlights(active);return}"))fail('Series search results are not highlighted');
if(!app.includes('question-search-excerpt'))fail('Search-centered compact question excerpt is missing');
if(app.includes(".question-card.search-match-expanded-v2 .question-answer{display:block"))fail('Question search must not force the full answer open');
if(!app.includes(".question-card:not(.open):has(.question-search-excerpt) .question-answer{display:none!important}"))fail('Collapsed question search excerpt does not replace the normal leading excerpt');
if(!app.includes(".question-card.open .question-search-excerpt{display:none!important}"))fail('Full answer does not replace the search excerpt after Read more');
if(!app.includes('.episode-summary-slot-v2'))fail('Episode summary slot marker is missing');
if(!app.includes('.playlist-count,.episode-summary-slot-v2'))fail('Hidden episode summary content may suppress visible search fallback');
if(!app.includes('mark.vedator-search-dom'))fail('Search DOM highlight marker is missing');
if(!app.includes('function ensureSearchFallback(card,terms)'))fail('Fallback for search results without a visible highlight is missing');
if(!app.includes("if(card.matches('.series'))"))fail('Series search fallback is missing');
if(!app.includes("if(card.matches('.playlist-card'))"))fail('Playlist search fallback is missing');
if(!app.includes("if(card.matches('.episode-card-v2'))"))fail('Episode language search fallback is missing');
if(!app.includes('function firstEpisodeSearchHit(episode,terms)'))fail('Episode search-hit extraction is missing');
if(!app.includes("const activeSearch=Boolean(state.query.trim())"))fail('Episode excerpt does not switch to search substring mode');
if(!app.includes("activeSearch?searchHighlightRanges(raw,terms):mobileHighlightRanges(raw,terms)"))fail('Episode search excerpt still uses word-boundary highlighting');

// A standalone page must never replace the cached application document.
const handlers=new Map(),writes=[],requests=[];
vm.runInNewContext(sw,{
  self:{location:{href:'https://bernio.cz/vedator/sw.js',origin:'https://bernio.cz'},addEventListener:(name,handler)=>handlers.set(name,handler)},
  URL,Response,setTimeout,
  caches:{open:async()=>({put:async(key,response)=>writes.push([key,await response.text()]),match:async()=>undefined})},
  fetch:async request=>{requests.push(request.url);return new Response('application document')}
});
for(const pathname of ['/vedator/sliby/','/vedator/sliby/index.html','/vedator/other.html']){
  let intercepted=false;
  handlers.get('fetch')({request:{method:'GET',mode:'navigate',url:'https://bernio.cz'+pathname},respondWith:()=>{intercepted=true}});
  assert.equal(intercepted,false,`Standalone page intercepted: ${pathname}`);
}
assert.equal(writes.length,0);
for(const pathname of ['/vedator/','/vedator/index.html?from=shortcut']){
  let response;
  handlers.get('fetch')({request:{method:'GET',mode:'navigate',url:'https://bernio.cz'+pathname},respondWith:value=>{response=value}});
  assert(response,`Application navigation bypassed: ${pathname}`);
  assert.equal(await (await response).text(),'application document');
}
assert.equal(requests.length,2);
assert.deepEqual(writes,[['./index.html','application document'],['./index.html','application document']]);

console.log('Production PWA cache/startup checks passed; standalone pages bypass the application cache.');
