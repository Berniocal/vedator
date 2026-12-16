"""Validate the exact original audio, localized cue clock, groups and in-chapter references."""
from pathlib import Path
import argparse,hashlib,json,re
p=argparse.ArgumentParser()
p.add_argument('--audio',type=Path);p.add_argument('--registered',action='store_true')
p.add_argument('--allow-private-staging',action='store_true');p.add_argument('--artifact-root',type=Path,default=Path('.'))
a=p.parse_args(); r=a.artifact_root
def rd(x):return json.loads(Path(x).read_bytes())
def sha(x):
 with Path(x).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def ms(t):
 h,m,s,f=map(int,re.split('[:,]',t));return ((h*60+m)*60+s)*1000+f
base=r/'captions/episode-51'; track=rd(base.with_suffix('.json')); edit=rd(base.with_suffix('.edited.json'))
src=track['source']; pub=track['cues']; audit=edit['review']
audio='https://mcdn.podbean.com/mf/web/8j4p23/ep_51_FAQ_FINAL_LOUDER.mp3'
guid='vedatorskypodcast.podbean.com/328f0d47-6cc4-3501-9ed8-17d85be80ab8'
assert track['version']==edit['version']==1 and track['episode']==edit['episode']==51
assert track['guid']==edit['guid']==guid and track['youtubeId']==edit['youtubeId']=='9PpNuII29y4' and track['languages']==2
assert src==edit['source'] and src['audio']==audio and src['audioBytes']==44433048
assert src['audioSha256']=='a1736bb099de8285b303d2499cceb205efaa2a75e6a39772d8213a0457367957'
if not a.allow_private_staging:
 assert track['quality']=='editorial-corrected-MP3-checked'
 assert audit['reviewComplete'] is True and audit['browserReview'] is not None
if a.audio:assert a.audio.stat().st_size==src['audioBytes'] and sha(a.audio)==src['audioSha256']
idx=rd(r/'audio-seek-index.json')['entries'][audio]
assert idx['size']==44433048 and idx['duration']==src['duration']==2693.424 and len(idx['anchors'])==2673
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
assert len(pub)==len(edit['cues']) and audit['rawGroups']==574 and audit['rawWordSlots']==6113
assert set(audit['sourceChunkSha256'])=={f'{i:03}' for i in range(23)}
assert all(re.fullmatch('[a-f0-9]{64}',s) for s in list(audit['sourceChunkSha256'].values())+[audit['clockSha256']])
groups={}; uncertainty=0
for i,(c,x) in enumerate(zip(pub,edit['cues'],strict=True)):
 assert all(x[k]==v for k,v in c.items())
 assert 0<c['start']<c['end']<=src['duration'] and c['start']==x['speechStart']<x['speechEnd']
 assert c['end']==(pub[i+1]['start'] if i<len(pub)-1 else x['speechEnd'])
 assert x['speechEnd']-c['end']<=.08001 and x['timingProof']
 for k,v in zip(x['sourceGroupIndices'],x['asrGroupRanges'],strict=True):assert v==groups.setdefault(k,v)
 assert set(c['text'])=={'cs','sk'}
 assert all(1<=len(t.splitlines())<=2 and all(0<len(line)<=48 and line.strip()==line for line in t.splitlines()) for t in c['text'].values())
 if '[' in c['text']['sk'] or '[' in c['text']['cs']:
  uncertainty+=1
  assert '[nezrozumiteľné]' in c['text']['sk'] and '[nesrozumitelné]' in c['text']['cs']
assert uncertainty==2 and set(groups)==set(range(574))
end=0
for i in range(574):
 lo,hi=groups[i]; assert lo==end<hi; end=hi
assert end==6113
for lg in ('cs','sk'):
 blocks=base.with_suffix(f'.{lg}.srt').read_text().strip().split('\n\n')
 for n,(b,c) in enumerate(zip(blocks,pub,strict=True),1):
  ind,times,t=b.split('\n',2)
  assert int(ind)==n and list(map(ms,times.split(' --> ')))==[round(c['start']*1000),round(c['end']*1000)] and t==c['text'][lg]
if a.registered:
 v,=[x for x in rd(r/'episode-videos.json') if x['episode']==51 and x['guid']==guid]
 built=rd(r/'content-v2.json'); e,=[x for x in built['episodes'] if x['id']==guid]
 assert e['youtubeId']==v['youtubeId']==track['youtubeId'] and e['captionFile']==v['captionFile']=='captions/episode-51.json' and e['enclosure']==audio
 def sourceclock(s):
  out=0
  for n in s.split(':'):out=60*out+int(n)
  return out
 chapters=sorted({sourceclock(x['sourceTime']) for x in built['questions'] if int(x['episode'])==51})
 assert len(chapters)==21
 refs=e['references']; assert [(x['episode'],x['chapterAt']) for x in refs]==[(41,240),(30,412),(34,646),(10,646),(34,646),(18,646)]
 for ref in refs:
  assert max(x for x in chapters if x<=ref['at'])==ref['chapterAt']
  c,=[x for x in pub if x['start']==ref['at']]
  assert all(' '.join(c['text'][k].split()).count(' '.join(ref['phrase'][k].split()))==1 for k in ('cs','sk'))
print(f'Episode 51: {len(pub)} bilingual cues; exact SRTs, original audio identity and group-level coverage validated')
