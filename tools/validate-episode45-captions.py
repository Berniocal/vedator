"""Verify the exact episode 45 podcast source, bilingual assets, and in-chapter links."""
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
base=r/'captions/episode-45'
track=rd(base.with_suffix('.json')); edit=rd(base.with_suffix('.edited.json'))
src=track['source']; pub=track['cues']; audit=edit['review']; clock=audit['editorialAndClock']
native='https://mcdn.podbean.com/mf/web/nf2385/VP_45_Drakova_rovnica_FINAL.mp3'
guid='vedatorskypodcast.podbean.com/58ac0ace-0e49-32ec-bcb3-e302d06de44f'
assert track['version']==1 and track['episode']==edit['episode']==45 and track['guid']==edit['guid']==guid
assert track['quality']=='editorial-corrected-MP3-checked'
assert track['languages']==2 and track['youtubeId']=='omHmXxgFr5Y'
assert src==edit['source'] and src['audio']==native and src['audioBytes']==35320906
assert src['audioSha256']=='445360b8b4d020dd14f70d2aa7c8c6e37831a1862109deeae7cf72cb00c812f3'
if a.audio:assert a.audio.stat().st_size==src['audioBytes'] and sha(a.audio)==src['audioSha256']
idx=rd(r/'audio-seek-index.json')['entries'][native]
assert idx['size']==src['audioBytes'] and idx['duration']==src['duration']==2003.983673 and len(idx['anchors'])==1918
assert src['sourceDuration']==2003.9225625 and idx['anchors'][0]==[0,0]
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
assert audit['completeBilingualEditorialRevision'] and audit['sourceAsrWords']==4797
assert len(audit['sourceChunkSha256'])==17 and set(audit['sourceChunkSha256'])=={f'{i:03}' for i in range(17)}
assert audit['editorialInputSha256']==audit['alignmentInputSha256'] and re.fullmatch('[a-f0-9]{64}',audit['editorialInputSha256'])
assert clock['originalAudioTimeline'] and not clock['humanAudioListenClaim'] and clock['reviewedOriginalAcousticWindows']>=85
layout=clock['nativeQualityAssurance']
assert len(pub)==len(edit['cues'])==layout['allCueLayoutChecked'] and 430<=len(pub)<=850
assert layout['allCueLayoutWidths']==[360,390] and layout['allCueLayoutScales']==[1,1.3] and layout['allCueLayoutModes']==['mp3','video','reader']
assert 11.5<pub[0]['start']<14.5 and 1997.5<pub[-1]['end']<2003.922563
consumed=0; reviewed=0
for i,(c,x) in enumerate(zip(pub,edit['cues'],strict=True)):
 assert all(x[k]==v for k,v in c.items())
 lo,hi=x['asrWordRange']; assert lo==consumed<=hi
 assert hi>lo or x.get('restoredFromSourceAudio') or x.get('recordedUnintelligibleSpeech'),x['reviewId']
 consumed=hi
 assert 0<=c['start']<c['end']<=src['duration'] and c['start']==x['speechStart']<x['speechEnd']
 manual=x.get('boundaryOrTextReview',{}).get('manual',{})
 assert c['end']==(pub[i+1]['start'] if i<len(pub)-1 else manual.get('displayEnd',x['speechEnd']))
 if i==len(pub)-1:assert 0<=c['end']-x['speechEnd']<=.9
 if manual:
  reviewed+=1
  assert manual['evidence'].strip() and manual['method'].strip()
  assert manual['sourceWindow'][0]<=x['speechStart']<x['speechEnd']<=manual['sourceWindow'][1]
 if x['ctcMean'] is None or x['ctcMean']<.18:assert manual,x['reviewId']
 if x['speechEnd']-c['end']>.25:assert manual.get('spokenOverlapEvidence'),x['reviewId']
 if c['end']-c['start']<.61:
  assert c['end']-c['start']>=.28 and manual.get('shortDisplayEvidence') and max(len(t.split()) for t in c['text'].values())<=3,x['reviewId']
 assert set(c['text'])=={'cs','sk'}
 assert all(1<=len(t.splitlines())<=2 and all(0<len(line)<=48 and line.strip()==line for line in t.splitlines()) for t in c['text'].values())
 assert not any(re.search(r'\[(overiť|ověřit|k ověření)[^\]]*\]|<non-speech>',t,re.I) for t in c['text'].values()),x['reviewId']
assert consumed==4797 and reviewed==clock['reviewedBoundaryOrTextEntries']
links=clock['earlierEpisodeMentions']
assert clock['referenceAudit']['status']=='complete'
assert {z['episode'] for z in links}=={27,32,36,40}
assert all(z['chapterAt'] in [82,215,363,780,1130] and z['at']>=z['chapterAt'] for z in links)
assert len(links)==12
for pair,count in {(27,82):1,(32,82):1,(36,82):1,(40,82):3,(32,215):2,(36,215):1,(32,363):1,(40,780):1,(40,1130):1}.items():assert sum((z['episode'],z['chapterAt'])==pair for z in links)==count
assert clock['referenceAudit']['unverifiedLeads'], 'Audit should retain checked non-link cases'
assert all(z['audioWindow'][0]<=z['at']<z['audioWindow'][1] and z['evidence'].strip() for z in links)
def norm(s):return ' '.join(s.split())
for l in links:
 cs=[c for c in pub if c['start']==l['at']]
 assert len(cs)==1 and all(norm(l['phrase'][k]) in norm(cs[0]['text'][k]) for k in ('cs','sk'))
assert all(not x.get('confirmed') for x in clock['referenceAudit']['unverifiedLeads'])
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
 v,=[x for x in rd(r/'episode-videos.json') if x['episode']==45 and x['guid']==guid]
 d=rd(r/'content-v2.json'); ep,=[x for x in d['episodes'] if x['id']==guid]
 assert ep['youtubeId']==v['youtubeId']==track['youtubeId'] and ep['captionFile']==v['captionFile']=='captions/episode-45.json' and ep['enclosure']==native
 real=ep.get('references') or []
 assert len(real)==len(links)
 assert len([x for x in rd(r/'episode-references.json')['references'] if x['fromGuid']==guid])==len(links)
 links=sorted(links,key=lambda x:(x['at'],x['episode']))
 for x,l in zip(real,links,strict=True):
  assert all(x[k]==l[k] for k in ('episode','at','chapterAt','topic','phrase'))
 for lg in ('sk','cs'):
  chap=d['nonquestions']['episodes']['45'][lg]
  assert len(chap)==15 and len({z['seconds'] for z in chap})==15
  for l in links:
   assert max(z['seconds'] for z in chap if z['seconds']<=l['at'])==l['chapterAt']
print(f'#45 native MP3 caption and chapter-link gates passed: {len(pub)} bilingual pairs and {len(links)} references')
