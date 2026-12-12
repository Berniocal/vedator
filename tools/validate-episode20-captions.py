"""Structural checks for both captions of Vedátor 20 (run from repository root)."""
import argparse,hashlib,json,re
from pathlib import Path
arg=argparse.ArgumentParser()
arg.add_argument('--audio',type=Path)
arg.add_argument('--registered',action='store_true')
args=arg.parse_args()
p=Path('captions')
def read(path):return json.loads(Path(path).read_text())
d=read(p/'episode-20.json');edit=read(p/'episode-20.edited.json')
assert d['episode']==edit['episode']==20 and d['version']==1
assert d['guid']==edit['guid']=='vedatorskypodcast.podbean.com/41194c5a-f847-5a4e-9544-3cd79bd5f4e7'
assert d['youtubeId']=='rx7besz-l6k'
assert d['source']==edit['source']
s=d['source'];h=s['audioSha256']
assert h=='ec6e95dbfd9e2f872c4c82fcfd98bbdcd203f6d72ac754b8c890184fce8510c5'
if args.audio:
 assert args.audio.stat().st_size==s['audioBytes']==74868935
 assert hashlib.file_digest(args.audio.open('rb'),'sha256').hexdigest()==h
entry=read('audio-seek-index.json')['entries'][s['audio']]
assert entry['duration']==s['duration'] and entry['size']==s['audioBytes']
assert len(entry['anchors'])==2191 and entry['anchors'][-1]==[74852861, 2288.326531]
assert all(a[0]<b[0] and a[1]<b[1] for a,b in zip(entry['anchors'],entry['anchors'][1:]))
a,b=d['cues'],edit['cues']
assert edit['review']['completeBilingualEditorialRevision'] and len(a)==len(b)==638
assert a[0]['start']==11.652 and a[-1]['end']==2285.362
assert .5<s['duration']-a[-1]['end']<20
assert a[-1]['text']['cs']=='Dobře. Dobře.' and a[-1]['text']['sk']=='Dobre. Dobre.'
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
assert words==edit['review']['sourceAsrWords']==4887
def millis(t):
 h,m,s,ms=map(int,re.split('[:,]',t));return (((h*60+m)*60+s)*1000+ms)
for lang in ('cs','sk'):
 blocks=(p/f'episode-20.{lang}.srt').read_text().strip().split('\n\n')
 assert len(blocks)==len(a)
 for i,(block,c) in enumerate(zip(blocks,a),1):
  n,line,t=block.split('\n',2)
  l,r=map(millis,line.split(' --> '))
  assert int(n)==i and (l,r)==(round(c['start']*1000),round(c['end']*1000)) and t==c['text'][lang]
if args.registered:
 v=next(x for x in read('episode-videos.json') if x['episode']==20)
 assert v['guid']==d['guid'] and v['youtubeId']==d['youtubeId'] and v['captionFile']=='captions/episode-20.json'
 e=next(x for x in read('content-v2.json')['episodes'] if x['id']==d['guid'])
 assert e['captionFile']==v['captionFile'] and e['enclosure']==s['audio']
 assert not e.get('references'), "No specific prior episode was confirmed."
 assert not edit['review']['editorialAndClock']['earlierEpisodeMentions']
print(json.dumps({'episode':20,'cues':len(a),'sourceWords':words,'clockOverlapsUpTo250ms':over,
  'captionSha256':hashlib.file_digest((p/'episode-20.json').open('rb'),'sha256').hexdigest()},ensure_ascii=False))
