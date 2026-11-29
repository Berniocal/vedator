"""Reuse authenticated unforced original-audio endpoint characters; no new listening claim."""
import hashlib,json
from pathlib import Path
R=Path(__file__).resolve().parent.parent;S=R/'captions/source'
source=S/'episode-13-neutral-ctc-checks.sk.json'
d=json.loads(source.read_text());draft=json.loads((S/'episode-13-draft.sk.json').read_text())
assert d['complete'] and d['audioSha256']==draft['source']['audioSha256']=='84d76d767932cacdd0b038b80693589b70614864dc50eca1db51bf3ae25989df'
assert d['model']=='comodoro/wav2vec2-xls-r-300m-sk-cv8' and d['forcedTranscript'] is False
duration=float(draft['source']['duration'])
passages=[p for p in d['passages'] if p['start']==0 or p['start']==34 or p['start']>=duration-20]
assert any(p['start']==0 and p['end']>=30 for p in passages)
assert any(p['start']<=duration-10 and p['end']>=duration-.1 for p in passages)
out={'episode':13,'model':d['model'],'audioSha256':d['audioSha256'],'forcedAlignment':False,'humanListeningVerified':False,'sourceFile':str(source.relative_to(R)),'sourceFileSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'method':'Reuse actual preserved unforced original-audio endpoint paths, not a fresh or human listening claim.','passages':passages}
(S/'episode-13-endpoint-ctc.sk.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'unforcedEndpointWindows':[(p['start'],p['end']) for p in passages],'recomputed':False}))
