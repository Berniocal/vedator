"""Independent native-English CTC evidence for the actual quoted English phrases."""
import hashlib,importlib.util,json,os,subprocess,sys
from pathlib import Path
import numpy as np,torch,torchaudio
from transformers import Wav2Vec2Processor,Wav2Vec2ForCTC
R=Path(__file__).resolve().parent.parent;S=R/'captions/source'
d=json.loads((S/'episode-13-draft.sk.json').read_text());sha=d['source']['audioSha256']
assert sha=='84d76d767932cacdd0b038b80693589b70614864dc50eca1db51bf3ae25989df'
focused='--focused' in sys.argv
dest=S/('episode-13-english-ctc-focused.en.json' if focused else 'episode-13-english-ctc-checks.en.json')
if dest.exists():
 old=json.loads(dest.read_text())
 if old.get('complete') and old.get('audioSha256')==sha:
  print('Complete native-English evidence already preserved; no recomputation.');raise SystemExit(0)
audio=Path(os.environ.get('VEDATOR_EP13_AUDIO','/tmp/vedator-ep13-audio'))/'episode-13.mp3'
spec=importlib.util.spec_from_file_location('ref',R/'tools/download-caption-reference.py');ref=importlib.util.module_from_spec(spec);spec.loader.exec_module(ref)
ref.download(d['source']['audio'],audio,d['source']['audioBytes'],sha)
assert hashlib.sha256(audio.read_bytes()).hexdigest()==sha
name='facebook/wav2vec2-base-960h';torch.set_num_threads(4)
p=Wav2Vec2Processor.from_pretrained(name);m=Wav2Vec2ForCTC.from_pretrained(name);m.eval()
v=p.tokenizer.get_vocab();inv={i:c for c,i in v.items()};blank=p.tokenizer.pad_token_id;sep=p.tokenizer.word_delimiter_token
out={'episode':13,'model':name,'audioSha256':sha,'humanListeningVerified':False,'primarySlovakAlignmentReplaced':False,'status':'actual-secondary-English-evidence-not-release-approval','complete':False,'passages':[]}
windows=[(782,791,'FACT OF THE YEAR'),(1137,1146,'WEAK FORCE'),(1327,1337,'LAZY SUN'),(1773,1781,'THE PLACE TO BE')]
if focused:
 out['purpose']='Tight quote windows selected from archived unforced character paths, preventing a short forced target from borrowing phonemes from unrelated neighboring Slovak speech. A forced result alone never establishes the words.'
 out['broadEvidenceSha256']=hashlib.sha256((S/'episode-13-english-ctc-checks.en.json').read_bytes()).hexdigest()
 windows=[(785.85,787.05,'FACT OF THE YEAR'),(1142.55,1143.35,'WEAK FORCE'),(1330.65,1331.4,'LAZY SUN'),(1775.8,1776.55,'THE PLACE TO BE')]
for a,b,target in windows:
 raw=subprocess.check_output(['ffmpeg','-v','error','-ss',str(a),'-to',str(b),'-i',str(audio),'-f','f32le','-ac','1','-ar','16000','-'])
 wave=np.frombuffer(raw,dtype=np.float32).copy();inp=p(wave,sampling_rate=16000,return_tensors='pt',padding=True)
 with torch.inference_mode():y=m(**inp).logits.log_softmax(-1)
 ratio=len(wave)/16000/y.shape[1];ids=y.argmax(-1)[0].tolist();chars=[];previous=blank
 for t,token in enumerate(ids):
  if token!=blank:
   score=float(y[0,t,token].exp())
   if token==previous and chars:
    c=chars[-1];c['end']=round(a+(t+1)*ratio,3);c['frames']+=1;c['sum']+=score
   else:chars.append({'char':inv[token],'start':round(a+t*ratio,3),'end':round(a+(t+1)*ratio,3),'frames':1,'sum':score})
  previous=token
 for c in chars:c['score']=round(c.pop('sum')/c.pop('frames'),4)
 phones=[c for c in target.replace(' ',sep) if c in v and v[c]!=blank]
 path,scores=torchaudio.functional.forced_align(y,torch.tensor([[v[c] for c in phones]],dtype=torch.int32),blank=blank)
 spans=torchaudio.functional.merge_tokens(path[0],scores[0].exp(),blank=blank);assert len(spans)==len(phones)
 trace=[{'char':c,'start':round(a+s.start*ratio,3),'end':round(a+s.end*ratio,3),'score':round(float(s.score),4)} for c,s in zip(phones,spans)]
 speech=[c for c in trace if c['char']!=sep]
 item={'start':a,'end':b,'unforcedText':p.batch_decode(y.argmax(-1))[0],'unforcedCharacters':chars,'forcedHypothesis':target,'automaticallySelected':False,'meanCharacterScore':round(sum(c['score'] for c in speech)/len(speech),4),'forcedCharacters':trace}
 out['passages'].append(item);dest.write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
 print(json.dumps({k:z for k,z in item.items() if k not in ('unforcedCharacters','forcedCharacters')},ensure_ascii=False),flush=True)
out['complete']=True;dest.write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
