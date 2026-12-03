"""Expose draft source-word attribution candidates; never acoustic times or release approval."""
import importlib.util,json
from pathlib import Path
R=Path(__file__).resolve().parent.parent;S=R/'captions/source'
spec=importlib.util.spec_from_file_location('prep',R/'tools/prepare-episode13-edited.py');prep=importlib.util.module_from_spec(spec);spec.loader.exec_module(prep)
d=json.loads((S/'episode-13-draft.sk.json').read_text());p=json.loads((S/'episode-13-editorial-progress.json').read_text())
rows=[];empty=[]
for chunk in p['chunks']:
 for line in (R/chunk['file']).read_text().splitlines():
  key,sk,cs,*rest=line.split('\t');sk=sk.replace(r'\n',' ');cs=cs.replace(r'\n',' ');bounds=list(map(int,key.split('-')));a,b=bounds[0],bounds[-1]
  source=d['cues'][a-1:b];lo,hi=source[0]['asrWordRange'][0],source[-1]['asrWordRange'][1]
  reviewed=' '.join(sk.split('|')).split();original=[w['text'] for w in d['words'][lo:hi]]
  correspondence=prep.boundary_map(list(map(prep.norm,reviewed)),list(map(prep.norm,original)))
  cursor=lo;offset=0
  for i,(x,y) in enumerate(zip(sk.split('|'),cs.split('|')),1):
   offset+=len(x.split());end=hi if i==len(sk.split('|')) else lo+correspondence[offset]
   row={'sourceCues':key,'part':i,'sk':x,'cs':y,'proposedAsrWordRange':[cursor,end]}
   rows.append(row)
   if end==cursor:empty.append(row)
   assert lo<=cursor<=end<=hi
   cursor=end
  assert cursor==hi
out={'episode':13,'status':'text-correspondence-candidates-not-acoustic-boundaries-or-approved-lineage','releaseReady':False,'candidateParts':len(rows),'emptyRangeCandidates':empty,'parts':rows}
Path('/tmp/episode13-working-lineage-review.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:v for k,v in out.items() if k!='parts'},ensure_ascii=False,indent=2))
