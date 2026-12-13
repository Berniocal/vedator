"""Structural checks for all three caption tracks of Vedátor 367 (run from repository root)."""
import argparse,hashlib,json,re
from pathlib import Path
arg=argparse.ArgumentParser()
arg.add_argument('--audio',type=Path)
arg.add_argument('--registered',action='store_true')
args=arg.parse_args()
p=Path('captions')
def read(path):return json.loads(Path(path).read_text())
d=read(p/'episode-367.json');edit=read(p/'episode-367.edited.json')
assert d['episode']==edit['episode']==367 and d['version']==1
assert d['guid']==edit['guid']=='ad70f394d02418208e3ba3abca1656ac'
assert d['youtubeId']=='8Ft39pkGcjE'
assert d['source']==edit['source']
s=d['source'];h=s['audioSha256']
assert h=='f87736115474ad83fda48d5a556bc6795ecf5fd301a19513f24850595e33db3a'
if args.audio:
 assert args.audio.stat().st_size==s['audioBytes']==44936770
 assert hashlib.file_digest(args.audio.open('rb'),'sha256').hexdigest()==h
entry=read('audio-seek-index.json')['entries'][s['audio']]
assert abs(entry['duration']-s['duration'])<.1 and entry['size']==s['audioBytes']
assert len(entry['anchors'])==3041 and entry['anchors'][-1]==[44930918, 3176.489796]
assert all(a[0]<b[0] and a[1]<b[1] for a,b in zip(entry['anchors'],entry['anchors'][1:]))
a,b=d['cues'],edit['cues']
assert d['languages']==3 and edit['review']['englishEdition']['complete']
assert edit['review']['englishEdition']['cues']==len(a)
assert edit['review']['completeBilingualEditorialRevision'] and len(a)==len(b)>=660
assert 0<a[0]['start']<25 and 0<s['duration']-a[-1]['end']<5
assert 'podporu' in a[-1]['text']['cs'] and 'podporu' in a[-1]['text']['sk']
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
 assert set(x['text'])=={'cs','sk','en'}
 for key,v in x['text'].items():
  lines=v.split('\n');assert 1<=len(lines)<=2 and all(1<=len(l)<=48 and l.strip()==l for l in lines)
assert words==edit['review']['sourceAsrWords']==8361
def millis(t):
 h,m,s,ms=map(int,re.split('[:,]',t));return (((h*60+m)*60+s)*1000+ms)
for lang in ('cs','sk','en'):
 blocks=(p/f'episode-367.{lang}.srt').read_text().strip().split('\n\n')
 assert len(blocks)==len(a)
 for i,(block,c) in enumerate(zip(blocks,a),1):
  n,line,t=block.split('\n',2)
  l,r=map(millis,line.split(' --> '))
  assert int(n)==i and (l,r)==(round(c['start']*1000),round(c['end']*1000)) and t==c['text'][lang]
if args.registered:
 v=next(x for x in read('episode-videos.json') if x['episode']==367)
 assert v['guid']==d['guid'] and v['youtubeId']==d['youtubeId'] and v['captionFile']=='captions/episode-367.json'
 e=next(x for x in read('content-v2.json')['episodes'] if x['id']==d['guid'])
 assert e['captionEnglish'] is True and e['captionFile']==v['captionFile'] and e['enclosure']==s['audio']
 # The later editorial pass verified the earlier announcement in #352.
 # The unnamed Monte Carlo callback remains unresolved and unlinked.
 refs=e.get('references',[])
 assert [(x['episode'],x['chapterAt'],x['at']) for x in refs]==[(352,449,465.033)]
 expected_phrase={'cs':'Už jsem o tom mluvil.','sk':'Aj som o tom hovoril.','en':"I've talked about this before."}
 assert refs[0]['phrase']==expected_phrase
 cue=next(c for c in a if c['start']==refs[0]['at'])
 assert all(' '.join(cue['text'][k].split()).count(expected_phrase[k])==1 for k in ('cs','sk','en'))
 assert not edit['review']['editorialAndClock']['earlierEpisodeMentions']
 assert [x['at'] for x in edit['review']['editorialAndClock']['unresolvedEarlierEpisodeMentions']]==[1459.06]
print(json.dumps({'episode':367,'cues':len(a),'sourceWords':words,'clockOverlapsUpTo250ms':over,
  'captionSha256':hashlib.file_digest((p/'episode-367.json').open('rb'),'sha256').hexdigest()},ensure_ascii=False))
