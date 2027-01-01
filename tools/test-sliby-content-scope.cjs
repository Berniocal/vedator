// Paid-only promises must never return through defaults, exports or merged cards.
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('sliby/index.html','utf8');
const d=JSON.parse(html.match(/<script type="application\/json" id="audit-data">([\s\S]*?)<\/script>/)[1]);
const scope=JSON.parse(fs.readFileSync('sliby/content-scope.json','utf8'));
const excluded=new Set(scope.excludedMembers.map(r=>r.candidate));
assert.equal(excluded.size,27);
assert.equal(scope.removedCards,16);
const keys=rows=>rows.map(r=>JSON.stringify([r.candidate,r.tema]));
assert.deepEqual(keys(d.findings),keys(d.archive.findings),'Reset defaults must use the same public catalog');
for(const catalog of [d,d.archive]){
 const rows=catalog.findings;
 for(const row of rows)for(const member of [row,...(row.mergedFrom||[])]){
  assert(!excluded.has(member.candidate),'Paid promise retained: '+member.candidate);
 }
 assert.equal(rows.length,917);
 assert.equal(new Set(rows.flatMap(r=>(r.mergedFrom||[r]).map(m=>JSON.stringify([m.candidate,m.tema])))).size,1055);
 for(const section of catalog.sections.options)assert.equal(section.count,rows.filter(r=>r.section===section.id).length);
 for(const [label,count] of Object.entries(catalog.classification.categoryCounts))assert.equal(count,rows.filter(r=>r.kategorie===label).length);
 for(const [label,count] of Object.entries(catalog.classification.statusCounts))assert.equal(count,rows.filter(r=>r.stav===label).length);
 for(const id of [1324,1435,1707,1746,1751,1780,1789,919])assert(rows.some(r=>r.candidate===id),'Unrelated public promise lost: '+id);
 const artemis=rows.find(r=>r.candidate===1716);
 assert(!artemis.mergedFrom,'Artemis must keep only its original public promise');
 assert.equal(artemis.episode,321);
 assert(artemis.targets.every(t=>t.number===325));
 const invitation=rows.find(r=>r.candidate===1772);
 assert.equal(invitation.tema,'Rozeslat veřejné pozvánky newsletterem a na sociálních sítích');
 assert.equal(invitation.stav,'Nesplněno','Removing membership priority must not assert the remaining distribution happened');
 assert.equal(invitation.quote,null,'Do not retain the removed membership-priority quote');
 assert(catalog.nextSteps.includes(scope.rule));
}
console.log('PASS: 16 paid-only cards and 27 source mentions removed from live and reset catalogs; public promises, mixed public parts and counts preserved.');
for(const catalog of [d,d.archive]){
 const exact=(candidate)=>catalog.findings.filter(r=>r.candidate===candidate);
 for(const id of [1833,1962,1963]) assert.equal(exact(id).length,1,'New-episode findings must not duplicate existing cards');
 const [guest]=exact(1833),[link]=exact(1962),[idea]=exact(1963);
 assert.equal(guest.episode,352);
 assert.equal(guest.stav,'Splněno později');
 assert.equal(guest.targets[0].number,367);
 assert.equal(guest.targets[0].guid,'ad70f394d02418208e3ba3abca1656ac');
 assert.deepEqual(guest.targets[0].evidence.map(e=>e.line),[92,105]);
 assert.equal(link.episode,367);
 assert.equal(link.kategorie,'Sliby');
 assert.equal(link.stav,'Splněno později');
 assert.equal(idea.episode,367);
 assert.equal(idea.kategorie,'Návrhy / nápady');
 assert.equal(idea.stav,'Nesplněno');
 const history=catalog.readingProgress.files.filter(e=>e.episode===367);
 assert.equal(history.length,1);
 assert.equal(history[0].fullRead,true);
 assert.equal(history[0].subtitleType,'native-mp3-editorial');
 assert.equal(history[0].olderFindingsUpdated,1);
 assert(!catalog.readingProgress.pendingMissingTranscripts.some(e=>e.episode===367));
}
for(const catalog of [d,d.archive]){
 const exact=catalog.findings.filter(r=>r.episode===368);
 assert.equal(exact.length,5);assert.equal(exact.filter(r=>r.kategorie==='Sliby').length,4);
 assert.equal(exact.filter(r=>r.kategorie==='Návrhy / nápady').length,1);
 assert(exact.every(r=>r.stav==='Nesplněno'&&r.sourceRecording.guid==='af44c9fbd6b0c1ac34f0316c272355db'));
 for(const id of [959,1846])assert.equal(catalog.findings.find(r=>r.candidate===id).mergedFrom.filter(m=>m.episode===368).length,1);
 const [r]=catalog.readingProgress.files.filter(r=>r.episode===368);assert(r.fullRead&&r.findingsAdded===5&&r.mentionsAdded===2&&r.olderFindingsUpdated===0&&r.subtitleType==='native-mp3-editorial');
 assert(!catalog.readingProgress.pendingMissingTranscripts.some(e=>e.episode===368));
 assert(!exact.some(r=>/herohero|labák/i.test(r.tema)));
}
console.log('PASS: #367 closes the exact #352 guest promise, independently checks the public FKS link and leaves its future interview as an idea.');
