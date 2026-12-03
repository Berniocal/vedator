"""Identify strong independent interjections not represented by nearby current Slovak captions.
This creates review candidates, never edits content or approves speech/silence."""
import json,re,unicodedata
from pathlib import Path
R=Path(__file__).resolve().parent.parent;S=R/'captions/source'
def norm(s):return ''.join(c for c in unicodedata.normalize('NFD',s.lower()) if c.isalnum())
c=json.loads((R/'captions/episode-13.json').read_text())['cues']
r=json.loads((S/'episode-13-final-text-review.json').read_text())
targets={'ano','hej','nie','mhm','hm','dobre'};findings=[];total=0
for name in r['independentEvidenceFiles']:
 d=json.loads((R/name).read_text());assert d['model']=='large-v3' and d['complete']
 for p in d['passages']:
  for seg in p['segments']:
   for w in seg.get('words',[]):
    if norm(w['text']) not in targets or w['confidence']<.85 or w['end']<=w['start']:continue
    total+=1
    nearby=[(i+1,x) for i,x in enumerate(c) if x['start']<=w['end']+.65 and x['end']>=w['start']-.65]
    if not any(norm(w['text']) in {norm(v) for v in x['text']['sk'].split()} for i,x in nearby):
     findings.append({'evidence':name,'window':[p['start'],p['end']],'word':w,'nearbyCaptions':[{'cue':i,'start':x['start'],'end':x['end'],'text':x['text']['sk']} for i,x in nearby]})
out={'episode':13,'status':'independent-interjection-candidates-require-specific-editorial-review','strongInterjectionsChecked':total,'candidates':findings,'automaticallyRepaired':False,'publicationApproved':False}
(S/'episode-13-interjection-audit.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'checked':total,'candidates':len(findings)}))
