"""Structural checks for both captions of Vedátor 17 (run from repository root)."""
import argparse,hashlib,json,re
from pathlib import Path
arg=argparse.ArgumentParser()
arg.add_argument('--audio',type=Path)
arg.add_argument('--registered',action='store_true')
args=arg.parse_args()
p=Path('captions')
def read(path):return json.loads(Path(path).read_text())
d=read(p/'episode-17.json');edit=read(p/'episode-17.edited.json')
assert d['episode']==edit['episode']==17 and d['version']==1
assert d['guid']==edit['guid']=='vedatorskypodcast.podbean.com/049d2cc3-a3f2-5ca0-952f-e37ced6dfa50'
assert d['youtubeId']=='I9ldR7Djjq8'
assert d['source']==edit['source']
s=d['source'];h=s['audioSha256']
assert h=='1274a8972d9295e66126b285b81838c2b0c283ba61c8be74f0b99592dc23d106'
if args.audio:
 assert args.audio.stat().st_size==s['audioBytes']==92363348
 assert hashlib.file_digest(args.audio.open('rb'),'sha256').hexdigest()==h
entry=read('audio-seek-index.json')['entries'][s['audio']]
assert entry['duration']==s['duration'] and entry['size']==s['audioBytes']
assert len(entry['anchors'])==2701 and entry['anchors'][-1]==[92335584,2821.22449]
assert all(a[0]<b[0] and a[1]<b[1] for a,b in zip(entry['anchors'],entry['anchors'][1:]))
a,b=d['cues'],edit['cues']
assert edit['review']['completeBilingualEditorialRevision'] and len(a)==len(b)>900
assert a[0]['start']==11.842 and a[-1]['end']==2805.012
assert 16<s['duration']-a[-1]['end']<18
assert a[-1]['text']['cs']=='Mějte se hezky.' and a[-1]['text']['sk']=='Majte sa pekne.'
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
assert words==edit['review']['sourceAsrWords']==6277
def millis(t):
 h,m,s,ms=map(int,re.split('[:,]',t));return (((h*60+m)*60+s)*1000+ms)
for lang in ('cs','sk'):
 blocks=(p/f'episode-17.{lang}.srt').read_text().strip().split('\n\n')
 assert len(blocks)==len(a)
 for i,(block,c) in enumerate(zip(blocks,a),1):
  n,line,t=block.split('\n',2)
  l,r=map(millis,line.split(' --> '))
  assert int(n)==i and (l,r)==(round(c['start']*1000),round(c['end']*1000)) and t==c['text'][lang]
if args.registered:
 v=next(x for x in read('episode-videos.json') if x['episode']==17)
 assert v['guid']==d['guid'] and v['youtubeId']==d['youtubeId'] and v['captionFile']=='captions/episode-17.json'
 e=next(x for x in read('content-v2.json')['episodes'] if x['id']==d['guid'])
 assert e['captionFile']==v['captionFile'] and e['enclosure']==s['audio']
 assert not e.get('episodeReferences'), "No specific prior episode was confirmed in the native speech."
print(json.dumps({'episode':17,'cues':len(a),'sourceWords':words,'clockOverlapsUpTo250ms':over,
  'captionSha256':hashlib.file_digest((p/'episode-17.json').open('rb'),'sha256').hexdigest()},ensure_ascii=False))
