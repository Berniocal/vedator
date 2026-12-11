import json,re,copy
from pathlib import Path
p=Path('sliby/index.html');s=p.read_text();m=re.search(r'(<script type="application/json" id="audit-data">)(.*?)(</script>)',s,re.S);d=json.loads(m[2]);e=json.load(open('captions/source/episode-367-processing-status.json'))
for a in [d,d['archive']]:
 a['date']='2026-12-11';r=a['readingProgress'];r['pendingMissingTranscripts']=[x for x in r['pendingMissingTranscripts'] if x['episode']!=367]
 r['pendingMissingTranscripts'].append({'episode':367,'status':'pending: YouTube LOGIN_REQUIRED – Přihlaste se a potvrďte, že nejste robot; žádné captionTracks. Zdrojový SRT v ověřeném main chybí.','date':'2026-12-11','catalogOnly':False,'fullRead':False,'guid':e['guid'],'rssAudioURL':e['audio'],'officialArticle':e['officialArticle'],'candidateYoutubeId':e['candidateYoutubeId'],'sourceSHA':e['sourceRepositorySHA'],'findings':None})
 r['nextBatch']={'episodes':[367],'startEpisode':367,'status':'Díl 366 dokončen a živě ověřen (591 CZ/SK titulků, PR #358). Navázat na 367: veřejný YouTube přístup odmítl přihlášení/ověření robota. SRT nezískán, fullRead=false, nálezy nevyhodnocené; nejde o nulový nález.'}
 r['availabilityCheck']['date']='2026-12-11';r['availabilityCheck']['checkedCurrentSourceSHA']=e['sourceRepositorySHA'];r['availabilityCheck']['pendingNewRegular']=[367]
 # Keep all complete reading records and historical batches unchanged.
 assert not any(x['episode']==367 for x in r['files'])
s=s[:m.start(2)]+json.dumps(d,ensure_ascii=False,separators=(',',':'))+s[m.end(2):];s=s.replace('Vedátor · průběžný přehled · 4. prosince 2026','Vedátor · průběžný přehled · 11. prosince 2026');p.write_text(s)
print('Pending 367 recorded; no findings or fullRead invented; 366 completion preserved.')
