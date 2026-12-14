"""Audit episode 49: exact original MP3, complete reviewed ASR lineage, both SRTs and precise chapter targets."""
import argparse,hashlib,json,re
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('--audio',type=Path)
p.add_argument('--registered',action='store_true')
p.add_argument('--artifact-root',type=Path,default=Path('.'))
a=p.parse_args()
def rd(p):return json.loads(Path(p).read_bytes())
def sha(p):
 with Path(p).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
r=a.artifact_root
base=r/'captions/episode-49'
track=rd(base.with_suffix('.json')); edit=rd(base.with_suffix('.edited.json'))
src=track['source']; pub=track['cues']; audit=edit['review']; clock=audit['editorialAndClock']
native='https://mcdn.podbean.com/mf/web/t2heb3/ep_49_final.mp3'
guid='vedatorskypodcast.podbean.com/df3a553f-38f7-38e4-b4bb-e3532499c02f'
assert track['version']==1 and track['episode']==edit['episode']==49 and track['guid']==edit['guid']==guid
assert track['quality']=='editorial-corrected-MP3-checked'
assert track['languages']==2 and track['youtubeId']=='8zsH5dUk1Jc'
assert src==edit['source'] and src['audio']==native and src['audioBytes']==53725371
assert src['audioSha256']=='413f8122c5bdf0ba4fa6d332ef45761d98244bce9d534b4b9703968d7067e026'
if a.audio:assert a.audio.stat().st_size==src['audioBytes'] and sha(a.audio)==src['audioSha256']
idx=rd(r/'audio-seek-index.json')['entries'][native]
assert idx['size']==src['audioBytes'] and idx['duration']==src['duration']==3187.539592 and len(idx['anchors'])==3051
assert src['sourceDuration']==3187.513469 and idx['anchors'][0]==[0,0]
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:],strict=False))
assert audit['completeBilingualEditorialRevision'] and audit['sourceAsrWords']==7006 and audit['sourceGroups']==673
assert set(audit['sourceChunkSha256'])=={f'{i:03}' for i in range(27)}
assert all(re.fullmatch('[a-f0-9]{64}',s) for s in list(audit['sourceChunkSha256'].values())+[audit[k] for k in ('editorialBaselineSha256','exactAlignedDisplaySha256','exactLocalValidationSha256')])
assert clock['originalAudioTimeline'] and not clock['humanAudioListenClaim'] and clock['reviewedOriginalAcousticWindows']>=120
layout=clock['nativeQualityAssurance']
assert len(pub)==len(edit['cues'])==layout['allCueLayoutChecked']
assert 1000<=len(pub)<=1200 and layout['nativeBrowserExactSeeks']==48
assert layout['allCueLayoutWidths']==[360,390] and layout['allCueLayoutScales']==[1,1.3] and layout['allCueLayoutModes']==['mp3','video','reader']
assert 11.5<pub[0]['start']<14.5 and 3180.0<pub[-1]['end']<3187.50
consumed=0; reviewed=0; sourceGroups=set(); brief=[]; short=[]; unknown=[]
for i,(c,x) in enumerate(zip(pub,edit['cues'],strict=True)):
 assert all(x[k]==v for k,v in c.items())
 lo,hi=x['asrWordRange']; assert lo==consumed<=hi
 assert hi>lo or x.get('emptyCanonicalRangeReason'),x['reviewId']
 consumed=hi
 assert x['sourceGroupIndices'];sourceGroups.update(x['sourceGroupIndices'])
 assert 0<=c['start']<c['end']<=src['duration'] and c['start']==x['speechStart']<x['speechEnd']
 m=x['editorialAndClock']; u,v=m['sourceWindow'];assert u-.002<=x['speechStart']<x['speechEnd']<=v+.002
 assert c['end']==(pub[i+1]['start'] if i<len(pub)-1 else round(x['speechEnd']+.62,3))
 assert x['speechEnd']-c['end']<=.25,x['reviewId']
 if x['ctcMean'] is None or x['ctcMean']<.18:assert m.get('localEvidence') or m.get('foreignSpeech'),x['reviewId']
 if c['end']-c['start']<.61:
  assert (c['end']-c['start'])>=.5 and m.get('shortDialogue') and max(len(t.split()) for t in c['text'].values())<=2,x['reviewId']
  short.append(i+1)
 if m.get('readingPace'):brief.append(i+1)
 assert set(c['text'])=={'cs','sk'}
 assert all(1<=len(t.splitlines())<=2 and all(0<len(line)<=48 and line.strip()==line for line in t.splitlines()) for t in c['text'].values())
 if any('[' in t for t in c['text'].values()):
  assert m.get('unintelligible') and all(re.search(r'\[(nejasné|nesrozumitelné|nezrozumiteľné)\]',t,re.I) for t in c['text'].values()),x['reviewId']
  unknown.append(i+1)
 assert not any(re.search(r'\[(overiť|ověřit|k ověření)[^\]]*\]|<non-speech>',t,re.I) for t in c['text'].values()),x['reviewId']
