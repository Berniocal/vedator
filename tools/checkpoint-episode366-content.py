#!/usr/bin/env python3
"""Idempotent content-only checkpoint; no runtime or personal-state changes."""
import collections,copy,hashlib,json,re
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
page=ROOT/'sliby/index.html'; html=page.read_text(); match=re.search(r'(<script type="application/json" id="audit-data">)(.*?)(</script>)',html,re.S); data=json.loads(match[2])
if any(x['episode']==366 for x in data['readingProgress']['files']):
 print('Episode 366 reading checkpoint already exists; preserve later work.');raise SystemExit
source=ROOT/'captions/source/episode-366-youtube-original.sk.srt';sha=hashlib.sha256(source.read_bytes()).hexdigest();assert sha=='37f467c58b142702975e72eeb191836170c768dda23b68fa18cc6d529ce6eef7'
file='vedatorsky-podcast-366-testosteron.srt';commit='fc488001e17db9c5e491c82acee4aadb504a0e17';url=f'https://github.com/Berniocal/vedator-test/blob/{commit}/titulky/{file}'
record=json.loads((ROOT/'captions/source/episode-366-rss-identity.json').read_text());audio=record['enclosure'];guid=record['id'];date='2026-12-04'
allids=set()
def ids(v):
 if isinstance(v,dict):
  if 'id' in v:allids.add(str(v['id']))
  for x in v.values():ids(x)
 elif isinstance(v,list):
  for x in v:ids(x)
ids(data)
assert not allids.intersection({'1959','1960','1961'}),'ID collision'
def row(id,tema,category,sec,line,quote,note):
 sec=float(sec);time=f'{int(sec)//3600:02}:{int(sec)//60%60:02}:{int(sec)%60:02}'
 return dict(id=str(id),candidate=id,index=0,kategorie=category,tema=tema,stav='Nesplněno',cile='',vysvetleni=note,episode=366,episodeLabel='366',sourceTitle=record['title'],time=time,seconds=sec,file=file,line=line,sourceURL=f'{url}#L{line}',playURL='https://bernio.cz/vedator/#episode=366',targets=[],fullRead=True,reviewBatch=42,timingStatus='Začátek zdrojového cue YouTube; vazba nové RSS MP3 čeká na akustické ověření. Nepublikovat neověřený posun.',quote=quote,originalCategory='Námět / nápad' if category=='Návrhy / nápady' else 'Slib / plán',originalStatus='Nedohledáno',section='other',sectionReason='Akce, jiný výstup či činnost mimo samostatný tematický podcastový díl.',outcomeNote='Uskutečnění není doložené.',categoryNote='',sourceRecording={'number':366,'guid':guid,'title':record['title'],'date':record['date'],'audioURL':audio},timeURL=f'{audio}#t={sec:g}')
