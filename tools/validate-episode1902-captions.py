"""Verify the exact episode 1902 podcast source, bilingual assets, and in-chapter links."""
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
base=r/'captions/episode-1902'
track=rd(base.with_suffix('.json')); edit=rd(base.with_suffix('.edited.json'))
src=track['source']; pub=track['cues']; audit=edit['review']; clock=audit['editorialAndClock']
native='https://mcdn.podbean.com/mf/web/3gwrrz/ZV_2_edit.mp3'
guid='vedatorskypodcast.podbean.com/18ac479e-754f-34e6-8a7a-3bb605910da2'
assert track['version']==1 and track['episode']==edit['episode']==1902 and track['guid']==edit['guid']==guid
assert track['quality']=='editorial-corrected-MP3-checked'
assert track['languages']==2 and track['youtubeId']=='zbPnDT7_p_E'
assert src==edit['source'] and src['audio']==native and src['audioBytes']==58981830
assert src['audioSha256']=='851f900251e46e6e6b7466ca086049a6a46b0ec88e7ca0191c6436df11219456'
if a.audio:assert a.audio.stat().st_size==src['audioBytes'] and sha(a.audio)==src['audioSha256']
idx=rd(r/'audio-seek-index.json')['entries'][native]
assert idx['size']==src['audioBytes'] and idx['duration']==src['duration']==4528.091429 and len(idx['anchors'])==4334
assert src['sourceDuration']==4528.0165625
assert idx['anchors'][0]==[93,0] and idx['anchors'][-1]==[58974429,4527.542857]
if a.audio:
 with a.audio.open('rb') as f:header=f.read(128)
 assert header[:3]==b'ID3' and header[3]==3 and all(i<128 for i in header[6:10])
 id3_end=10+sum(x<<(7*(3-i)) for i,x in enumerate(header[6:10]))
 assert id3_end==idx['anchors'][0][0] and header[id3_end]==0xff and header[id3_end+1]&0xe0==0xe0
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
assert audit['completeBilingualEditorialRevision'] and audit['sourceAsrWords']==11153
assert len(audit['sourceChunkSha256'])==38 and set(audit['sourceChunkSha256'])=={f'{i:03}' for i in range(38)}
assert audit['editorialInputSha256']==audit['alignmentInputSha256'] and re.fullmatch('[a-f0-9]{64}',audit['editorialInputSha256'])
assert clock['originalAudioTimeline'] and not clock['humanAudioListenClaim'] and clock['reviewedOriginalAcousticWindows']>=120
layout=clock['nativeQualityAssurance']
assert len(pub)==len(edit['cues'])==layout['allCueLayoutChecked'] and 1000<=len(pub)<=2100
assert layout['allCueLayoutWidths']==[360,390] and layout['allCueLayoutScales']==[1,1.3] and layout['allCueLayoutModes']==['mp3','video','reader']
assert 11.5<pub[0]['start']<14.5 and 4519.92<pub[-1]['end']<4521.0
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
 if x.get('sourceSummaryOnly'):assert manual and manual.get('summaryOnly'),x['reviewId']
 assert set(c['text'])=={'cs','sk'}
 assert all(1<=len(t.splitlines())<=2 and all(0<len(line)<=48 and line.strip()==line for line in t.splitlines()) for t in c['text'].values())
 assert not any(re.search(r'\[(overiť|ověřit|k ověření)[^\]]*\]|<non-speech>',t,re.I) for t in c['text'].values()),x['reviewId']
assert consumed==11153 and reviewed==clock['reviewedBoundaryOrTextEntries']
safe_summaries=[x for x in edit['cues'] if x.get('sourceSummaryOnly')]
assert not safe_summaries, 'The thematic content of episode 1902 does not need summary-only substitutions.'
assert not any(x.get('foreignSpeechOriginal') for x in edit['cues']), 'English terms in Slovak do not create an alternate audio track.'
omitted=clock['omittedASRHypotheses']
assert len(omitted)==1 and omitted[0]['id']=='976' and omitted[0]['asrWordRange']==[11148,11153]
assert omitted[0]['evidence'].strip()
for lo,hi in [(119.8,142.0),(146.2,149.9),(1109.6,1110.95),(1560.0,1582.2),(1920.2,1927.2),(4200.0,4223.4)]:
 assert any(lo<=x['start']<hi and x.get('restoredFromSourceAudio') for x in edit['cues']), (lo,hi,'native restored speech is missing')
assert sum(t.casefold().count('ďakujeme') for x in pub if 4519.2<x['start'] for t in (x['text']['sk'],))<=1
links=clock['earlierEpisodeMentions']
assert clock['referenceAudit']['status']=='complete'
assert [(z['episode'],z['chapterAt']) for z in links]==[(1901,11),(1901,3524)]
assert all(z['at']>=z['chapterAt'] for z in links)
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
 v,=[x for x in rd(r/'episode-videos.json') if x['episode']==1902 and x['guid']==guid]
 d=rd(r/'content-v2.json'); ep,=[x for x in d['episodes'] if x['id']==guid]
 assert ep['youtubeId']==v['youtubeId']==track['youtubeId'] and ep['captionFile']==v['captionFile']=='captions/episode-1902.json' and ep['enclosure']==native
 real=ep.get('references') or []
 assert len(real)==len(links)
 assert len([x for x in rd(r/'episode-references.json')['references'] if x['fromGuid']==guid])==len(links)
 links=sorted(links,key=lambda x:(x['at'],x['episode']))
 for x,l in zip(real,links,strict=True):
  assert all(x[k]==l[k] for k in ('episode','at','chapterAt','topic','phrase'))
 for lg in ('sk','cs'):
  chap=d['nonquestions']['episodes']['1902'][lg]
  assert len(chap)==34 and len({z['seconds'] for z in chap})==34
  for l in links:
   assert max(z['seconds'] for z in chap if z['seconds']<=l['at'])==l['chapterAt']
print(f'#1902 native MP3 caption and chapter-link gates passed: {len(pub)} bilingual pairs and {len(links)} references')
