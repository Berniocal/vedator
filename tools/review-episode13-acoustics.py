"""Expose actual acoustic boundaries, source words, ASR checks and distributed anchors."""
import hashlib,json
from pathlib import Path
R=Path(__file__).resolve().parent.parent; S=R/'captions/source'
def read(p):return json.loads(p.read_text())
d=read(S/'episode-13-draft.sk.json')
out={'episode':13,'audioSha256':d['source']['audioSha256'],'humanListeningVerified':False}
f=R/'captions/episode-13.json';a=S/'episode-13-alignment.json'
if f.exists() and a.exists():
 c=read(f)['cues']; rows=read(a)['cues']; groups=read(S/'episode-13-group-alignment.json')['groups']
 evidence=[]
 for p in [R/name for name in read(R/'captions/episode-13.edited.json')['review']['independentEvidenceFiles']]:
  v=read(p)
  if v.get('model')=='large-v3':
   for x in v.get('passages',[]):evidence.append({'file':str(p.relative_to(R)),**x})
 def context(i):
  z=rows[i]; v=c[i]
  return {'cue':i+1,**{k:z[k] for k in ['start','end','asrStart','asrEnd','meanCharacterScore','alignmentText']},
   'text':v['text'],'asrWordRange':v['asrWordRange'],
   'sourceWords':[w['text'] for w in d['words'][v['asrWordRange'][0]:v['asrWordRange'][1]]],
   'groupCtcDecode':[g['independentCtcDecode'] for g in groups if any(x['cue']==i+1 for x in g['cues'])],
   **({'characters':z['characters']} if z['meanCharacterScore']<.35 or v.get('recoveredSpeech') or any(z['characters'][n]['score']<.35 for n in (0,-1)) else {}),
   'independentAsr':[{'file':e['file'],'start':e['start'],'end':e['end'],'segments':[{'start':s['start'],'end':s['end'],'text':s['text']} for s in e['segments'] if s['start']<=z['end']+1 and s['end']>=z['start']-1]} for e in evidence if e['start']<=z['end'] and e['end']>=z['start']]}
 out.update(status='actual-final-boundaries-awaiting-specific-editorial-decisions',
  captionSha256=hashlib.sha256(f.read_bytes()).hexdigest(),alignmentSha256=hashlib.sha256(a.read_bytes()).hexdigest(),
  fastCues=[{'cue':i+1,'start':v['start'],'end':v['end'],'text':v['text'],'charactersPerSecond':{lang:round(len(text.replace(chr(10),' '))/(v['end']-v['start']),2) for lang,text in v['text'].items()}} for i,v in enumerate(c) if any(len(text.replace(chr(10),' '))/(v['end']-v['start'])>25 for text in v['text'].values())],
  cueCount=len(c),lowScores=[context(i) for i,z in enumerate(rows) if z['meanCharacterScore']<.35],
  lowConfidenceBoundaryCharacters=[{'cue':i+1,'edge':edge,**z['characters'][k]} for i,z in enumerate(rows) for edge,k in [('first',0),('last',-1)] if z['characters'][k]['score']<.35],
  recoveredSpeechCues=[context(i) for i,z in enumerate(c) if z.get('recoveredSpeech')],
  largeStartChanges=[context(i) for i,z in enumerate(rows) if abs(z['start']-z['asrStart'])>1.0],
  nearLowScores=[context(i) for i,z in enumerate(rows) if .35<=z['meanCharacterScore']<.45],
  distributedAnchors=[context(min(range(len(c)),key=lambda i:abs(c[i]['start']-t))) for t in range(0,int(d['source']['duration'])+1,180)],
  gaps=[{'seconds':round(c[i]['start']-c[i-1]['end'],3),'previous':context(i-1),'following':context(i)} for i in range(1,len(c)) if c[i]['start']-c[i-1]['end']>1.5],
  first=context(0),last=context(len(c)-1))
else:out['status']='no-complete-final-acoustic-output-yet'
p=S/'episode-13-acoustic-boundary-review.json'
p.write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(out,ensure_ascii=False,indent=2))
