"""Verify the archive identity, bilingual track, native clock, source lineage and chapter links."""
import argparse,hashlib,json,re
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('--audio',type=Path)
p.add_argument('--registered',action='store_true')
p.add_argument('--artifact-root',type=Path,default=Path('.'))
args=p.parse_args()
def rd(path):return json.loads(Path(path).read_bytes())
def sha(path):
 with Path(path).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
r=args.artifact_root
base=r/'captions/episode-40'
track=rd(base.with_suffix('.json')); edit=rd(base.with_suffix('.edited.json'))
src=track['source']; pub=track['cues']; audit=edit['review']; clock=audit['editorialAndClock']
native='https://mcdn.podbean.com/mf/web/iwckuk/EP40_FINAL.mp3'
guid='vedatorskypodcast.podbean.com/db14c252-615f-3f52-bbe3-1f9cd2df1fc3'
assert track['version']==1 and track['episode']==edit['episode']==40 and track['guid']==edit['guid']==guid
assert track['quality']=='editorial-corrected-MP3-checked'
assert track['languages']==2 and track['youtubeId']=='SGuI9gpduoc'
assert src==edit['source'] and src['audio']==native and src['audioBytes']==56236008
assert src['audioSha256']=='acde0b36cd5890e9e7c2d0de6f229841d0eeaa1e4a03fb18b7347a3ccb7c8b9b'
if args.audio:assert args.audio.stat().st_size==src['audioBytes'] and sha(args.audio)==src['audioSha256']
a=rd(r/'audio-seek-index.json')['entries'][native]
assert a['size']==src['audioBytes'] and a['duration']==src['duration']==3219.672 and len(a['anchors'])==3195
assert 3219.59<src['sourceDuration']<3219.63 and all(x[0]<y[0] and x[1]<y[1] for x,y in zip(a['anchors'],a['anchors'][1:]))
assert audit['completeBilingualEditorialRevision'] and audit['sourceAsrWords']==7415 and audit['sourceAsrSegments']==1414
assert audit['editorialInputSha256']==audit['alignmentInputSha256']
assert re.fullmatch('[a-f0-9]{64}',audit['editorialInputSha256'])
assert set(audit['sourceChunkSha256'])=={f'{i:02}' for i in range(27)}
assert clock['originalAudioTimeline'] and not clock['humanAudioListenClaim'] and clock['reviewedOriginalAcousticWindows']>=140
assert len(pub)==len(edit['cues'])==clock['nativeQualityAssurance']['allCueLayoutChecked'] and 880<=len(pub)<=1000
assert 12<=pub[0]['start']<15 and 3212.8<pub[-1]['end']<3215.0
start=0; reviewed=0; english=[]
for i,(c,x) in enumerate(zip(pub,edit['cues'],strict=True)):
 assert all(x[k]==v for k,v in c.items())
 lo,hi=x['asrWordRange']; assert lo==start<=hi
 assert hi>lo or x.get('restoredFromSourceAudio'),x['reviewId']
 start=hi
 assert 0<=c['start']<c['end']<=src['duration'] and c['start']==x['speechStart']<x['speechEnd']
 assert c['end']==(pub[i+1]['start'] if i<len(pub)-1 else x['speechEnd'])
 manual=x.get('boundaryOrTextReview',{}).get('manual',{})
 if manual:
  reviewed+=1; assert manual['evidence'].strip() and manual['method'].strip()
  assert manual['sourceWindow'][0]<=x['speechStart']<x['speechEnd']<=manual['sourceWindow'][1]
 fr=x.get('foreignAudioAlignment')
 if fr:
  assert fr['method'].startswith('independent English original-audio word clock')
  assert x['ctcMean'] is None and len(fr['evidence'])>=2 and fr['probabilityMean']>.4
  assert 2572.5<c['start']<2591 and x['speechEnd']<2591.5
  english.append(x['reviewId'])
 elif x['ctcMean'] is None or x['ctcMean']<.18:assert manual,x['reviewId']
 if x['speechEnd']-c['end']>.25:assert manual.get('spokenOverlapEvidence'),x['reviewId']
 if c['end']-c['start']<.61:
  assert c['end']-c['start']>=.28 and manual.get('shortDisplayEvidence') and max(len(t.split()) for t in c['text'].values())<=3,x['reviewId']
 assert set(c['text'])=={'cs','sk'}
 assert all(1<=len(t.splitlines())<=2 and all(0<len(line)<=48 and line.strip()==line for line in t.splitlines()) for t in c['text'].values())
assert start==audit['sourceAsrWords'] and reviewed==clock['reviewedBoundaryOrTextEntries']
assert english==[f'21:17-21.{i}' for i in range(6)]
norm=lambda s:' '.join(s.split())
by_start={q['start']:q for q in pub}
links=clock['earlierEpisodeMentions']
expect_targets={36:42,28:1578,25:1732}
assert len(links)>=3 and {x['episode']:x['chapterAt'] for x in links if x['episode'] in expect_targets}==expect_targets
assert clock['referenceAudit']['unverifiedLeads'], 'Record uncertain callbacks rather than implying all possible leads checked as positive.'
for x in links:
 assert x['chapterAt']<=x['at']<x['speechEnd'] and x['evidence'].strip()
 assert all(norm(by_start[x['at']]['text'][lg]).count(x['phrase'][lg])==1 for lg in ('cs','sk'))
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
if args.registered:
 v,=[x for x in rd(r/'episode-videos.json') if x['episode']==40 and x['guid']==guid]
 d=rd(r/'content-v2.json'); ep,=[x for x in d['episodes'] if x['id']==guid]
 assert ep['youtubeId']==v['youtubeId']==track['youtubeId'] and ep['captionFile']==v['captionFile']=='captions/episode-40.json' and ep['enclosure']==native
 observed={(x['episode'],x['at']):x for x in ep.get('references',[])}; assert len(observed)==len(links)
 cs=d['nonquestions']['episodes']['40']['cs']; sk=d['nonquestions']['episodes']['40']['sk']
 chapters=[x['seconds'] for x in cs]
 assert len(chapters)==len(sk)==24 and chapters==sorted(set(chapters))==[x['seconds'] for x in sk]
 assert chapters[0]==42 and 1578 in chapters and 1732 in chapters
 for y in links:
  x=observed[(y['episode'],y['at'])]
  assert all(x[k]==y[k] for k in ('episode','at','chapterAt','phrase'))
  assert max(t for t in chapters if t<=x['at'])==y['chapterAt']
print(json.dumps(dict(episode=40,sourceWords=start,cues=len(pub),reviewedBoundaries=reviewed,references=[(x['episode'],x['at'],x['chapterAt']) for x in links],sha256=sha(base.with_suffix('.json')))))
