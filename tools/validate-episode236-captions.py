"""Verify native source coverage, exact bilingual timing, seek, and registered episode identity."""
import argparse,hashlib,json,re
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--audio',type=Path);p.add_argument('--registered',action='store_true');p.add_argument('--private',action='store_true');args=p.parse_args()
def ld(f):return json.loads(Path(f).read_bytes())
def sha(f):
 with open(f,'rb') as r:return hashlib.file_digest(r,'sha256').hexdigest()
def ms(t):
 h,m,s,f=map(int,re.split('[:,]',t));return ((h*60+m)*60+s)*1000+f
base=Path('captions/episode-236.json');a=ld(base);b=ld(base.with_suffix('.edited.json'));guid='vedatorskypodcast.podbean.com/312b7f3b-7ee5-36e7-a20f-078b78685100';url='https://mcdn.podbean.com/mf/web/uisrakt546qytv65/Vedatorsky_podcast_236b7vvc.mp3';h='d56f5b406a3e33a5d72ac80d4ae3425ce5d832f27802d91e7135a04b35180e6a'
assert a['source']==b['source'] and a['quality']==b['quality']=='editorial-corrected-MP3-checked'
assert a['guid']==b['guid']==guid and a['episode']==b['episode']==236 and a['youtubeId']==b['youtubeId']=='nqsqzhFUV4M' and a['languages']==2
assert a['source']['audio']==url and a['source']['audioSha256']==h and a['source']['audioBytes']==104968029
if args.audio:assert args.audio.stat().st_size==104968029 and sha(args.audio)==h
idx=ld('seek-addition.json' if args.private else 'audio-seek-index.json')['entries'][url];assert len(idx['anchors'])==3139 and idx['size']==104968029 and idx['duration']==3279.412245
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
r=b['review'];assert (args.private or r['reviewComplete']) and r['rawWordSlots']==7294 and r['nativeGroups']==208 and r['fullSourceCoverage']
ledger=ld(r['sourceWordFile']);assert ledger['sourceAudioSha256']==h and sha(r['sourceWordFile'])==r['sourceWordSha256'];assert sha(r['auditFile'])==r['auditSha256'];audit=ld(r['auditFile']);assert audit['sourceAudioSha256']==h and len(audit['wordingDecisions'])==95 and all(x.get('result') for x in audit['wordingDecisions'])
assert sha(r['layoutProofFile'])==r['layoutProofSha256']
proof=ld(r['layoutProofFile']);assert proof['episode']==236 and proof['captionSha256']==sha(base) and proof['actualOriginalAudioSha256']==h
assert re.fullmatch('[a-f0-9]{40}',proof['testedAppBlob']) and re.fullmatch('[a-f0-9]{40}',proof['testedIndexBlob'])
assert len(proof['tests'])==3 and any('Arial' in t['font'] for t in proof['tests']) and any('DejaVu Sans' in t['font'] for t in proof['tests']) and any('system-ui' in t['font'] for t in proof['tests'])
for t in proof['tests']:
 assert t['captionSha256']==sha(base) and t['checkedCues']==960 and sorted(t['widths'])==[360,390,1280] and set(t['languages'])=={'cs','sk'} and t['scales']==[1,1.3] and set(t['modes'])=={'mp3','video','reader'} and not t['findings'] and not t['pageErrors']
words=ledger['selectedWords'];assert len(words)==7294 and [x[0] for x in words]==ledger['selectedSourceIds'];ids={x[0]:i for i,x in enumerate(words)}
assert set(x[1] for x in words)=={'en','sk'}; covered=-1;rows=a['cues'];assert len(rows)==len(b['cues']);gaps=[]
for i,(c,x) in enumerate(zip(rows,b['cues'],strict=True)):
 assert all(x[k]==v for k,v in c.items());assert abs(c['start']-x['speechStart'])<=.00051 and 0<c['start']<c['end']<=idx['duration'];assert x['speechStart']<x['speechEnd']<=c['end']+.001 and x['clockBasis']
 if i+1<len(rows):
  assert c['end']<=rows[i+1]['start']
  if c['end']<rows[i+1]['start']:
   assert x['clockBasis']['gap']['keepGap'] and x['clockBasis']['gap']['evidence'];gaps.append(x['sourceLast'])
 assert set(c['text'])=={'cs','sk'} and all(1<=len(t.splitlines())<=2 and all(0<len(l)<=48 and l.strip()==l for l in t.splitlines()) for t in c['text'].values())
 lo,hi=ids[x['sourceFirst']],ids[x['sourceLast']];assert lo==covered+1 and hi>=lo;covered=hi
assert covered==len(words)-1 and gaps==['en:027:3:32','sk:028:10:3']
for x in audit['recoveredSourcePrefixes']:
 assert x['beforeSourceId'] in ids and x['speechStart']<x['speechEnd'] and x['evidence']
 row=next(q for q in b['cues'] if q['sourceFirst']==x['beforeSourceId']);assert abs(row['start']-x['speechStart'])<=.001
assert 3271.0<rows[-1]['end']<3272.5
for lang in ('cs','sk'):
 blocks=base.with_suffix(f'.{lang}.srt').read_text().strip().split('\n\n');assert len(blocks)==len(rows)
 for i,(block,x) in enumerate(zip(blocks,rows,strict=True),1):
  n,t,s=block.split('\n',2);assert i==int(n) and list(map(ms,t.split(' --> ')))==[round(x['start']*1000),round(x['end']*1000)] and s==x['text'][lang]
if args.registered:
 built=ld('content-v2.json');v,=[x for x in built['episodes'] if x['id']==guid];assert v['captionFile']==str(base) and v['youtubeId']==a['youtubeId'] and v['enclosure']==url
 assert not v.get('references')
 chapters=json.JSONDecoder().raw_decode(Path('episode-236-summary.js').read_text().split('const DATA=',1)[1])[0];assert len(chapters['cs'])==len(chapters['sk'])==26
 assert any(x['time']=='49:36' for x in chapters['cs']) and any(x['time']=='49:36' for x in chapters['sk'])
print(f'{len(rows)} exact bilingual cues; 7294 original source words, recovered phrases, 2 program gaps validated.')
