"""Original-audio unforced CTC and explicitly requested target comparisons; never caption approval."""
import hashlib,importlib.util,json,os,subprocess
from pathlib import Path
import numpy as np,torch,torchaudio
from transformers import Wav2Vec2Processor,Wav2Vec2ForCTC
R=Path(__file__).resolve().parent.parent;S=R/'captions/source';identity=json.loads((S/'episode-14-source-identity.json').read_text());SHA=identity['audioSha256'];name='comodoro/wav2vec2-xls-r-300m-sk-cv8'
audio=Path(os.environ.get('VEDATOR_EP14_AUDIO','/tmp/vedator-ep14-audio'))/'episode-14.mp3'
spec=importlib.util.spec_from_file_location('reference',R/'tools/download-caption-reference.py');ref=importlib.util.module_from_spec(spec);spec.loader.exec_module(ref);ref.download(identity['audio'],audio,identity['audioBytes'],SHA)
assert hashlib.sha256(audio.read_bytes()).hexdigest()==SHA
request=json.loads((S/'episode-14-ctc-review-windows.json').read_text());assert request['audioSha256']==SHA
pcm=subprocess.check_output(['ffmpeg','-v','error','-i',str(audio),'-f','f32le','-ac','1','-ar','16000','-']);wave=np.frombuffer(pcm,dtype=np.float32).copy();duration=len(wave)/16000
torch.set_num_threads(4);p=Wav2Vec2Processor.from_pretrained(name);m=Wav2Vec2ForCTC.from_pretrained(name);m.eval();v=p.tokenizer.get_vocab();inv={i:c for c,i in v.items()};blank=p.tokenizer.pad_token_id;sep=p.tokenizer.word_delimiter_token
file=S/'episode-14-neutral-ctc-checks.sk.json';prior=json.loads(file.read_text()) if file.exists() else {};assert not prior or(prior['audioSha256']==SHA and prior['model']==name)
cache={(x['start'],x['end']):x for x in prior.get('passages',[])};out={'episode':14,'model':name,'audioSha256':SHA,'forcedTranscript':False,'humanListeningVerified':False,'status':'actual-acoustic-evidence-not-editorial-approval','complete':False,'passages':[],'comparisons':[]}
def save():file.write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
def infer(a,b):
 a=max(0,float(a));b=min(duration,float(b));assert a<b
 x=p(wave[int(a*16000):int(b*16000)],sampling_rate=16000,return_tensors='pt',padding=True)
 with torch.inference_mode():y=m(**x).logits.log_softmax(-1)
 return a,b,y
for a,b,reason in request['windows']:
 key=(round(max(0,a),3),round(min(duration,b),3))
 if key in cache:out['passages'].append(cache[key]);save();continue
 a,b,y=infer(a,b);ids=y.argmax(-1)[0].tolist();probs=y[0].exp();ratio=(b-a)/len(ids);chars=[];previous=blank
 for t,token in enumerate(ids):
  if token!=blank:
   score=float(probs[t,token])
   if token==previous and chars:ch=chars[-1];ch['end']=round(a+(t+1)*ratio,3);ch['frames']+=1;ch['scoreSum']+=score
   else:chars.append({'char':inv[token],'token':token,'start':round(a+t*ratio,3),'end':round(a+(t+1)*ratio,3),'frames':1,'scoreSum':score})
  previous=token
 for ch in chars:ch['score']=round(ch.pop('scoreSum')/ch.pop('frames'),4)
 item={'start':round(a,3),'end':round(b,3),'reason':reason,'text':p.batch_decode(y.argmax(-1))[0],'characters':chars};out['passages'].append(item);save();print(json.dumps({k:z for k,z in item.items() if k!='characters'},ensure_ascii=False),flush=True)
for a,b,targets,reason in request.get('alternatives',[]):
 a=max(0,float(a));b=min(duration,float(b));old=next((x for x in prior.get('comparisons',[]) if x['start']==a and x['end']==b and [v['target'] for v in x['variants']]==targets),None)
 if old:out['comparisons'].append(old);save();continue
 a,b,y=infer(a,b);ratio=(b-a)/y.shape[1];rows=[]
 for target in targets:
  chars=[c for c in target.lower().replace(' ',sep) if c in v and v[c]!=blank];assert chars
  try:
   path,scores=torchaudio.functional.forced_align(y,torch.tensor([[v[c] for c in chars]],dtype=torch.int32),blank=blank);spans=torchaudio.functional.merge_tokens(path[0],scores[0].exp(),blank=blank);assert len(spans)==len(chars)
   trace=[{'char':c,'start':round(a+s.start*ratio,3),'end':round(a+s.end*ratio,3),'score':round(float(s.score),4)} for c,s in zip(chars,spans)];phones=[z for z in trace if z['char']!=sep];rows.append({'target':target,'meanCharacterScore':round(sum(z['score'] for z in phones)/len(phones),4),'characters':trace})
  except Exception as e:rows.append({'target':target,'error':str(e)})
 out['comparisons'].append({'start':a,'end':b,'reason':reason,'forcedTranscript':True,'automaticallySelected':False,'variants':rows});save()
out['complete']=True;save()
