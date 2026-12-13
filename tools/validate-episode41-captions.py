"""Verify the exact native MP3 caption track and its editorial retention."""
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
base=r/'captions/episode-41'
track=rd(base.with_suffix('.json')); edit=rd(base.with_suffix('.edited.json'))
src=track['source']; pub=track['cues']; audit=edit['review']; clock=audit['editorialAndClock']
native='https://mcdn.podbean.com/mf/web/ersfq8/ep41_FINAL.mp3'
guid='vedatorskypodcast.podbean.com/a6b23003-8a6b-3058-b7b7-650b55be67fc'
assert track['version']==1 and track['episode']==edit['episode']==41 and track['guid']==edit['guid']==guid
assert track['quality']=='editorial-corrected-MP3-checked'
assert track['languages']==2 and track['youtubeId']=='lX1b44AJ0N4'
assert src==edit['source'] and src['audio']==native and src['audioBytes']==44095728
assert src['audioSha256']=='6cc4f7864abddaecccd9edc19dc0feb9eeee9b95826b01bd491ec79a1dd73b10'
if a.audio:assert a.audio.stat().st_size==src['audioBytes'] and sha(a.audio)==src['audioSha256']
idx=rd(r/'audio-seek-index.json')['entries'][native]
assert idx['size']==src['audioBytes'] and idx['duration']==src['duration']==2587.104 and len(idx['anchors'])==2567
assert 2587.04<src['sourceDuration']<2587.06 and idx['anchors'][0]==[0,0]
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
assert audit['completeBilingualEditorialRevision'] and audit['sourceAsrWords']==5763
assert len(audit['sourceChunkSha256'])==22 and set(audit['sourceChunkSha256'])=={f'{i:03}' for i in range(22)}
assert audit['editorialInputSha256']==audit['alignmentInputSha256'] and re.fullmatch('[a-f0-9]{64}',audit['editorialInputSha256'])
assert clock['originalAudioTimeline'] and not clock['humanAudioListenClaim'] and clock['reviewedOriginalAcousticWindows']>=140
assert len(pub)==len(edit['cues'])==clock['nativeQualityAssurance']['allCueLayoutChecked'] and 600<=len(pub)<=1000
assert clock['nativeQualityAssurance']['allCueLayoutWidths']==[360,390]
assert 11.5<pub[0]['start']<15 and 2579<pub[-1]['end']<2584
consumed=0; reviewed=0
for i,(c,x) in enumerate(zip(pub,edit['cues'],strict=True)):
 assert all(x[k]==v for k,v in c.items())
 lo,hi=x['asrWordRange']; assert lo==consumed<=hi
 assert hi>lo or x.get('restoredFromSourceAudio'),x['reviewId']
 consumed=hi
 assert 0<=c['start']<c['end']<=src['duration'] and c['start']==x['speechStart']<x['speechEnd']
 manual=x.get('boundaryOrTextReview',{}).get('manual',{})
 assert c['end']==(pub[i+1]['start'] if i<len(pub)-1 else manual.get('displayEnd',x['speechEnd']))
 if i==len(pub)-1:assert 0<=c['end']-x['speechEnd']<=.9
 if manual:
  reviewed+=1; assert manual['evidence'].strip() and manual['method'].strip()
  assert manual['sourceWindow'][0]<=x['speechStart']<x['speechEnd']<=manual['sourceWindow'][1]
 if x['ctcMean'] is None or x['ctcMean']<.18:assert manual,x['reviewId']
 if x['speechEnd']-c['end']>.25:assert manual.get('spokenOverlapEvidence'),x['reviewId']
 if c['end']-c['start']<.61:
  assert c['end']-c['start']>=.28 and manual.get('shortDisplayEvidence') and max(len(t.split()) for t in c['text'].values())<=3,x['reviewId']
 assert set(c['text'])=={'cs','sk'}
 assert all(1<=len(t.splitlines())<=2 and all(0<len(line)<=48 and line.strip()==line for line in t.splitlines()) for t in c['text'].values())
 assert not any(re.search(r'overiť|ověřit|k ověření',t,re.I) for t in c['text'].values()),x['reviewId']
assert consumed==audit['sourceAsrWords'] and reviewed==clock['reviewedBoundaryOrTextEntries']
assert clock['referenceAudit']['unverifiedLeads']
assert all(not x.get('confirmed') for x in clock['referenceAudit']['unverifiedLeads'])
links=clock['earlierEpisodeMentions']
assert not links,'Expected no unambiguously supported reference from the native editorial audit; amend this gate only with explicit source and chapter evidence'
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
 v,=[x for x in rd(r/'episode-videos.json') if x['episode']==41 and x['guid']==guid]
 d=rd(r/'content-v2.json'); ep,=[x for x in d['episodes'] if x['id']==guid]
 assert ep['youtubeId']==v['youtubeId']==track['youtubeId'] and ep['captionFile']==v['captionFile']=='captions/episode-41.json' and ep['enclosure']==native
 assert not ep.get('references',[])
 cs=d['nonquestions']['episodes']['41']['cs']; sk=d['nonquestions']['episodes']['41']['sk']
 assert [z['seconds'] for z in cs]==[z['seconds'] for z in sk]==sorted(set(z['seconds'] for z in cs))
print(json.dumps(dict(episode=41,sourceWords=consumed,cues=len(pub),reviewedBoundaries=reviewed,references=links,sha256=sha(base.with_suffix('.json')))))
