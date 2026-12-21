"""Integrity checks for the original-RSS bilingual episode 1513 release."""
import argparse,hashlib,json,re
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('--audio',type=Path);p.add_argument('--registered',action='store_true');args=p.parse_args()
def ld(f):return json.loads(Path(f).read_bytes())
def sha(f):
 with open(f,'rb') as r:return hashlib.file_digest(r,'sha256').hexdigest()
def ms(t):
 h,m,s,f=map(int,re.split('[:,]',t));return ((h*60+m)*60+s)*1000+f
base=Path('captions/episode-1513.json');a=ld(base);b=ld(base.with_suffix('.edited.json'))
guid='vedatorskypodcast.podbean.com/18069dae-6933-35c4-9b1c-5a3a77bd94d5'
url='https://mcdn.podbean.com/mf/web/pkyc5v/ep_birell_FINAL2.mp3'
h='dcf1ea5b3aa5f4158c12cb31e65fd9975aa1a568d08bdf24a9cf2443ada3f7fd'
assert a['source']==b['source'] and a['quality']==b['quality']=='editorial-corrected-MP3-checked'
assert a['guid']==b['guid']==guid and a['episode']==b['episode']==1513 and a['youtubeId']==b['youtubeId']=='kfLTHCvS__I' and a['languages']==b['languages']==2
assert a['source']['audio']==url and a['source']['audioSha256']==h and a['source']['audioBytes']==38405366
assert a['source']['youtubeAudioCompared'] is False
if args.audio:assert args.audio.stat().st_size==38405366 and sha(args.audio)==h
idx=ld('audio-seek-index.json')['entries'][url]
assert len(idx['anchors'])==2132 and idx['size']==38405366 and idx['duration']==2227.356735
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
rows=a['cues']; covered=set(); long=[]
assert len(rows)==len(b['cues'])==673
assert len({x['id'] for x in b['cues']})==638
for i,(c,x) in enumerate(zip(rows,b['cues'],strict=True)):
 assert all(x[k]==v for k,v in c.items())
 assert 0<c['start']==round(x['speechStart'],3)<x['speechEnd']<=idx['duration']
 assert c['end']==(rows[i+1]['start'] if i<len(rows)-1 else round(x['speechEnd'],3))
 assert c['start']<c['end'] and x['speechEnd']<=c['end']
 assert set(c['text'])=={'cs','sk'} and c['kind']=='speech'
 for lang,t in c['text'].items():
  assert 1<=len(t.splitlines())<=2 and all(l.strip()==l and l for l in t.splitlines())
  if max(map(len,t.splitlines()))>48:
   assert len(t.splitlines())==1
   long.append((x['id'],lang))
 for low,high in x['rawWordRanges']:
  assert isinstance(low,int) and isinstance(high,int) and 0<=low<high<=4808
  covered.update(range(low,high))
assert covered==set(range(4808))
# These naturally wrap on the player; forcing a hard break caused large-text orphans.
assert set(long)=={('45.0','sk'),('350.0','sk')},long
for lang in ('cs','sk'):
 blocks=base.with_suffix(f'.{lang}.srt').read_text().strip().split('\n\n')
 for i,(block,x) in enumerate(zip(blocks,rows,strict=True),1):
  n,t,s=block.split('\n',2)
  assert i==int(n) and list(map(ms,t.split(' --> ')))==[round(x['start']*1000),round(x['end']*1000)] and s==x['text'][lang]
if args.registered:
 built=ld('content-v2.json');v,=[x for x in built['episodes'] if x['id']==guid]
 assert v['captionFile']==str(base) and v['youtubeId']=='kfLTHCvS__I' and v['enclosure']==url
 assert [(x['episode'],x['at'],x['chapterAt']) for x in v['references']]==[(33,52.512,48),(33,99.712,48),(33,2204.750,2195)]
 chapters=built['nonquestions']['episodes']['1513']
 for x in v['references']:
  cue,=[y for y in rows if y['start']==x['at']]
  assert all(' '.join(cue['text'][k].split()).count(x['phrase'][k])==1 for k in ('cs','sk'))
  for l in ('cs','sk'):assert max(c['seconds'] for c in chapters[l] if c['seconds']<=x['at'])==x['chapterAt']
print(f'{len(rows)} exact bilingual native-media captions, {len(covered)} source words and 3 references validated.')
