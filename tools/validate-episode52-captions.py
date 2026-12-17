"""Validate the exact Czech/Slovak Vedátor 52 release: native clocks and evidence."""
import argparse,hashlib,json,re
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('--audio',type=Path);p.add_argument('--registered',action='store_true')
args=p.parse_args()
def ld(p):return json.loads(Path(p).read_bytes())
def sha(p):
 with open(p,'rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def ms(t):
 h,m,s,f=map(int,re.split('[:,]',t));return ((h*60+m)*60+s)*1000+f
path=Path('captions/episode-52.json'); a=ld(path);b=ld('captions/episode-52.edited.json')
assert a['source']==b['source'] and a['quality']==b['quality']=='editorial-corrected-MP3-checked'
assert a['guid']==b['guid']=='vedatorskypodcast.podbean.com/af9c9413-f231-3256-8571-242078e7ef23'
assert a['episode']==b['episode']==52 and a['youtubeId']==b['youtubeId']=='wiy4y22NSqo' and a['languages']==2
assert b['review']['reviewComplete'] and b['review']['rawWordSlots']==4281 and len(a['cues'])==656
u=a['source']['audio'];h=a['source']['audioSha256']
assert u=='https://mcdn.podbean.com/mf/web/6yr3qh/ep_52_final.mp3' and h=='dc8e681a7e1087ddf1e6f1471b057ca2c949aee4f03e469797f05de79d512a2f'
if args.audio:assert args.audio.stat().st_size==32430091 and sha(args.audio)==h
idx=ld('audio-seek-index.json')['entries'][u]
assert len(idx['anchors'])==1823 and idx['size']==32430091 and idx['duration']==1904.666122
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
rows=a['cues']; spans={}
for i,(c,x) in enumerate(zip(rows,b['cues'],strict=True)):
 assert all(x[k]==v for k,v in c.items())
 assert 0<c['start']==x['speechStart']<x['speechEnd']<=idx['duration']
 assert c['end']==(rows[i+1]['start'] if i<len(rows)-1 else x['speechEnd'])
 assert c['start']<c['end'] and x['speechEnd']-c['end']<=.08001 and x['timingProof']
 assert set(c['text'])=={'cs','sk'}
 assert all(1<=len(t.splitlines())<=2 and all(0<len(l)<=48 and l.strip()==l for l in t.splitlines()) for t in c['text'].values())
 for source in x['sourceSlices']:
  key,r=source['parent'],source['rawWordRange'];assert r==spans.setdefault(key,r)
assert len(spans)==429
cur=0
for lo,hi in sorted(r for r in spans.values() if r is not None and r[0]<r[1]):
 assert lo==cur<hi;cur=hi
assert cur==4281
for lang in ('cs','sk'):
 blocks=path.with_suffix(f'.{lang}.srt').read_text().strip().split('\n\n')
 for i,(block,x) in enumerate(zip(blocks,rows,strict=True),1):
  n,t,s=block.split('\n',2)
  assert i==int(n) and list(map(ms,t.split(' --> ')))==[round(x['start']*1000),round(x['end']*1000)] and s==x['text'][lang]
proof=ld('captions/source/episode-52-layout-overrides.json')
assert proof['captionSha256']==sha(path)
for x in proof['inherentNaturalWraps']:
 orig=rows[x['cue']-1]['text'][x['language']]
 assert orig==x['flatText']==re.sub(r'\s+',' ',orig) and 2<=len(orig.split())<=3
 assert x['measuredMinimumFailureCount']>0 and x['reason'] and x['layouts'] and all(t['scale']==1.3 for t in x['layouts'])
if args.registered:
 built=ld('content-v2.json');v,=[x for x in built['episodes'] if x['id']==a['guid']]
 assert v['captionFile']==str(path) and v['youtubeId']==a['youtubeId'] and v['enclosure']==u
 link,=v['references']
 assert (link['episode'],link['chapterAt'],link['at'])==(28,989,1005.365)
 q,=[x for x in rows if x['start']==link['at']]
 assert all(' '.join(q['text'][k].split()).count(link['phrase'][k])==1 for k in ('cs','sk'))
 for lang,chapters in json.JSONDecoder().raw_decode(Path('episode-52-summary.js').read_text().split('const DATA=',1)[1])[0].items():
  assert max(c['seconds'] for c in chapters if c['seconds']<=link['at'])==link['chapterAt']
print(f'{len(rows)} exact bilingual native media captions validated.')
