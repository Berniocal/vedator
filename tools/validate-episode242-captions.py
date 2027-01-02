"""Validate the complete bilingual track and its original source/clock evidence."""
import argparse,hashlib,json,re
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--audio',type=Path);p.add_argument('--registered',action='store_true');args=p.parse_args()
def ld(f):return json.loads(Path(f).read_bytes())
def sha(f):
 with open(f,'rb') as r:return hashlib.file_digest(r,'sha256').hexdigest()
def ms(t):
 h,m,s,f=map(int,re.split('[:,]',t));return ((h*60+m)*60+s)*1000+f
base=Path('captions/episode-242.json');a=ld(base);b=ld(base.with_suffix('.edited.json'))
guid='vedatorskypodcast.podbean.com/61206ef9-519e-33df-ab4a-c590b5d10f84'
url='https://mcdn.podbean.com/mf/web/767ktt6kzbfk9wny/Vedatorsky_podcast_2426lm3a.mp3'
h='49d88cacd0668369f8d3e9c9368078fe1218cc7646bb219b4240e219d46ed85b'
assert a['source']==b['source'] and a['quality']==b['quality']=='editorial-corrected-MP3-checked'
assert a['guid']==b['guid']==guid and a['episode']==b['episode']==242 and a['youtubeId']==b['youtubeId']=='WF72iQPnXtY' and a['languages']==2
assert a['source']['audio']==url and a['source']['audioSha256']==h and a['source']['audioBytes']==30244831
if args.audio:assert args.audio.stat().st_size==30244831 and sha(args.audio)==h
idx=ld('audio-seek-index.json')['entries'][url];assert len(idx['anchors'])==904 and idx['size']==30244831 and idx['duration']==944.43102
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(idx['anchors'],idx['anchors'][1:]))
r=b['review'];assert r['reviewComplete'] and r['layoutComplete'] and r['rawWordSlots']==2682 and r['sourceWordsAccepted']==2687 and r['nativeGroups']==62 and r['boundaryFlagReviewCount']==87 and r['fullSourceCoverage']
assert sha(r['sourceWordFile'])==r['sourceWordSha256'] and sha(r['auditFile'])==r['auditSha256'] and sha(r['layoutProofFile'])==r['layoutProofSha256']
ledger=ld(r['sourceWordFile'])['words'];accepted=[x['id'] for x in ledger if x['disposition']!='rejected-asr-artifact'];raw=[x['id'] for x in ledger if x.get('rawIndex') is not None]
assert len(accepted)==2687 and len(raw)==2682 and len(ledger)==2696 and len(set(x['id'] for x in ledger))==2696
assert all(x.get('evidence') for x in ledger if x['disposition'] in ['recovered','rejected-asr-artifact'])
audit=ld(r['auditFile']);assert audit['sourceAudioSha256']==h and audit['clockDecisions']['flaggedBoundariesReviewed']==87 and audit['wordingDecisions']['decisions']
proof=ld(r['layoutProofFile']);assert proof['captionSha256']==sha(base) and proof['actualOriginalAudioSha256']==h and proof['sameCuesAsCandidate']
assert proof['readerCorpus']==[240,242,367] and len(proof['readerFit']['stats'])==9 and not proof['readerFit']['errors'] and not proof['readerFit']['failures']
assert all(x['count']==6696 and x['failures']==0 and x['minMargin']>=8 for x in proof['readerFit']['stats'])
assert len(proof['previousInlineAndVideoTests'])==6 and all(not x['pageErrors'] and x['checkedCues']==326 and x['captionSha256']==proof['candidateSha256'] for x in proof['previousInlineAndVideoTests'])
exceptions=proof['reviewedNaturalWraps']['exceptions'];findings=[x for t in proof['previousInlineAndVideoTests'] for x in t['findings']]
assert len(findings)==len(exceptions)==2 and all(x['scale']==1.3 and x['cue']==65 and x['width']==360 for x in findings)
assert proof['earlierClock']['trackHash']==proof['candidateSha256'] and proof['earlierClock']['audioHash']==h and not proof['earlierClock']['pageErrors'] and len(proof['earlierClock']['checks'])==36
assert proof['releaseClock']['trackHash']==proof['captionSha256'] and proof['releaseClock']['audioHash']==h and not proof['releaseClock']['pageErrors'] and len(proof['releaseClock']['checks'])==36
assert re.fullmatch('[a-f0-9]{40}',proof['testedAppBlob']) and re.fullmatch('[a-f0-9]{40}',proof['testedIndexBlob'])
rows=a['cues'];edited=b['cues'];assert len(rows)==len(edited)==326
assert [x for c in edited for x in c['sourceIds']]==accepted and [x for c in edited for x in c['rawIds']]==raw
gaps=[]
for i,(c,x) in enumerate(zip(rows,edited,strict=True)):
 assert all(x[k]==v for k,v in c.items());assert abs(c['start']-x['speechStart'])<=.00051 and 0<c['start']<c['end']<=idx['duration']
 assert x['speechStart']<x['speechEnd']<=c['end']+.001 and x['clockBasis']['start'] and x['clockBasis']['end']
 assert x['sourceFirst']==x['sourceIds'][0] and x['sourceLast']==x['sourceIds'][-1]
 if i+1<len(rows):
  assert c['end']<=rows[i+1]['start']
  if c['end']<rows[i+1]['start']:gaps.append((c['end'],rows[i+1]['start']))
 assert set(c['text'])=={'cs','sk'} and all(1<=len(t.splitlines())<=2 and all(0<len(l)<=48 and l.strip()==l for l in t.splitlines()) for t in c['text'].values())
assert gaps==[(901.102,906.732)] or gaps==[(901.102,906.733)] or gaps==[(901.103,906.733)]
assert rows[-1]['end']==942.5
for lang in ('cs','sk'):
 blocks=base.with_suffix(f'.{lang}.srt').read_text().strip().split('\n\n');assert len(blocks)==len(rows)
 for i,(block,x) in enumerate(zip(blocks,rows,strict=True),1):
  n,t,s=block.split('\n',2);assert i==int(n) and list(map(ms,t.split(' --> ')))==[round(x['start']*1000),round(x['end']*1000)] and s==x['text'][lang]
if args.registered:
 built=ld('content-v2.json');v,=[x for x in built['episodes'] if x['id']==guid];assert v['captionFile']==str(base) and v['youtubeId']==a['youtubeId'] and v['enclosure']==url
 assert not v.get('references'), 'No confirmed prior episode in this interview'
 chapters=built['nonquestions']['episodes']['242'];assert len(chapters['cs'])==len(chapters['sk'])==10
print(f'{len(rows)} exact bilingual cues; 2682 source slots, 2687 accepted words, one program gap validated.')