new=[row(1959,'Stát se pravidelnými hosty Malého knižního festivalu v Senici','Návrhy / nápady',183.159,343,'vážime a snáď sa staneme stálicou','Přejí si opakovanou účast na festivalu; následuje žert o nenápadném pozvání sebe sama. Jde o nezávazné přání do budoucna, nikoli pevně sjednané další vystoupení. Odlišeno od už uskutečněné jednotlivé účasti slíbené v 363.'),row(1960,'Použít přirovnání produkce testosteronu jako motiv na tričko','Návrhy / nápady',2172.440,3855,'takmer na tričko toto. [smiech]','Žertovně označují předchozí přirovnání denní produkce testosteronu k množství býčích varlat za motiv na tričko. Nezávazný nápad na předmět; žádná výroba, prodej ani vědecké ověření čísel tím nejsou doložené.')]
mention=row(1961,'Přednáška Hledání mimozemského života – dvě vystoupení 7. prosince','Sliby',2596.319,4647,'Bratislave. Budem mať dve prednášky. Eh,','Samuel v podmíněném avízu uvádí 7. prosince v KC Dunaj, dvě přednášky v 17 a 19 hodin. Předchozí žert o již proběhlé akci je vzápětí podmíněn datem vydání, proto není důkazem splnění. Jde o stejné plánované veřejné vystoupení jako v 355–365.')
fulfilled={'number':366,'title':record['title'],'date':record['date'],'url':record['link'],'audioURL':audio,'timeURL':f'{audio}#t=151.04','verification':'complete-public-transcript','verificationNote':'Moderátoři výslovně říkají, že jsou na Malém knižním festivalu v Senici, oslovují publikum a děkují organizátorům. Tím je doložena účast; přesné datum nahrávání se neodvozuje.','evidence':[{'episode':366,'time':'00:02:31','sec':151.04,'label':'Přímé uvedení místa současného živého nahrávání','quote':'Sme na eh na Malom knižnom festivale v','file':file,'line':287,'sourceURL':f'{url}#L287','timeURL':f'{audio}#t=151.04'}]}
for section in [data,data['archive']]:
 assert not any(r['id'] in ['1959','1960'] for r in section['findings'])
 section['findings'].extend(copy.deepcopy(new))
 festival=next(r for r in section['findings'] if r['id']=='1937');festival.update(stav='Splněno později',cile='366',outcomeNote='Skutečná účast a živé nahrávání na jmenovaném festivalu jsou přímo doložené v 366.');festival['vysvetleni']+=' V dílu 366 od 2:31 přímo uvádějí, že jsou na Malém knižním festivalu v Senici, a děkují organizátorům a přítomnému publiku. To dokládá uskutečnění účasti, nikoli odhad přesného data nebo automaticky další budoucí účasti.';festival['targets'].append(copy.deepcopy(fulfilled))
 lecture=next(r for r in section['findings'] if r['id']=='1846');lecture.setdefault('mergedFrom',[]).append(copy.deepcopy(mention));lecture['vysvetleni']+=' Díl 366 znovu avizuje 7. prosince v KC Dunaj, dvě přednášky v 17 a 19 hodin; podmíněný žert o minulé akci není doklad uskutečnění.'
 section['date']=date;section['sourceSHA']=commit;section['catalogCount']=409;section['catalogSHA']='8620c3942b4b40ff976a13b6419550a3cab5b33b';section['srtCount']+=1;section['cueCount']+=1206;section['candidateCount']+=3
 section['stage']+='; dávka 42: celý veřejný SRT 366, dvě nové nezávazné myšlenky, jedna opakovaná zmínka a doložená festivalová účast; časová a vlastní titulková kontrola pending'
 for rowx in new+[mention]:section['candidateIndex'].append({'id':rowx['candidate'],'file':file,'episode':366,'time':rowx['time'],'sec':rowx['seconds'],'start':rowx['line'],'end':rowx['line']+2})
 section['files'].append({'file':file,'episode':366,'cueCount':1206,'sha256':sha,'findingCount':2,'mentionCount':1,'fullRead':True,'scan':'Přečten celý veřejný YouTube SRT od úvodu po závěr; 2 nápady, 1 připojená zmínka, 1 doložená starší účast. Akustická kontrola čeká.','url':url})
 for f in section['files']:
  if f['episode']==365:f['scan']='Celý veřejný SRT přečten; vlastní titulky 515 CZ/SK a produkční soubory ověřeny 4. 12. 2026.'
 reading=section['readingProgress'];reading['files'].append({'episode':366,'file':file,'sha256':sha,'status':'Přečten celý přepis','cueCount':1206,'start':'00:00:01.309','lastCue':'00:44:56.599','findingsAdded':2,'mentionsAdded':1,'olderFindingsUpdated':1,'fullRead':True,'note':'Celý veřejný SRT přečten včetně reklamy, úvodu, rozhovoru, závěru a bonusové ukázky. Dva nápady a jedna opakovaná zmínka, doložená festivalová účast; nula nových závazných slibů. Neveřejné bonusy vyloučeny; žert o zákroku, vědecké hypotézy, plány třetích osob a všeobecné povzbuzení ke studiu nejsou autorské závazky.','transcriptQuality':'Automatické slovenské titulky místy chybují; nejasná řeč se nedomýšlí. Textový průchod hotový, vlastní redakce/ASR/CTC čeká.','sourceSHA':commit,'date':date,'audioVerified':False,'acousticVerified':False,'humanListeningVerified':False,'videoID':'duPHf5o86Mw','subtitleLanguage':'sk','subtitleType':'automatic','result':'checked-with-findings','guid':guid,'rssAudioURL':audio})
 reading['completedBatches'].append({'batch':42,'episodes':[366],'date':date,'sourceSHA':commit,'cueCount':1206,'addedFindings':2,'addedMentions':1,'updatedOlderFindings':1,'sourceAvailability':{'srt':1,'txt':0,'missingEpisodes':[],'txtEpisodes':[]},'summary':'Celý veřejný SRT 366 přečten; dva nezávazné nápady, opakované avízo přednášky, skutečná festivalová účast. Nula nových závazných slibů. Vlastní titulky a bezpečná migrace RSS jsou pending.'})
 reading['nextBatch']={'episodes':[366],'startEpisode':366,'status':'Navázat na 366: časové kotvy nové Podigee MP3, úplná redakce SK/CZ, nezávislé ASR nejasné řeči, CTC, seek/layout/browser a produkce. Nezačínat nový díl. Zdrojový SRT je dostupný a celý přečtený.'}
 check=reading['availabilityCheck'];check.update(date=date,checkedCurrentSourceSHA=commit);check['episodes'].append(366);check['regularEpisodes'].append(366);check['newlyAvailableEpisodes'].append(366);check['srt']+=1
 section['classification']['categoryCounts']=dict(collections.Counter(r['kategorie'] for r in section['findings']));section['classification']['statusCounts']=dict(collections.Counter(r['stav'] for r in section['findings']))
 section['sections']['review']['reviewedFindings']=len(section['findings'])
 section['consolidation']['uniqueFindings']=len(section['findings'])
 counts=collections.Counter(r['section'] for r in section['findings'])
 for option in section['sections']['options']:option['count']=counts[option['id']]
html=html[:match.start(2)]+json.dumps(data,ensure_ascii=False,separators=(',',':'))+html[match.end(2):]
html=html.replace('Vedátor · průběžný přehled · 12. listopadu 2026','Vedátor · průběžný přehled · 4. prosince 2026')
page.write_text(html);print('Content checkpoint: 2 new ideas, 1 attached mention, 1 fulfilled older promise; no new firm promise; source read 1206 cues.')
