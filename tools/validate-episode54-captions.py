"""Structural and release validation for bilingual original-MP3 episode 54."""
import argparse,hashlib,json,re
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('--audio',type=Path);p.add_argument('--registered',action='store_true');args=p.parse_args()
def ld(f):return json.loads(Path(f).read_bytes())
def sha(f):
 with open(f,'rb') as r:return hashlib.file_digest(r,'sha256').hexdigest()
def ms(t):
 h,m,s,f=map(int,re.split('[:,]',t));return ((h*60+m)*60+s)*1000+f
base=Path('captions/episode-54.json');a=ld(base);b=ld(base.with_suffix('.edited.json'))
guid='vedatorskypodcast.podbean.com/0bc2192d-87e1-3859-a92f-d6bec94a0cf2'
url='https://mcdn.podbean.com/mf/web/nj7qa2/ep_54_FINAL.mp3'
h='99a85017adb0350cd7ef26ac339a3b44af8c77a61542f81b98b3566b23de7b4f'
assert a['source']==b['source'] and a['quality']==b['quality']=='editorial-corrected-MP3-checked'
assert a['guid']==b['guid']==guid and a['episode']==b['episode']==54 and a['youtubeId']==b['youtubeId']=='e43C2gBJeTs' and a['languages']==2
assert a['source']['audio']==url and a['source']['audioSha256']==h and a['source']['audioBytes']==37248636
if args.audio:assert args.audio.stat().st_size==37248636 and sha(args.audio)==h
idx=ld('audio-seek-index.json')['entries'][url]
assert len(idx['anchors'])==2052 and idx['size']==37248636 and idx['duration']==2143.190204
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
r=b['review'];assert (r['reviewComplete'] or not args.registered) and r['rawWordSlots']==5018 and r['sourceRows']==287 and len(r['sourceChunkSha256'])==18
rows=a['cues']; spans={}
assert len(rows)==len(b['cues']) and len(rows)>=591
for i,(c,x) in enumerate(zip(rows,b['cues'],strict=True)):
 assert all(x[k]==v for k,v in c.items())
 assert 0<c['start']==round(x['speechStart'],3)<x['speechEnd']<=idx['duration']
 assert c['end']==(rows[i+1]['start'] if i<len(rows)-1 else round(x['speechEnd'],3))
 assert c['start']<c['end'] and x['speechEnd']-c['end']<=.04501
 assert set(c['text'])=={'cs','sk'}
 assert all(1<=len(t.splitlines())<=2 and all(0<len(l)<=48 and l.strip()==l for l in t.splitlines()) for t in c['text'].values())
 assert all(z not in ' '.join(c['text'].values()) for z in ('[overiť','[ověřit','[pokračuje'))
 for i,rng in zip(x['originalRows'],x['rawWordRanges'],strict=True):
  assert rng==spans.setdefault(i,rng)
assert set(spans)==set(range(287))
assert sorted(i for lo,hi in spans.values() for i in range(lo,hi))==list(range(5018))
for lang in ('cs','sk'):
 blocks=base.with_suffix(f'.{lang}.srt').read_text().strip().split('\n\n')
 for i,(block,x) in enumerate(zip(blocks,rows,strict=True),1):
  n,t,s=block.split('\n',2)
  assert i==int(n) and list(map(ms,t.split(' --> ')))==[round(x['start']*1000),round(x['end']*1000)] and s==x['text'][lang]
if args.registered:
 built=ld('content-v2.json');v,=[x for x in built['episodes'] if x['id']==guid]
 assert v['captionFile']==str(base) and v['youtubeId']=='e43C2gBJeTs' and v['enclosure']==url
 assert {(x['episode'],x['chapterAt']) for x in v['references']}=={(45,245),(49,245),(49,409),(49,1115),(42,1310),(36,1500)} and len(v['references'])==6
 chapters=json.JSONDecoder().raw_decode(Path('episode-54-summary.js').read_text().split('const DATA=',1)[1])[0]
 for x in v['references']:
  cue,=[y for y in rows if y['start']==x['at']]
  assert all(' '.join(cue['text'][k].split()).count(x['phrase'][k])==1 for k in ('cs','sk'))
  for l in ('cs','sk'):assert max(c['seconds'] for c in chapters[l] if c['seconds']<=x['at'])==x['chapterAt']
print(f'{len(rows)} exact bilingual native media captions validated.')