assert consumed==7006 and sourceGroups==set(range(673))
assert brief==[x['cue'] for x in clock['shortFastReview']]
assert short==[x['cue'] for x in clock['standaloneShortDialogue']] and len(short)==1
assert unknown==[x['cue'] for x in clock['literalCorrectionsAndShortUncertainty']]
assert set(clock['trackedNativeTailDispositions'])=={'635-00'}
links=clock['earlierEpisodeMentions']
assert clock['referenceAudit']['status']=='complete' and clock['referenceAudit']['discardedLeads']
assert [(z['episode'],z['chapterAt']) for z in links]==[(34,103),(40,193),(40,357),(32,580),(6,659),(27,2281)]
assert all(z['at']>=z['chapterAt'] and z['evidence'].strip() for z in links)
def norm(s):return ' '.join(s.split())
for l in links:
 cs=[c for c in pub if c['start']==l['at']]
 assert len(cs)==1 and all(norm(l['phrase'][k]) in norm(cs[0]['text'][k]) for k in ('cs','sk'))
def ms(t):
 h,m,s,tail=map(int,re.split('[:,]',t))
 return (((h*60+m)*60+s)*1000+tail)
for lg in ('cs','sk'):
 blocks=base.with_suffix(f'.{lg}.srt').read_text().strip().split('\n\n')
 assert len(blocks)==len(pub)
 for i,(piece,c) in enumerate(zip(blocks,pub,strict=True),1):
  ind,times,text=piece.split('\n',2)
  assert int(ind)==i and list(map(ms,times.split(' --> ')))==[round(c['start']*1000),round(c['end']*1000)] and text==c['text'][lg]
if a.registered:
 v,=[x for x in rd(r/'episode-videos.json') if x['episode']==49 and x['guid']==guid]
 d=rd(r/'content-v2.json'); ep,=[x for x in d['episodes'] if x['id']==guid]
 assert ep['youtubeId']==v['youtubeId']==track['youtubeId'] and ep['captionFile']==v['captionFile']=='captions/episode-49.json' and ep['enclosure']==native
 real=ep.get('references') or []
 assert len(real)==len(links)
 assert len([x for x in rd(r/'episode-references.json')['references'] if x['fromGuid']==guid])==len(links)
 for x,l in zip(real,links,strict=True):
  assert all(x[k]==l[k] for k in ('episode','at','chapterAt','topic','phrase'))
 for lg in ('sk','cs'):
  chap=d['nonquestions']['episodes']['49'][lg]
  for l in links:
   assert max(z['seconds'] for z in chap if z['seconds']<=l['at'])==l['chapterAt']
print(f'#49 native MP3 caption and chapter-link gates passed: {len(pub)} bilingual pairs and {len(links)} references')
