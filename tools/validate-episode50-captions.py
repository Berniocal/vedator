"""Verify original MP3 provenance, logical group coverage, exact track and SRT, and linking."""
from pathlib import Path
import argparse,json,hashlib,re
p=argparse.ArgumentParser()
p.add_argument('--audio',type=Path)
p.add_argument('--registered',action='store_true')
p.add_argument('--allow-private-staging',action='store_true')
p.add_argument('--artifact-root',type=Path,default=Path('.'))
a=p.parse_args()
r=a.artifact_root
def rd(p):return json.loads(Path(p).read_bytes())
def sha(p):
 with Path(p).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def ms(t):
 h,m,s,f=map(int,re.split('[:,]',t));return ((h*60+m)*60+s)*1000+f
base=r/'captions/episode-50'
track=rd(base.with_suffix('.json')); edit=rd(base.with_suffix('.edited.json'))
src=track['source']; pub=track['cues']; audit=edit['review']
audio='https://mcdn.podbean.com/mf/web/87gtgy/VP_50_Final.mp3'
guid='vedatorskypodcast.podbean.com/0ac2f71e-0e60-38dc-965e-10c9bc3591f8'
assert track['version']==1 and track['episode']==edit['episode']==50 and track['guid']==edit['guid']==guid
assert track['languages']==2 and track['youtubeId']=='Tg54vZ7qf4M'
assert src==edit['source'] and src['audio']==audio and src['audioBytes']==64052094
assert src['audioSha256']=='4147b5dbee07d45ac45d700ec94e77f0981cae043ead9a1e9693477a856675aa'
if not a.allow_private_staging:
 assert track['quality']=='editorial-corrected-MP3-checked'
 assert audit['reviewComplete'] and audit['nativeEditorialClockAudit']
if a.audio:assert a.audio.stat().st_size==src['audioBytes'] and sha(a.audio)==src['audioSha256']
idx=rd(r/'audio-seek-index.json')['entries'][audio]
assert idx['size']==64052094 and idx['duration']==src['duration']==3785.848163 and len(idx['anchors'])==3624
assert idx['anchors'][0]==[0,0] and all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
assert len(pub)==len(edit['cues']) and audit['rawGroupCoverage']==761 and audit['rawWordSlots']==8921
assert set(audit['sourceChunkSha256'])=={f'{i:03}' for i in range(32)}
assert all(re.fullmatch('[a-f0-9]{64}',s) for s in list(audit['sourceChunkSha256'].values())+[audit['exactAlignedDisplaySha256']])
groups={}
uncertain=0
for i,(c,x) in enumerate(zip(pub,edit['cues'],strict=True)):
 assert all(x[k]==v for k,v in c.items())
 assert 0<c['start']<c['end']<=src['duration'] and c['start']==x['speechStart']<x['speechEnd']
 assert c['end']==(pub[i+1]['start'] if i<len(pub)-1 else x['speechEnd'])
 assert x['speechEnd']-c['end']<=.25
 for k,v in zip(x['sourceGroupIndices'],x['asrGroupRanges'],strict=True):
  assert v==groups.setdefault(k,v)
 assert set(c['text'])=={'cs','sk'}
 assert all(1<=len(t.splitlines())<=2 and all(0<len(line)<=48 and line.strip()==line for line in t.splitlines()) for t in c['text'].values())
 if '[' in c['text']['sk'] or '[' in c['text']['cs']:
  uncertain+=1
  assert '[nezrozumiteľné]' in c['text']['sk'] and '[nesrozumitelné]' in c['text']['cs']
assert uncertain==2
o,=audit['omittedRawItems']
assert o['number']==761 and o['reason'] and 761 not in groups
groups[761]=o['asrWordRange']
end=0
assert set(groups)==set(range(762))
for i in range(762):
 lo,hi=groups[i];assert lo==end<hi;end=hi
assert end==8921
for lg in ('cs','sk'):
 blocks=base.with_suffix(f'.{lg}.srt').read_text().strip().split('\n\n')
 for n,(b,c) in enumerate(zip(blocks,pub,strict=True),1):
  ind,times,t=b.split('\n',2)
  assert int(ind)==n and list(map(ms,times.split(' --> ')))==[round(c['start']*1000),round(c['end']*1000)] and t==c['text'][lg]
if a.registered:
 v,=[x for x in rd(r/'episode-videos.json') if x['episode']==50 and x['guid']==guid]
 ep,=[x for x in rd(r/'content-v2.json')['episodes'] if x['id']==guid]
 assert ep['youtubeId']==v['youtubeId']==track['youtubeId'] and ep['captionFile']==v['captionFile']=='captions/episode-50.json' and ep['enclosure']==audio
 ref,=ep['references']
 assert (ref['episode'],ref['chapterAt'],ref['at'])==(1,2283,2328.463)
 c,=[x for x in pub if x['start']==ref['at']]
 assert all(' '.join(ref['phrase'][k].split()) in ' '.join(c['text'][k].split()) for k in ('cs','sk'))
print(f'Episode 50: {len(pub)} bilingual cues; exact SRTs, original audio identity and group-level coverage validated')
