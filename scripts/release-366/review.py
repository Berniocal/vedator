import hashlib,json, pathlib,os
root=pathlib.Path('.')
src=root/'captions/source'
cap=root/'captions'
def rd(p):return json.loads(p.read_bytes())
def wr(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def evidence(name):return src/f'episode-366-youtube-{name}.json'
resolver=evidence('audio-resolutions')
d=rd(resolver); tail=rd(evidence('audio-tail-evidence'))
assert d['audioSha256']==tail['media']['podbean']['sha256']=='f1947a7046e68f439910dd908eac13e7bf6df6679df99ecf2db1afb4b805213a'
tail['media']['podbean']['bytes']=86462448
for v in tail['media'].values():
 if isinstance(v,dict):v.pop('localTemporaryPath',None)
wr(evidence('audio-tail-evidence'),tail)
path=cap/'episode-366.json'
final=rd(path); edited=rd(cap/'episode-366.edited.json')
raw=rd(evidence('final-alignment'))
assert raw['lowScoreGroups']==[317] and not raw['largeBoundaryConflicts']
shards=[evidence(f'followup-audio-shard-{i}') for i in range(4)]
docs=[rd(p) for p in shards]
assert all(a['audioSha256']==d['audioSha256'] and a['episode']==366 for a in docs)
passes=[x for a in docs for x in a['passages']]
assert len(passes)==len({(p['start'],p['end'],p['model'],tuple(p['groups']),p['language']) for p in passes})==48
target=rd(pathlib.Path('scripts/release-366/targeted.json'))
for t,g in zip(target,[317,317,317,317,180,192,204]):
 passes.append({**t,'groups':[g],'model':'Systran/faster-whisper-small','language':'sk'})
for p in passes:
 if 316 in p['groups'] and any(s['end']<2645.6 and 'ďakujem.' in s['text'].lower() for s in p['segments']):
  p['groups']=[*p['groups'],317]
target_tags={180:'V dodatečném přepisu jsou jednotlivá slova, ale věta mezi hlavním tvrzením a příkladem zůstává nejednoznačná; v obou jazycích výslovně nesrozumitelné.',
192:'Slova o androgenní pauze jsou doložená. Dodatečný přepis opakuje podobné slovo, ale nekonverguje na přesné znění po „alebo“; nehádat.',
204:'Samostatné dekódování nechává před „No áno“ nejednoznačnou hranici a krátký nejasný zvuk; obě verze jej označují místo domyšlené negace.'}
follow=evidence('followup-audio')
wr(follow,{'episode':366,'audioSha256':d['audioSha256'],'status':'independent-ASR-evidence-reviewed-for-release','sourceShards':{p.name:sha(p) for p in shards},'passages':sorted(passes,key=lambda p:(p['start'],p['end'],p['model'],p['language'] or ''))})
d.update(status='all-audio-questions-resolved',followupReviewSha256=sha(follow),contrastReviewSha256=sha(evidence('contrast-audio')))
for i,item in d['groups'].items():
 i=int(i)
 if item.pop('listeningRequired',False) and i != 316:
  item['reason']+=' '+target_tags[i]
  item['decision']='unclear-mark-preserved'
 item['status']='resolved'
b=2644.904
new={316:('Dobre, ďakujeme veľmi pekne. A potlesk si dajte.','Dobře, moc děkujeme. Zatleskejte si.'),317:('– Ďakujem.\n– Lebo ste boli super.','– Děkuju.\n– Byli jste skvělí.')}
for i,(sk,cs) in new.items():
 normalized={'sk':' '.join(sk.split()),'cs':' '.join(cs.split())}
 e=next(g for g in edited['groups'] if g['group']==i)
 c=next(g for g in final['cues'] if g['sourceGroup']==i)
 c['text']=dict(sk=sk,cs=cs) if i==317 else dict(sk='Dobre, ďakujeme veľmi pekne.\nA potlesk si dajte.',cs='Dobře, moc děkujeme.\nZatleskejte si.')
 c['sourceWordRange']=[0,len(sk.split())];c['translationWordRange']=[0,len(cs.split())]
 e['text']=normalized
 if i==316:
  c['end']=b
  item=d['groups']['316']
  item['reason']='Společná věta před souběhem hlasů. Samostatné „Ďakujem“ vstupuje u konce výzvy; pokračování téhož hlavního hlasu má zřetelné CTC tokeny v 2645.565–2646.125 a je zobrazené společně s druhým hlasem v následujícím titulku.'
 else:
  c['start']=b; c['end']=2646.37
  item=d['groups']['317']={'status':'resolved','followupEvidenceFile':str(follow),'reason':'Large-v3, turbo i small nezávisle zachycují „Ďakujem“ kolem 2644.86–2645.40; CTC předchozí skupiny potvrzuje souběžný dovětek do 2646.125. Nejde o nový výrok v pozdějším původním titulku. Dva hlasy jsou zobrazeny současně.'}
 item.update(textSk=normalized['sk'],textCs=normalized['cs'])
d['lowScoreAcceptance']={'317':{'textSk':next(g['textSk'] for g in raw['groups'] if g['group']==317),'reason':d['groups']['317']['reason'],'independentCtcDecode':next(g['independentCtcDecode'] for g in raw['groups'] if g['group']==317),'evidenceFile':str(follow),'displayCorrection':{'pairedSourceGroup':316,'boundary':b,'end':2646.37,'wordWindow':[2644.82,2645.52],'word':'Ďakujem','rawAlignmentSha256':sha(evidence('final-alignment'))}}}
wr(resolver,d);wr(path,final);wr(cap/'episode-366.edited.json',edited)
def time(s):
 ms=round(s*1000);h,ms=divmod(ms,3600000);m,ms=divmod(ms,60000);s,ms=divmod(ms,1000);return f'{h:02}:{m:02}:{s:02},{ms:03}'
for l in ['cs','sk']:
 (cap/f'episode-366.{l}.srt').write_text('\n\n'.join(f"{i}\n{time(c['start'])} --> {time(c['end'])}\n{c['text'][l]}" for i,c in enumerate(final['cues'],1))+'\n')

manifest=src/'youtube-episode-366-manifest.json'
m=rd(manifest)
m['status']='editorially-reviewed-acoustically-aligned-registered'
m['episodes'][0].update(captionFile='captions/episode-366.json',cueCount=len(final['cues']),alignedAudioSha256=d['audioSha256'],clockCorrectionGroups=[317])
wr(manifest,m)
