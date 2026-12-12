"""Verify Vedátor 23 bilingual captions, native clock, source and in-chapter cross-links."""
import argparse,hashlib,json,re
from pathlib import Path
arg=argparse.ArgumentParser();arg.add_argument('--audio',type=Path);arg.add_argument('--registered',action='store_true');args=arg.parse_args()
rd=lambda p:json.loads(Path(p).read_text()); digest=lambda p:hashlib.file_digest(Path(p).open('rb'),'sha256').hexdigest()
p=Path('captions');d=rd(p/'episode-23.json');e=rd(p/'episode-23.edited.json');track=d['cues'];ed=e['cues'];s=d['source'];guid='vedatorskypodcast.podbean.com/35fe9128-4c26-5d60-9700-05a6775d9696'
assert d['episode']==e['episode']==23 and d['version']==1 and d['guid']==e['guid']==guid and d['youtubeId']=='aGqZ74U80-Y'
assert e['review']['completeBilingualEditorialRevision'] and e['review']['editorialInputSha256']==e['review']['alignmentInputSha256'] and e['source']==s
assert s['audio']=='https://mcdn.podbean.com/mf/web/herr48/VP23_Teoria_strun_FINAL.mp3' and s['audioSha256']=='b26b648402649f1f9be8f98d3bafd0a0b544e9a2997f845334bd3e10dcb8cc05'
if args.audio:assert args.audio.stat().st_size==s['audioBytes']==42365700 and digest(args.audio)==s['audioSha256']
a=rd('audio-seek-index.json')['entries'][s['audio']]; assert a['size']==s['audioBytes'] and a['duration']==s['duration']==2107.056 and len(a['anchors'])==2091
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(a['anchors'],a['anchors'][1:]))
assert len(track)==len(ed)>450 and 11.8<track[0]['start']<14 and 2070<track[-1]['end']<2107
prev=0; short=[]; restored=[]
for i,(c,x) in enumerate(zip(track,ed,strict=True)):
 assert all(x[k]==v for k,v in c.items());lo,hi=x['asrWordRange']; assert lo==prev<=hi;prev=hi
 assert 0<=c['start']<c['end']<s['duration'] and c['start']==x['speechStart']<x['speechEnd'];
 if i+1<len(track):assert c['end']==track[i+1]['start']
 else:assert c['end']==x['speechEnd']
 if lo==hi:
  assert x.get('restoredFromSourceAudio') and x['reviewId']=='17-restored-platforms.0' and c['start']==2086.12
  restored.append(x['reviewId'])
 else:assert 'restoredFromSourceAudio' not in x
 if c['end']-c['start']<.72:short.append(x['reviewId'])
 assert set(c['text'])=={'cs','sk'}
 for value in c['text'].values():assert 1<=len(value.splitlines())<=2 and all(0<len(line)<=48 and line.strip()==line for line in value.splitlines())
assert prev==e['review']['sourceAsrWords']==5147 and restored==['17-restored-platforms.0']
nrm=lambda value:' '.join(value.split()); at={c['start']:c for c in track}
refs=e['review']['editorialAndClock']['earlierEpisodeMentions']; assert [(x['episode'],x['chapterAt']) for x in refs]==[(17,298),(10,366),(10,612)]
for x in refs:
 assert all(nrm(at[x['at']]['text'][lang]).split(x['phrase'][lang]).__len__()==2 for lang in ('cs','sk'))
 assert x['chapterAt']<x['at']<x['speechEnd'] and x['evidence'].strip()
def millis(t):
 h,m,s,ms=map(int,re.split('[:,]',t));return (((h*60+m)*60+s)*1000+ms)
for lang in ('cs','sk'):
 blocks=(p/f'episode-23.{lang}.srt').read_text().strip().split('\n\n');assert len(blocks)==len(track)
 for i,(piece,c) in enumerate(zip(blocks,track),1):
  number,times,value=piece.split('\n',2); assert int(number)==i and list(map(millis,times.split(' --> ')))==[round(c['start']*1000),round(c['end']*1000)] and value==c['text'][lang]
if args.registered:
 v=next(x for x in rd('episode-videos.json') if x['episode']==23); ep=next(x for x in rd('content-v2.json')['episodes'] if x['id']==guid)
 assert v['guid']==guid and ep['youtubeId']==v['youtubeId']==d['youtubeId'] and ep['captionFile']==v['captionFile']=='captions/episode-23.json' and ep['enclosure']==s['audio']
 assert len(ep['references'])==len(refs)
 for actual, expected in zip(ep['references'],refs):assert all(actual[k]==expected[k] for k in ('episode','at','chapterAt','phrase'))
print(json.dumps(dict(episode=23,sourceWords=prev,cues=len(track),short=short,references=[(x['episode'],x['at'],x['chapterAt']) for x in refs],sha256=digest(p/'episode-23.json')),ensure_ascii=False))
