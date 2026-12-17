"""Structural and release validation for bilingual original-MP3 episode 53."""
import argparse,hashlib,json,re
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('--audio',type=Path);p.add_argument('--registered',action='store_true');args=p.parse_args()
def ld(f):return json.loads(Path(f).read_bytes())
def sha(f):
 with open(f,'rb') as r:return hashlib.file_digest(r,'sha256').hexdigest()
def ms(t):
 h,m,s,f=map(int,re.split('[:,]',t));return ((h*60+m)*60+s)*1000+f
base=Path('captions/episode-53.json');a=ld(base);b=ld(base.with_suffix('.edited.json'))
guid='vedatorskypodcast.podbean.com/53df78cc-4972-3005-89e2-50c55e8fb7ec'
url='https://mcdn.podbean.com/mf/web/ansx3h/ep_53_FINAL.mp3'
h='e88f1ef4215b7bf6b6f2796d3fa2828f1fc9f98675d5c77317e637569b9fad99'
assert a['source']==b['source'] and a['quality']==b['quality']=='editorial-corrected-MP3-checked'
assert a['guid']==b['guid']==guid and a['episode']==b['episode']==53 and a['youtubeId']==b['youtubeId']=='K9c-fsbbtLo' and a['languages']==2
assert a['source']['audio']==url and a['source']['audioSha256']==h and a['source']['audioBytes']==39603554
if args.audio:assert args.audio.stat().st_size==39603554 and sha(args.audio)==h
idx=ld('audio-seek-index.json')['entries'][url]
assert len(idx['anchors'])==2146 and idx['size']==39603554 and idx['duration']==2242.168163
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
r=b['review'];assert r['reviewComplete'] and r['rawWordSlots']==5094 and r['sourceRows']==435 and len(r['sourceChunkSha256'])==19 and not r['diagnosticOnlyAdjustedIndices']
rows=a['cues']; spans={}
assert len(rows)==len(b['cues']) and len(rows)>700
for i,(c,x) in enumerate(zip(rows,b['cues'],strict=True)):
 assert all(x[k]==v for k,v in c.items())
 assert 0<c['start']==round(x['speechStart'],3)<x['speechEnd']<=idx['duration']
 assert c['end']==(rows[i+1]['start'] if i<len(rows)-1 else round(x['speechEnd'],3))
 assert c['start']<c['end'] and x['speechEnd']-c['end']<=.10001
 assert set(c['text'])=={'cs','sk'}
 assert all(1<=len(t.splitlines())<=2 and all(0<len(l)<=48 and l.strip()==l for l in t.splitlines()) for t in c['text'].values())
 assert all(z not in ' '.join(c['text'].values()) for z in ('[overiť','[ověřit','[pokračuje'))
 for i,rng in zip(x['originalRows'],x['rawWordRanges'],strict=True):
  assert rng==spans.setdefault(i,rng)
assert set(spans)==set(range(435))
assert sorted(i for lo,hi in spans.values() for i in range(lo,hi))==list(range(5094))
for lang in ('cs','sk'):
 blocks=base.with_suffix(f'.{lang}.srt').read_text().strip().split('\n\n')
 for i,(block,x) in enumerate(zip(blocks,rows,strict=True),1):
  n,t,s=block.split('\n',2)
  assert i==int(n) and list(map(ms,t.split(' --> ')))==[round(x['start']*1000),round(x['end']*1000)] and s==x['text'][lang]
proof=ld('captions/source/episode-53-layout-overrides.json')
assert proof['captionSha256']==sha(base)
for x in proof['inherentNaturalWraps']:
 orig=rows[x['cue']-1]['text'][x['language']]
 assert orig==x['literalText'] and x['flatText']==re.sub(r'\s+',' ',orig) and 2<=len(orig.split())<=8
 assert x['observedWrapPatterns']>0 and x['reason'] and x['layouts'] and all(t['scale']==1.3 for t in x['layouts'])
if args.registered:
 built=ld('content-v2.json');v,=[x for x in built['episodes'] if x['id']==guid]
 assert v['captionFile']==str(base) and v['youtubeId']=='K9c-fsbbtLo' and v['enclosure']==url
 assert {(x['episode'],x['chapterAt']) for x in v['references']}=={(51,85),(47,1030),(34,1855),(10,1855)} and len(v['references'])==4
 chapters=json.JSONDecoder().raw_decode(Path('episode-53-summary.js').read_text().split('const DATA=',1)[1])[0]
 for x in v['references']:
  cue,=[y for y in rows if y['start']==x['at']]
  assert all(' '.join(cue['text'][k].split()).count(x['phrase'][k])==1 for k in ('cs','sk'))
  for l in ('cs','sk'):assert max(c['seconds'] for c in chapters[l] if c['seconds']<=x['at'])==x['chapterAt']
print(f'{len(rows)} exact bilingual native media captions validated.')
