"""Verify the bilingual mixed-language episode against its stored source ledger and MP3."""
import argparse,hashlib,json,re
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('--audio',type=Path);p.add_argument('--registered',action='store_true');args=p.parse_args()
def ld(f):return json.loads(Path(f).read_bytes())
def sha(f):
 with open(f,'rb') as r:return hashlib.file_digest(r,'sha256').hexdigest()
def ms(t):
 h,m,s,f=map(int,re.split('[:,]',t));return ((h*60+m)*60+s)*1000+f
base=Path('captions/episode-267.json');a=ld(base);b=ld(base.with_suffix('.edited.json'))
guid='vedatorskypodcast.podbean.com/9375cf4c-43bb-3d78-83d1-cf09b69a3343'
url='https://mcdn.podbean.com/mf/web/g7yxicf4uditd8cn/Vedatorsky_podcast_2679m6ov.mp3'
h='2e63ce9e769488525be346e3bb26e50609e2a4b714c0a51ee1a2259eaddde828'
assert a['source']==b['source'] and a['quality']==b['quality']=='editorial-corrected-MP3-checked'
assert a['guid']==b['guid']==guid and a['episode']==b['episode']==267 and a['youtubeId']==b['youtubeId']=='aZEScUHptdE' and a['languages']==2
assert a['source']['audio']==url and a['source']['audioSha256']==h and a['source']['audioBytes']==87493172
if args.audio:assert args.audio.stat().st_size==87493172 and sha(args.audio)==h
idx=ld('audio-seek-index.json')['entries'][url]
assert len(idx['anchors'])==2616 and idx['size']==87493172 and idx['duration']==2733.191837
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
r=b['review'];assert r['reviewComplete'] and r['rawWordSlots']==6986 and r['englishSlotsMapped']==6448 and r['nativeGroups']==177
ledger=ld(r['sourceWordFile']);assert ledger['sourceAudioSha256']==h and sha(r['sourceWordFile'])==r['sourceWordSha256']
words=ledger['selectedWords'];assert len(words)==6986
ids={x[0]:i for i,x in enumerate(words)};covered=set()
rows=a['cues'];assert len(rows)==len(b['cues'])==800
gaps=[];unknown=0
for i,(c,x) in enumerate(zip(rows,b['cues'],strict=True)):
 assert all(x[k]==v for k,v in c.items())
 assert abs(c['start']-x['speechStart'])<=.00051 and 0<c['start']<c['end']<=idx['duration']
 if x['speechEnd'] is None:
  assert x['endBasis'];unknown+=1
 else:
  assert x['speechStart']<x['speechEnd']<=c['end']+.04501
 if i+1<len(rows) and c['end']!=rows[i+1]['start']:
  assert c['end']<rows[i+1]['start'];gaps.append((c['end'],rows[i+1]['start']))
 assert set(c['text'])=={'cs','sk'}
 assert all(1<=len(t.splitlines())<=2 and all(0<len(l)<=48 and l.strip()==l for l in t.splitlines()) for t in c['text'].values())
 if x['sourceFirst'] in ids and x['sourceLast'] in ids:
  lo,hi=ids[x['sourceFirst']],ids[x['sourceLast']]
  if lo<=hi:covered.update(i for i in range(lo,hi+1) if words[i][1]=='en')
assert unknown==13 and unknown==r['sourceEndUncertaintyCount'] and gaps==[(2688.873,2695.992)]
assert r['responsiveLayoutRevision']['oldCueCount']==785 and r['responsiveLayoutRevision']['newCueCount']==800 and r['responsiveLayoutRevision']['sourceBoundSplits']==15
for x in b['cues']:
 if x.get('layoutSplit') and x['sourceFirst']==x['layoutSplit']['sourceId']:
  assert abs(x['speechStart']-x['layoutSplit']['nativeStart'])<=.00051 and x['start']==x['layoutSplit']['newCueStart']
  word=words[ids[x['sourceFirst']]]
  assert word[5][0]==x['layoutSplit']['nativeStart'] and word[2].strip()==x['layoutSplit']['sourceWord']
assert sum(words[i][1]=='en' for i in covered)==6448
for lang in ('cs','sk'):
 blocks=base.with_suffix(f'.{lang}.srt').read_text().strip().split('\n\n')
 for i,(block,x) in enumerate(zip(blocks,rows,strict=True),1):
  n,t,s=block.split('\n',2)
  assert i==int(n) and list(map(ms,t.split(' --> ')))==[round(x['start']*1000),round(x['end']*1000)] and s==x['text'][lang]
if args.registered:
 built=ld('content-v2.json');v,=[x for x in built['episodes'] if x['id']==guid]
 assert v['captionFile']==str(base) and v['youtubeId']==a['youtubeId'] and v['enclosure']==url
 assert {(x['episode'],x['chapterAt']) for x in v['references']}=={(10,12),(163,1318),(225,1318)} and len(v['references'])==3
 chapters=json.JSONDecoder().raw_decode(Path('episode-267-summary.js').read_text().split('const DATA=',1)[1])[0]
 assert len(chapters['cs'])==len(chapters['sk'])==21
 for x in v['references']:
  cue,=[y for y in rows if y['start']==x['at']]
  assert all(' '.join(cue['text'][k].split()).count(x['phrase'][k])==1 for k in ('cs','sk'))
  for l in ('cs','sk'):
   def t(c):
    parts=list(map(int,c['time'].split(':')));return sum(n*60**i for i,n in enumerate(reversed(parts)))
   assert max(t(c) for c in chapters[l] if t(c)<=x['at'])==x['chapterAt']
print(f'{len(rows)} exact bilingual native media captions validated.')
