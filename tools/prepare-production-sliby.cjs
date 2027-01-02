'use strict';
// Publish a small, complete card index. The canonical tracked report stays
// intact for the audit tools; its public export payload loads independently.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const hash=value=>crypto.createHash('sha256').update(value).digest('hex').slice(0,12);
const json=value=>JSON.stringify(value).replace(/</g,'\\u003c');
const pick=(value,keys)=>Object.fromEntries(keys.filter(key=>Object.hasOwn(value,key)).map(key=>[key,value[key]]));
const fields=['index','candidate','tema','displayTema','compactTitle','section','kategorie','stav',
  'file','time','seconds','sourceTitle','timeURL','episodeLabel','vysvetleni','quote','mergeNote','linkReview'];
const recordFields=['title','date','audioURL'];
function cardIndex(row){
  const copy=pick(row,fields);
  if(row.sourceRecording)copy.sourceRecording=pick(row.sourceRecording,recordFields);
  if(row.mergedFrom)copy.mergedFrom=row.mergedFrom.map(cardIndex);
  return copy;
}

function prepare(root=process.cwd()){
  const dir=path.join(root,'sliby'),file=path.join(dir,'index.html');
  const top=path.join(root,'index.html');
  let html=fs.readFileSync(file,'utf8');
  assert(html.includes('<!-- sliby-admin-runtime -->'),'Run the Sliby production adapter before preparing the catalog');
  assert(!html.includes('data-archive='),'Sliby output already prepared');
  const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
  const extract=id=>new RegExp('<script type="application/json" id="'+id+'">([\\s\\S]*?)</script>');
  const data=JSON.parse(html.match(extract('audit-data'))?.[1]);
  const scope=vm.createContext({});
  for(const name of ['link-promises.js','guest-promises.js','admin-status.js'])
    vm.runInContext(read(name),scope,{filename:name});
  scope.VedatorSlibyLinks.apply(data,JSON.parse(read('link-review.json')));
  scope.VedatorSlibyGuests.apply(data,JSON.parse(read('guest-review.json')));
  // The admin UI still needs the automatic status prior to manual overrides.
  const automatic=json({findings:data.findings.map(cardIndex)});
  scope.VedatorSlibyAdminStatus.apply(data,JSON.parse(read('admin-overrides.json')));
  const archive=json(pick(data,['date','sourceSHA','catalogSHA','classification','sections','readingProgress','playbackTimingReview','findings']));
  const archiveHash=hash(archive);
  const small=pick(data,['date','classification','sections']);
  small.findings=data.findings.map(cardIndex);
  const replace=(pattern,replacement,description)=>{
    if(typeof pattern==='string')assert.equal(html.split(pattern).length-1,1,description);
    else assert(pattern.test(html),description);
    html=html.replace(pattern,()=>replacement);
  };
  replace(extract('audit-data'),
    '<script type="application/json" id="audit-data" data-count="'+small.findings.length+'" data-archive="./audit-archive.json?v='+archiveHash+'">'+json(small)+'</script>',
    'Canonical inline audit JSON missing');
  for(const id of ['link-review-data','guest-review-data'])replace(extract(id),'','Canonical overlay '+id+' missing');
  replace('<script src="admin-status.js"></script>',
    '<script src="progressive-archive.js?v='+hash(read('progressive-archive.js'))+'"></script>','Admin state now included at build time');
  replace(/<script src="guest-promises\.js\?v=[0-9a-f]{12}"><\/script>/,'','Guest overlay now included at build time');
  replace("VedatorSlibyLinks.apply(D,JSON.parse(el('link-review-data').textContent));\nVedatorSlibyGuests.apply(D,JSON.parse(el('guest-review-data').textContent));",'','Remove duplicated overlay application');
  replace(/function exportSnapshot\(\)\{[\s\S]*?\n\}/,
    html.match(/function exportSnapshot\(\)\{[\s\S]*?\n\}/)[0]
      .replace('exportSnapshot()','exportSnapshot(data)').replace(/\bD\./g,'data.'),
    'Export must receive complete audited rows');
  replace("el('export-json').onclick=()=>{\n let url;", "el('export-json').onclick=async()=>{\n let url;const action=el('export-json');if(action.disabled)return;action.disabled=true;",'Export action must await full data');
  replace('const snapshot=exportSnapshot(),blob=',"el('save-status').textContent='Připravuji úplný export…';\n  const snapshot=exportSnapshot(await window.VedatorSlibyArchive.load()),blob=",'Export must explicitly await complete catalog');
  replace("Zkuste to prosím znovu.';return}\n setTimeout(()=>URL.revokeObjectURL(url),1000);",
    "Zkuste to prosím znovu.';return}\n finally{action.disabled=false}\n setTimeout(()=>URL.revokeObjectURL(url),1000);",'Allow retry after export error');
  // Do not mount the old full report first. card-ui-v3.js installs the final
  // card renderer, paints its first batch, then starts the export transfer.
  replace(/render\(\);\n\/\/ Separate, durable manual ratings[\s\S]*?\n(?=<\/script><script src="episode-topics)/,'','Remove legacy first render and separate admin response');
  new vm.Script(html.match(/<script>\n('use strict';[\s\S]*?)<\/script>/)[1]);
  const rootHtml=fs.readFileSync(top,'utf8'),marker='data-src="./sliby/"';
  // Share the same voice-search control with the standalone Sliby page.
  const voiceStyle=rootHtml.match(/<style id="vedator-voice-search-style">[\s\S]*?<\/style>/)?.[0];
  const voiceScript=rootHtml.match(/<script id="vedator-voice-search-script">[\s\S]*?<\/script>/)?.[0];
  assert(voiceStyle&&voiceScript,'Voice search component missing');
  assert(html.includes('</body>'),'Sliby body end missing');
  html=html.replace('</body>',()=>voiceStyle+'\n'+voiceScript+'\n</body>');
  assert.equal(rootHtml.split(marker).length-1,1,'Root Sliby iframe marker missing');
  const rootNext=rootHtml.replace(marker,'data-src="./sliby/?v='+hash(html)+'"');
  fs.writeFileSync(file,html);
  fs.writeFileSync(top,rootNext);
  fs.writeFileSync(path.join(dir,'audit-archive.json'),archive);
  fs.writeFileSync(path.join(dir,'admin/catalog.json'),automatic);
  return {cards:small.findings.length,archiveHash,htmlBytes:Buffer.byteLength(html),archiveBytes:Buffer.byteLength(archive)};
}
if(require.main===module)console.log('Prepared progressive Sliby:',prepare());
module.exports={prepare,cardIndex};
