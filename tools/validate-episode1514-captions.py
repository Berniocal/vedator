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
base=r/'captions/episode-1514'
track=rd(base.with_suffix('.json')); edit=rd(base.with_suffix('.edited.json'))
src=track['source']; pub=track['cues']; audit=edit['review']
audio='https://mcdn.podbean.com/mf/web/ri8avh/VP_IKEA_FINAL.mp3'
guid='vedatorskypodcast.podbean.com/1f91b174-a2c1-33c9-9da6-aba875312359'
assert track['version']==1 and track['episode']==edit['episode']==1514 and track['guid']==edit['guid']==guid
assert track['languages']==2 and track['youtubeId']=='u81QZdWA8kQ'
assert src==edit['source'] and src['audio']==audio and src['audioBytes']==31255127
assert src['audioSha256']=='08ac0a4ad6326b327e0effcf6312caf51550f2ae5c24a3c2176b58b1ddfe5d64'
if not a.allow_private_staging:
 assert track['quality']=='editorial-corrected-MP3-checked'
 assert audit['reviewComplete'] and audit['nativeEditorialClockAudit']
if a.audio:assert a.audio.stat().st_size==src['audioBytes'] and sha(a.audio)==src['audioSha256']
idx=rd(r/'audio-seek-index.json')['entries'][audio]
assert idx['size']==31255127 and idx['duration']==src['duration']==1971.879184 and len(idx['anchors'])==1888
assert idx['anchors'][0]==[125,0] and all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
assert len(pub)==len(edit['cues']) and audit['rawGroupCoverage']==387 and audit['rawWordSlots']==5032
assert set(audit['sourceChunkSha256'])=={f'{i:03}' for i in range(17)}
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
assert uncertain==5
assert audit['nativeEditorialClockAudit']['previewSha256']==audit['exactAlignedDisplaySha256']
assert len(audit['nativeEditorialClockAudit']['dispositions']['items'])==15
assert {x['reviewId'] for x in edit['cues'] if '[nezrozumiteľné]' in x['text']['sk']}=={'g009-s1','g042-s1','g050-s0','g095-s1','g118-s1'}
assert set(groups)==set(range(387))
end=0
for i in range(387):
 lo,hi=groups[i];assert lo==end<hi;end=hi
assert end==5032
for lg in ('cs','sk'):
 blocks=base.with_suffix(f'.{lg}.srt').read_text().strip().split('\n\n')
 for n,(b,c) in enumerate(zip(blocks,pub,strict=True),1):
  ind,times,t=b.split('\n',2)
  assert int(ind)==n and list(map(ms,times.split(' --> ')))==[round(c['start']*1000),round(c['end']*1000)] and t==c['text'][lg]
if a.registered:
 v,=[x for x in rd(r/'episode-videos.json') if x['episode']==1514 and x['guid']==guid]
 ep,=[x for x in rd(r/'content-v2.json')['episodes'] if x['id']==guid]
 assert ep['youtubeId']==v['youtubeId']==track['youtubeId'] and ep['captionFile']==v['captionFile']=='captions/episode-1514.json' and ep['enclosure']==audio
 refs=ep['references']
 assert [(x['episode'],x['chapterAt'],x['at']) for x in refs]==[(50,123,131.602),(50,516,526.222),(50,593,638.202),(50,743,818.515),(50,1815,1881.948),(33,1889,1909.763),(30,1889,1911.822)]
 full=rd(r/'content-v2.json')['nonquestions']['episodes']['1514']
 assert len(full['cs'])==len(full['sk'])==15
 assert [x['seconds'] for x in full['cs']]==[x['seconds'] for x in full['sk']]
 for ref in refs:
  assert max(x['seconds'] for x in full['cs'] if x['seconds']<=ref['at'])==ref['chapterAt']
  c,=[x for x in pub if x['start']==ref['at']]
  assert all(' '.join(ref['phrase'][k].split()) in ' '.join(c['text'][k].split()) for k in ('cs','sk'))
print(f'Special 1514: {len(pub)} bilingual cues; exact SRTs, original audio identity and group-level coverage validated')
