import json,re
from pathlib import Path
p=Path('sliby/index.html');h=p.read_text();m=re.search(r'(<script type="application/json" id="audit-data">)(.*?)(</script>)',h,re.S);d=json.loads(m[2]);assert len(d['findings'])==917
for a in [d,d['archive']]:
 rp=a['readingProgress'];f=next(x for x in rp['files'] if x['episode']==367)
 f['youtubeSource']={'file':'titulky/vedatorsky-podcast-367-kvantove-snurky.sk.srt','repository':'Berniocal/vedator-test','sourceSHA':'1f4a666eb6e142452c9b20659b8026d1b7377418','sha256':'7887c49093fcfdb044b902c0fa5ceab234bc8735a7f35d1d84c01291567bb067','cueCount':1575,'videoID':'8Ft39pkGcjE','language':'sk','type':'automatic','fullRead':False,'status':'archived-full-read-and-native-acoustic-comparison-pending','githubReadbackVerified':True}
 f['note']+=' Aktualizace 25.12.: původní SK YouTube JSON3 byl standardním yt-dlp získán, věrně převeden a ověřen opětovným načtením z GitHubu. Nový zdroj má 1575 cue; celé redakční čtení a přímé akustické porovnání s MP3 teprve čeká. fullRead tohoto souboru zůstává false; dosavadní fullRead se vztahuje jen k nativnímu MP3 SRT.'
 rp['availabilityCheck']['pendingYoutubeSourceEpisodes']=[];rp['availabilityCheck']['pendingYoutubeReviewEpisodes']=[367]
 rp['nextBatch']['status']='Nejdříve dokončit PR423/CI/deploy. Původní SK YouTube SRT 367 již archivován; čeká úplné čtení a přímé akustické porovnání s nativní MP3. Nejasný cíl zmínky 24:19 nehádat. Zachovat ručně dokončený obsah 368; 369 je backlog.'
h=h[:m.start(2)]+json.dumps(d,ensure_ascii=False,separators=(',',':'))+h[m.end(2):];p.write_text(h)
