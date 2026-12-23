"""Verify native source coverage, exact bilingual timing, seek, and registered episode identity."""
import argparse,hashlib,json,re
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--audio',type=Path);p.add_argument('--registered',action='store_true');p.add_argument('--private',action='store_true');args=p.parse_args()
def ld(f):return json.loads(Path(f).read_bytes())
def sha(f):
 with open(f,'rb') as r:return hashlib.file_digest(r,'sha256').hexdigest()
def ms(t):
 h,m,s,f=map(int,re.split('[:,]',t));return ((h*60+m)*60+s)*1000+f
base=Path('captions/episode-238.json');a=ld(base);b=ld(base.with_suffix('.edited.json'));guid='vedatorskypodcast.podbean.com/f28f6ca5-2c41-3fd9-8511-d91b639fdc94';url='https://mcdn.podbean.com/mf/web/9imdykgcb3f5mmyz/Vedatorsky_podcast_238aub7t.mp3';h='7678ac7cad2d90464ddd0496767217a0f3f673831a3e9e7c678ffd3e9763f087'
assert a['source']==b['source'] and a['quality']==b['quality']=='editorial-corrected-MP3-checked'
assert a['guid']==b['guid']==guid and a['episode']==b['episode']==238 and a['youtubeId']==b['youtubeId']=='LH2rqCOnx4A' and a['languages']==2
assert a['source']['audio']==url and a['source']['audioSha256']==h and a['source']['audioBytes']==63741242
if args.audio:assert args.audio.stat().st_size==63741242 and sha(args.audio)==h
idx=ld('seek-addition.json' if args.private else 'audio-seek-index.json')['entries'][url];assert len(idx['anchors'])==1905 and idx['size']==63741242 and idx['duration']==1989.955918
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
r=b['review'];assert (args.private or r['reviewComplete']) and r['rawWordSlots']==4627 and r['nativeGroups']==128 and r['fullSourceCoverage']
ledger=ld(r['sourceWordFile']);assert ledger['sourceAudioSha256']==h and sha(r['sourceWordFile'])==r['sourceWordSha256'];assert sha(r['auditFile'])==r['auditSha256'];audit=ld(r['auditFile']);assert audit['sourceAudioSha256']==h and len(audit['wordingDecisions'])==51 and all(x.get('result') for x in audit['wordingDecisions'])
assert sha(r['layoutProofFile'])==r['layoutProofSha256']
proof=ld(r['layoutProofFile']);assert proof['episode']==238 and proof['captionSha256']==sha(base) and proof['actualOriginalAudioSha256']==h
assert re.fullmatch('[a-f0-9]{40}',proof['testedAppBlob']) and re.fullmatch('[a-f0-9]{40}',proof['testedIndexBlob'])
assert len(proof['tests'])==3 and any('Arial' in t['font'] for t in proof['tests']) and any('DejaVu Sans' in t['font'] for t in proof['tests']) and any('system-ui' in t['font'] for t in proof['tests'])
for t in proof['tests']:
 assert t['captionSha256']==sha(base) and t['checkedCues']==593 and sorted(t['widths'])==[360,390,1280] and set(t['languages'])=={'cs','sk'} and t['scales']==[1,1.3] and set(t['modes'])=={'mp3','video','reader'} and not t['findings'] and not t['pageErrors']
words=ledger['selectedWords'];assert len(words)==4627 and [x[0] for x in words]==ledger['selectedSourceIds'];ids={x[0]:i for i,x in enumerate(words)}
assert set(x[1] for x in words)=={'en','sk'}; covered=-1;rows=a['cues'];assert len(rows)==len(b['cues']);gaps=[]
for i,(c,x) in enumerate(zip(rows,b['cues'],strict=True)):
 assert all(x[k]==v for k,v in c.items());assert abs(c['start']-x['speechStart'])<=.00051 and 0<c['start']<c['end']<=idx['duration'];assert x['speechStart']<x['speechEnd']<=c['end']+.001 and x['clockBasis']
 if i+1<len(rows):
  assert c['end']<=rows[i+1]['start']
  if c['end']<rows[i+1]['start']:
   assert x['clockBasis']['gap']['keepGap'] and x['clockBasis']['gap']['evidence'];gaps.append(x['sourceLast'])
 assert set(c['text'])=={'cs','sk'} and all(1<=len(t.splitlines())<=2 and all(0<len(l)<=48 and l.strip()==l for l in t.splitlines()) for t in c['text'].values())
 lo,hi=ids[x['sourceFirst']],ids[x['sourceLast']];assert lo==covered+1 and hi>=lo;covered=hi
assert covered==len(words)-1 and gaps==['sk:017:10:6']
for x in audit['recoveredSourcePrefixes']:
 assert x['beforeSourceId'] in ids and x['speechStart']<x['speechEnd'] and x['evidence']
 row=next(q for q in b['cues'] if q['sourceFirst']==x['beforeSourceId']);assert abs(row['start']-x['speechStart'])<=.001
assert 1983.0<rows[-1]['end']<1984.0
for lang in ('cs','sk'):
 blocks=base.with_suffix(f'.{lang}.srt').read_text().strip().split('\n\n');assert len(blocks)==len(rows)
 for i,(block,x) in enumerate(zip(blocks,rows,strict=True),1):
  n,t,s=block.split('\n',2);assert i==int(n) and list(map(ms,t.split(' --> ')))==[round(x['start']*1000),round(x['end']*1000)] and s==x['text'][lang]
if args.registered:
 built=ld('content-v2.json');v,=[x for x in built['episodes'] if x['id']==guid];assert v['captionFile']==str(base) and v['youtubeId']==a['youtubeId'] and v['enclosure']==url
 ref,=v['references'];assert ref['episode']==236 and ref['at']==1777.543 and ref['chapterAt']==1645 and ref['phrase']=={'cs':'Od Stevena Chua','sk':'Od Stevena Chua'}
 assert all(ref['phrase'][lang] in rows[524]['text'][lang] for lang in ('cs','sk'))
 target,=[x for x in built['episodes'] if x['id']=='vedatorskypodcast.podbean.com/312b7f3b-7ee5-36e7-a20f-078b78685100'];assert target['number']==236 and target['captionFile']=='captions/episode-236.json'
 chapters=json.JSONDecoder().raw_decode(Path('episode-238-summary.js').read_text().split('const DATA=',1)[1])[0];assert len(chapters['cs'])==len(chapters['sk'])==15
 assert any(x['time']=='27:25' for x in chapters['cs']) and any(x['time']=='27:25' for x in chapters['sk'])
print(f'{len(rows)} exact bilingual cues; 4627 original source words, recovered phrases, 1 program gap validated.')
