import json,re,copy,collections,hashlib
from pathlib import Path
page=Path('sliby/index.html');html=page.read_text();m=re.search(r'(<script type="application/json" id="audit-data">)(.*?)(</script>)',html,re.S);d=json.loads(m[2]);date='2026-12-18';sha='e8fd534e818deffbfa7c2763ca8727d08a6d51d8';srt=Path('captions/episode-367.sk.srt');digest=hashlib.sha256(srt.read_bytes()).hexdigest();assert digest=='49fa5ce515315e5afd1244af667b69790f190b10924cb4245ace75403f58ab9f'
# No new IDs may collide with live rows, archives, source candidates or merged identities.
used=set()
def visit(x):
 if isinstance(x,dict):
  if 'id' in x:used.add(str(x['id']))
  for y in x.values():visit(y)
 elif isinstance(x,list):
  for y in x:visit(y)
visit(d);assert not used.intersection({'1964','1965'})
base=next(r for r in d['findings'] if r['id']=='1962');lines=srt.read_text().splitlines();url=f'https://github.com/Berniocal/vedator/blob/{sha}/captions/episode-367.sk.srt'
rows=[]
for ident,title,sec,line,quote,note in [
 (1964,'Pokračovat po magistru na doktorát',347.902,400,'Určite pôjdem na\u00a0doktorát.','Katarína Magdolenová výslovně říká, že po dokončení magisterského studia určitě půjde na doktorát. Jde o osobní studijní plán hostky, stejně jako další evidované plány hostů; následná debata o zahraniční škole neznamená již dokončené přijetí ani obhajobu. Závěrečný návrh dalšího rozhovoru zůstává samostatnou nezávaznou kartou 1963.'),
 (1965,'Připravit článek s bootstrapem pro stochastické klasické modely',2520.242,2767,'…to ďalej na maticové modely.\nAle teraz plánujeme aj článok,','Katarína popisuje navazující diplomovou práci a výslovný společný plán článku, v němž použijí metodu na stochastické klasické modely. Jde o konkrétní výzkumný a publikační plán účastníků rozhovoru, nikoli o obecnou vědeckou předpověď, plán třetí osoby nebo nový podcastový díl. Pozdější vyprávění o spoluautorech samo nedokládá vydání právě tohoto plánovaného textu. Neztotožňuje se s dřívějšími jinak popsanými články z Irska/Japonska nebo Brna.')]:
 assert quote in '\n'.join(lines)
 r=copy.deepcopy(base);r.update(id=str(ident),candidate=ident,index=0,tema=title,stav='Nesplněno',cile='',vysvetleni=note,seconds=sec,time=f'{int(sec)//3600:02}:{int(sec)//60%60:02}:{int(sec)%60:02}',line=line,sourceURL=f'{url}#L{line}',quote=quote,reviewBatch=44,targets=[],section='other',sectionReason='Konkrétní osobní studijní nebo výzkumný plán účastníka rozhovoru mimo nový tematický podcastový díl.',outcomeNote='Uskutečnění tohoto konkrétního plánu není doložené.',originalStatus='Nedohledáno',timingStatus='Začátek příslušného cue z akusticky zarovnané původní RSS MP3; žádný ruční posun.');r['timeURL']=base['sourceRecording']['audioURL']+f'#t={sec}';rows.append(r)
for a in [d,d['archive']]:
 a['findings'].extend(copy.deepcopy(rows));a['date']=date;a['candidateCount']+=2;a['stage']+='; doplňující audit 44: znovu přečten celý nativní SRT 367, doplněny dva veřejné osobní/výzkumné plány. YouTube zdroj stále nezískán.'
 for r in rows:a['candidateIndex'].append({'id':r['candidate'],'file':'episode-367.sk.srt','episode':367,'time':r['time'],'sec':r['seconds'],'start':r['line'],'end':r['line']+2})
 f=next(r for r in a['files'] if r['episode']==367);f['findingCount']=4;f['scan']='Celý veřejný nativní SRT znovu přečten 18. 12.; celkem 3 závazné veřejné plány (FKS, doktorát, stochastický článek), 1 nápad, 1 doložené starší splnění. Žádné tvrzení o stažení přepisu YouTube.'
 rp=a['readingProgress'];f=next(r for r in rp['files'] if r['episode']==367);f['findingsAdded']=4;f['note']='Celý veřejný nativní SRT 367 znovu přečten. Celkem 3 nové závazné sliby/plány, 1 nápad, 1 doložený starší závazek (352, 13:08). Dva dodatečné plány doplněny v dávce 44. Původní dávka 43 zachovaná. Placené bonusy, žerty o pravopisu bootstrapu a státnicích ani výzkumné plány třetích osob nejsou závazky. YouTube zdroj SRT zůstává nedostupný.';f['supplementalReviewDate']=date
 rp['completedBatches'].append({'batch':44,'episodes':[367],'date':date,'sourceSHA':sha,'cueCount':746,'addedFindings':2,'addedMentions':0,'updatedOlderFindings':0,'sourceAvailability':{'srt':1,'txt':0,'missingEpisodes':[],'txtEpisodes':[]},'summary':'Doplnění po celém opětovném čtení již evidovaného nativního SRT: doktorát a plánovaný stochastický článek. Zpětně porovnány karty 1833,1442,1555,1659,1812,1917,1846; nové splnění nad již doložené pozvání 1833 neprokázáno. Nezískané titulky YouTube nejsou označeny za přečtené.'})
 rp['nextBatch']={'episodes':[367],'startEpisode':367,'status':'Shrnutí, vlastní CZ/SK titulky a Sliby 367 jsou ověřeny z nativního přepisu. Chybí archiv původního SRT YouTube: přímý timedtext vrací 0 bajtů, yt-dlp HTTP 403. Nejasný cíl zmínky 24:19 k ověření. Díl 368 je backlog, nezahajovat před dořešením 367.'}
 rp['availabilityCheck']['date']=date;rp['availabilityCheck']['pendingYoutubeSourceEpisodes']=[367];rp['availabilityCheck']['backlogRegularEpisodes']=[368]
 a['classification']['categoryCounts']=dict(collections.Counter(r['kategorie'] for r in a['findings']));a['classification']['statusCounts']=dict(collections.Counter(r['stav'] for r in a['findings']))
 for opt in a['sections']['options']:opt['count']=sum(r['section']==opt['id'] for r in a['findings'])
 a['sections']['review']['reviewedFindings']=len(a['findings']);a['consolidation']['uniqueFindings']=len(a['findings'])
html=html[:m.start(2)]+json.dumps(d,ensure_ascii=False,separators=(',',':'))+html[m.end(2):];html=re.sub(r'Vedátor · průběžný přehled · [^<]+','Vedátor · průběžný přehled · 18. prosince 2026',html,count=1);page.write_text(html)
print('Added two plans; old identities and batches retained; native full read distinguished from missing YouTube source.')
