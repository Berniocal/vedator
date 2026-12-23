import fs from 'node:fs';

const assert=(condition,message)=>{if(!condition)throw new Error(message)};
const config=JSON.parse(fs.readFileSync('series.json','utf8'));
const data=JSON.parse(fs.readFileSync('content-v2.json','utf8'));
const app=fs.readFileSync('app-v2.js','utf8');

assert(Array.isArray(config),'series.json must be an array');
const actualSeries=config.filter(item=>(item.kind||'series')==='series');
const topics=config.filter(item=>item.kind==='topic');
assert(actualSeries.length===22,`Expected 22 series, got ${actualSeries.length}`);
assert(topics.length===20,`Expected 20 topics, got ${topics.length}`);

const byName=new Map(config.map(item=>[item.cs,item]));
for(const name of ['FAQ – dobré otázky','Rozhovory o vesmíru','Rozhovory v angličtině','Žiji vědu','Roky ve vědě','Ženy ve vědě','Průkopnice vědy','Vědci','Nobelovy ceny','Ig Nobelovy ceny','Teorie her','Genetický speciál','Hledání mimozemského života','Teorie strun','Klimatická změna','Udržitelnost: (ne) je to velká věda','Internet','Umělá inteligence','Nové řešení Fermiho paradoxu','STARMUS','Miléniové problémy','Budoucnost zdravotnictví']){
  assert(byName.get(name)?.kind==='series',`Missing series: ${name}`);
}
for(const name of ['Matematika','Vesmír a kosmologie','Černé díry','Temná hmota a energie','Kosmonautika a vesmírné mise','Kvantový svět','Částice a částicová fyzika','Biologie','Zvířata','Člověk a zdraví','Mozek a mysl','Chemie a materiály','Informatika a AI','Ekonomie, peníze a riziko','Klima a životní prostředí','Energie a energetika','Země, počasí a oceány','Jak funguje věda','Věda ve sci-fi','Osobnosti vědy']){
  assert(byName.get(name)?.kind==='topic',`Missing topic: ${name}`);
}

for(const c of config)assert(c.episodes.filter(n=>n===368).length===(['Vesmír a kosmologie','Černé díry','Jak funguje věda'].includes(c.cs)?1:0),'Episode 368 topic placement');
const women=byName.get('Ženy ve vědě');
assert(women?.people===true,'Women in science must retain people formatting');
assert(women?.legacyNames?.includes('Vědkyně'),'Women in science must preserve the old Vědkyně storage/deep-link alias');
assert(!women.episodes.includes(199),'Mise Lucy must not be classified as a woman scientist');
assert(!women.episodes.includes(1510),'An audiobook narrator alone is not a podcast guest');
for(const number of [141,240,265,55,83,159,193,264,268,293,301,303,316,327,331,344,345,348,349,354,366,'vesmir:15','genetika:3','genetika:6','veda:1'])assert(women.episodes.includes(number),`Women in science is missing episode ${number}`);
const pioneers=byName.get('Průkopnice vědy');
const historicalWomen=[53,70,85,140,205,220,222,288,302,305,320];
assert(pioneers?.people===true,'Historical women must retain people formatting');
assert(historicalWomen.every(number=>pioneers.episodes.includes(number)&&women.episodes.includes(number)),'Historical biographies must remain in both collections');
assert(pioneers.episodes.every(number=>women.episodes.includes(number)),'All biographies must also remain in Women in science');
for(const number of [55,83,141,240,265,366,367])assert(!pioneers.episodes.includes(number),`Guest interview ${number} is not a historical biography`);
assert(pioneers.episodes.includes(70)&&women.episodes.includes(70),'Living scientist biographies also belong to both collections');
const scientists=byName.get('Vědci');
for(const number of [236,238,242,250,253,256,267])assert(scientists.episodes.includes(number),`Vědci is missing episode ${number}`);
const particles=byName.get('Částice a částicová fyzika');
assert(particles?.legacyNames?.includes('Částice'),'Renamed particle topic must preserve old Částice alias');

const built=Array.isArray(data.series)?data.series:[];
assert(built.length===42,`Expected 42 built collections, got ${built.length}`);
assert(built.filter(item=>item.kind==='series').length===22,'Built data lost series/topic split');
assert(built.filter(item=>item.kind==='topic').length===20,'Built data lost topic entries');
assert(built.find(item=>item.name==='Ženy ve vědě')?.legacyNames?.includes('Vědkyně'),'Built data lost Vědkyně legacy alias');
const builtWomen=built.find(item=>item.name==='Ženy ve vědě');
const builtPioneers=built.find(item=>item.name==='Průkopnice vědy');
assert(builtPioneers?.people===true&&builtPioneers.episodes.length===pioneers.episodes.length,'Built historical biographies lost count or people formatting');
for(const number of historicalWomen)assert(builtWomen?.episodes.includes(number)&&builtPioneers.episodes.includes(number),`Biography ${number} must remain in both built collections`);
for(const number of [55,83,159,193,264,268,293,301,303,316,327,331,344,345,348,349,354,366,1715,1803,1806,1901])assert(builtWomen?.episodes.includes(number),`Built Women in science is missing episode ${number}`);
assert(built.find(item=>item.name==='Částice a částicová fyzika')?.legacyNames?.includes('Částice'),'Built data lost Částice legacy alias');
for(const [name,expected] of [['Ženy ve vědě',1],['Biologie',1],['Člověk a zdraví',1],['Mozek a mysl',1]]){
  for(const collection of [byName.get(name),built.find(item=>item.name===name)]){
    assert(collection?.episodes.filter(number=>number===366).length===expected,`Testosterón must appear ${expected} times in ${name}`);
  }
}


for(const key of ['vedatorPlaybackProgressV1','vedator-user-playlists-v1','vedatorCollectionProgressV1','vedatorOfflineAudioIndexV1','vedator-ui-language-v1','vedatorSortPreferencesV1']){
  assert(app.includes(key),`Existing user-data key changed or disappeared: ${key}`);
}
assert(app.includes('function seriesCollectionKeys'),'Series/topic progress compatibility helper is missing');
assert(app.includes('id:seriesCollectionId(series)'),'Series playback must keep using an existing legacy collection key after a rename');
assert(app.includes('seriesCollectionKeys(series)'),'Series progress must consider legacy names');
assert(app.includes('seriesCollectionKeys(item).includes(snapshot.id)'),'Last-playback restore must recognize legacy series ids');
assert(app.includes('(series.legacyNames||[]).some(name=>slug(name)===target)'),'Old shared/deep links must recognize legacy series names');
assert(app.includes('function finalSeriesCollection(series){const names=[series?.name,...(Array.isArray(series?.legacyNames)?series.legacyNames:[])'),'Late collection-progress layer must recognize legacy series names');
assert(!/fetch\([^\n]*series\.json/i.test(app),'app-v2.js must not fetch series.json at runtime');
assert(!/fetch\([^\n]*topics\.json/i.test(app),'app-v2.js must not fetch a separate topics file at runtime');

console.log(JSON.stringify({ok:true,series:actualSeries.length,topics:topics.length,total:config.length,userDataKeysPreserved:true,legacyCollectionProgressPreserved:true,lastPlaybackPreserved:true,runtimeRequestsAdded:false},null,2));
