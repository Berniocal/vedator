"""Structural checks for both captions of Vedátor 18 (run from repository root)."""
import argparse,hashlib,json,re
from pathlib import Path
arg=argparse.ArgumentParser()
arg.add_argument('--audio',type=Path)
arg.add_argument('--registered',action='store_true')
args=arg.parse_args()
p=Path('captions')
def read(path):return json.loads(Path(path).read_text())
d=read(p/'episode-18.json');edit=read(p/'episode-18.edited.json')
assert d['episode']==edit['episode']==18 and d['version']==1
assert d['guid']==edit['guid']=='vedatorskypodcast.podbean.com/e89c5928-6875-528f-a899-d8e17c154d20'
assert d['youtubeId']=='NY4rf1Y5ooI'
assert d['source']==edit['source']
s=d['source'];h=s['audioSha256']
assert h=='f32502fce09055087e722c32ba6c3915ee7fef17a2f415ea4744479ef42ef7da'
if args.audio:
 assert args.audio.stat().st_size==s['audioBytes']==65949185
 assert hashlib.file_digest(args.audio.open('rb'),'sha256').hexdigest()==h
entry=read('audio-seek-index.json')['entries'][s['audio']]
assert entry['duration']==s['duration'] and entry['size']==s['audioBytes']
assert len(entry['anchors'])==1931 and entry['anchors'][-1]==[65934781,2016.653061]
assert all(a[0]<b[0] and a[1]<b[1] for a,b in zip(entry['anchors'],entry['anchors'][1:]))
a,b=d['cues'],edit['cues']
assert edit['review']['completeBilingualEditorialRevision'] and len(a)==len(b)==679
assert a[0]['start']==13.752 and a[-1]['end']==2013.993
assert 3<s['duration']-a[-1]['end']<3.5
assert a[-1]['text']['cs']=='Dobře.' and a[-1]['text']['sk']=='Dobre.'
words=0;over=[]
for i,(x,y) in enumerate(zip(a,b)):
 assert all(y[k]==v for k,v in x.items())
 assert y['speechStart']==x['start'] and y['speechEnd']>y['speechStart']
 if i+1<len(a):
  # Exact switching during pauses, not arbitrary pre-roll.
  assert x['end']==a[i+1]['start']>x['start']
  if y['speechEnd']>x['end']:
   overlap=round(y['speechEnd']-x['end'],3);assert overlap<=.25
   over.append((y['reviewId'],overlap))
 else:assert y['speechEnd']==x['end']
 lo,hi=y['asrWordRange']
 assert words==lo<=hi and (hi>lo or 'restoredSpeech' in y)
 words=hi
 assert set(x['text'])=={'cs','sk'}
 for key,v in x['text'].items():
  lines=v.split('\n');assert 1<=len(lines)<=2 and all(1<=len(l)<=48 and l.strip()==l for l in lines)
assert words==edit['review']['sourceAsrWords']==4702
def millis(t):
 h,m,s,ms=map(int,re.split('[:,]',t));return (((h*60+m)*60+s)*1000+ms)
for lang in ('cs','sk'):
 blocks=(p/f'episode-18.{lang}.srt').read_text().strip().split('\n\n')
 assert len(blocks)==len(a)
 for i,(block,c) in enumerate(zip(blocks,a),1):
  n,line,t=block.split('\n',2)
  l,r=map(millis,line.split(' --> '))
  assert int(n)==i and (l,r)==(round(c['start']*1000),round(c['end']*1000)) and t==c['text'][lang]
if args.registered:
 v=next(x for x in read('episode-videos.json') if x['episode']==18)
 assert v['guid']==d['guid'] and v['youtubeId']==d['youtubeId'] and v['captionFile']=='captions/episode-18.json'
 e=next(x for x in read('content-v2.json')['episodes'] if x['id']==d['guid'])
 assert e['captionFile']==v['captionFile'] and e['enclosure']==s['audio']
 assert len(e['references'])==1
 r=e['references'][0]
 assert r['episode']==12 and r['chapterAt']==124 and r['at']==133.963
 match=next(x for x in a if x['start']==r['at'])
 assert all(' '.join(match['text'][lang].split()).count(r['phrase'][lang])==1 for lang in ('cs','sk'))
 assert len(edit['review']['editorialAndClock']['earlierEpisodeMentions'])==1
print(json.dumps({'episode':18,'cues':len(a),'sourceWords':words,'clockOverlapsUpTo250ms':over,
  'captionSha256':hashlib.file_digest((p/'episode-18.json').open('rb'),'sha256').hexdigest()},ensure_ascii=False))
