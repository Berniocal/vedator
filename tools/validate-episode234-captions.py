"""Verify native source coverage, exact bilingual timing, seek and registered references."""
import argparse,hashlib,json,re
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--audio',type=Path);p.add_argument('--registered',action='store_true');p.add_argument('--private',action='store_true');args=p.parse_args()
def ld(f):return json.loads(Path(f).read_bytes())
def sha(f):
 with open(f,'rb') as r:return hashlib.file_digest(r,'sha256').hexdigest()
def ms(t):
 h,m,s,f=map(int,re.split('[:,]',t));return ((h*60+m)*60+s)*1000+f
base=Path('captions/episode-234.json');a=ld(base);b=ld(base.with_suffix('.edited.json'));guid='vedatorskypodcast.podbean.com/356267d3-ce8d-31ae-bccc-7f8d5401813c';url='https://mcdn.podbean.com/mf/web/9n96wm2pj9bb35nm/Vedatorsky_podcast_234666qu.mp3';h='c41fa87c99bacec1e8c3031733eb793ad18e5c72ae618b5b98b6d6639aab41cb'
assert a['source']==b['source'] and a['quality']==b['quality']=='editorial-corrected-MP3-checked'
assert a['guid']==b['guid']==guid and a['episode']==b['episode']==234 and a['youtubeId']==b['youtubeId']=='DU0nHrt6nvY' and a['languages']==2
assert a['source']['audio']==url and a['source']['audioSha256']==h and a['source']['audioBytes']==91192839
if args.audio:assert args.audio.stat().st_size==91192839 and sha(args.audio)==h
idx=ld('seek-addition.json' if args.private else 'audio-seek-index.json')['entries'][url];assert len(idx['anchors'])==2726 and idx['size']==91192839 and idx['duration']==2847.712653
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
r=b['review'];assert (args.private or r['reviewComplete']) and r['rawWordSlots']==7732 and r['nativeGroups']==183 and r['fullSourceCoverage']
ledger=ld(r['sourceWordFile']);assert ledger['sourceAudioSha256']==h and sha(r['sourceWordFile'])==r['sourceWordSha256'];assert sha(r['auditFile'])==r['auditSha256']
words=ledger['selectedWords'];assert len(words)==7732 and [x[0] for x in words]==ledger['selectedSourceIds'];ids={x[0]:i for i,x in enumerate(words)}
assert set(x[1] for x in words)=={'en','sk'}; covered=-1;recovered=0;rows=a['cues'];assert len(rows)==len(b['cues'])
for i,(c,x) in enumerate(zip(rows,b['cues'],strict=True)):
 assert all(x[k]==v for k,v in c.items());assert abs(c['start']-x['speechStart'])<=.00051 and 0<c['start']<c['end']<=idx['duration'];assert x['speechStart']<x['speechEnd']<=c['end']+.001 and x['clockBasis']
 if i+1<len(rows):assert c['end']==rows[i+1]['start']
 assert set(c['text'])=={'cs','sk'} and all(1<=len(t.splitlines())<=2 and all(0<len(l)<=48 and l.strip()==l for l in t.splitlines()) for t in c['text'].values())
 if x.get('recovered'):
  assert x['recovered']['sourceEvidence']['nativeGreedy']=='WE HOPE SO';recovered+=1
 else:
  lo,hi=ids[x['sourceFirst']],ids[x['sourceLast']];assert lo==covered+1 and hi>=lo;covered=hi
assert covered==len(words)-1 and recovered==1
for lang in ('cs','sk'):
 blocks=base.with_suffix(f'.{lang}.srt').read_text().strip().split('\n\n');assert len(blocks)==len(rows)
 for i,(block,x) in enumerate(zip(blocks,rows,strict=True),1):
  n,t,s=block.split('\n',2);assert i==int(n) and list(map(ms,t.split(' --> ')))==[round(x['start']*1000),round(x['end']*1000)] and s==x['text'][lang]
if args.registered:
 built=ld('content-v2.json');v,=[x for x in built['episodes'] if x['id']==guid];assert v['captionFile']==str(base) and v['youtubeId']==a['youtubeId'] and v['enclosure']==url
 assert {(x['episode'],x['chapterAt']) for x in v['references']}=={(1507,12)} and len(v['references'])==1
 chapters=json.JSONDecoder().raw_decode(Path('episode-234-summary.js').read_text().split('const DATA=',1)[1])[0];assert len(chapters['cs'])==len(chapters['sk'])==24
 for x in v['references']:
  cue,=[y for y in rows if y['start']==x['at']];assert all(' '.join(cue['text'][k].split()).count(x['phrase'][k])==1 for k in ('cs','sk'))
  for l in ('cs','sk'):
   def t(c):return sum(int(n)*60**i for i,n in enumerate(reversed(c['time'].split(':'))))
   assert max(t(c) for c in chapters[l] if t(c)<=x['at'])==x['chapterAt']
print(f'{len(rows)} exact bilingual cues; 7732 original source words and recovered phrase validated.')
