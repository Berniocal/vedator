'use strict';
// Rich card/search data is already available in the page. Only the complete
// audit rows and export metadata are fetched here, never used to repaint it.
(function () {
  const marker=document.getElementById('audit-data');
  const url=marker?.dataset.archive;
  let transfer=null,parsed=null;
  function download() {
    if(transfer)return transfer;
    if(!url)return Promise.reject(new Error('Archiv Slibů není dostupný.'));
    transfer=fetch(url,{priority:'low'}).then(response=>{
      if(!response.ok)throw Error('HTTP '+response.status);
      // Avoid parsing the large JSON on the main thread while someone reads
      // or scrolls. A ready blob is enough until the user actually exports.
      return response.blob();
    }).catch(error=>{transfer=null;throw error});
    return transfer;
  }
  function load() {
    if(parsed)return parsed;
    parsed=download().then(blob=>blob.text()).then(text=>{
      const data=JSON.parse(text);
      if(!data||!Array.isArray(data.findings)||String(data.findings.length)!==marker.dataset.count||
         !data.classification||!data.sections)throw Error('Neplatný archiv Slibů.');
      return data;
    }).catch(error=>{parsed=null;transfer=null;throw error});
    return parsed;
  }
  function preload(){
    const start=()=>{void download().catch(()=>{});};
    let started=false;
    const run=()=>{if(!started){started=true;start()}};
    requestAnimationFrame(()=>requestAnimationFrame(run));
    setTimeout(run,500);
  }
  window.VedatorSlibyArchive={load,preload};
})();
