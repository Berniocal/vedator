"""Unforced original-audio CTC evidence and explicit disputed-phrase comparisons.
This never edits subtitles, selects a preferred alternative or approves publication.
"""
import hashlib,importlib.util,json,os,subprocess
from pathlib import Path
import numpy as np,torch,torchaudio
from transformers import Wav2Vec2Processor,Wav2Vec2ForCTC
R=Path(__file__).resolve().parent.parent;S=R/'captions/source'
d=json.loads((S/'episode-13-draft.sk.json').read_text());SHA='84d76d767932cacdd0b038b80693589b70614864dc50eca1db51bf3ae25989df'
assert d['source']['audioSha256']==SHA
audio=Path(os.environ.get('VEDATOR_EP13_AUDIO','/tmp/vedator-ep13-audio'))/'episode-13.mp3'
spec=importlib.util.spec_from_file_location('reference',R/'tools/download-caption-reference.py');ref=importlib.util.module_from_spec(spec);spec.loader.exec_module(ref)
ref.download(d['source']['audio'],audio,70489725,SHA)
assert hashlib.sha256(audio.read_bytes()).hexdigest()==SHA
torch.set_num_threads(4);name='comodoro/wav2vec2-xls-r-300m-sk-cv8'
p=Wav2Vec2Processor.from_pretrained(name);m=Wav2Vec2ForCTC.from_pretrained(name);m.eval()
v=p.tokenizer.get_vocab();inv={i:c for c,i in v.items()};blank=p.tokenizer.pad_token_id;sep=p.tokenizer.word_delimiter_token
pcm=subprocess.check_output(['ffmpeg','-v','error','-i',str(audio),'-f','f32le','-ac','1','-ar','16000','-'])
wave=np.frombuffer(pcm,dtype=np.float32).copy();duration=len(wave)/16000
windows=[(1330.1, 1333.6, 'Final focused boundary/overlap/uncertain speech check'), (1508.65, 1509.65, 'Final focused boundary/overlap/uncertain speech check'), (1561.4, 1564, 'Final focused boundary/overlap/uncertain speech check'), (1651.8, 1655, 'Final focused boundary/overlap/uncertain speech check'), (2065.8, 2068.8, 'Final focused boundary/overlap/uncertain speech check'), (2082.4, 2083.5, 'Final focused boundary/overlap/uncertain speech check'), (550.8, 553.4, 'Final focused boundary/overlap/uncertain speech check'), (960, 962.2, 'Final focused boundary/overlap/uncertain speech check')]
alternatives=[(1330.1, 1333.6, ['lejzi san áno', 'lejzi san a'], 'Title and uncertain quiet reply; do not force absent n/o.'), (1508.65, 1509.65, ['áno', 'ano', 'ónu'], 'Evidence-bounded short acknowledgement: inspect vowel onset, never use a window-edge zero score as an onset.'), (1561.4, 1564, ['Slnko brutálne narastie', 'áno budú expandovať', 'Slnko brutálne narastie áno budú expandovať'], 'Two independently recognized overlapping speakers: preserve separate paths on the same original audio.'), (1651.8, 1655, ['to je úplne to najužšie jadro', 'jedná sa o veľmi malý objekt'], 'Test the disputed aside against the established louder turn; hypotheses are not auto-selected.'), (2065.8, 2068.8, ['v podstate z tých istých', 'kebyže sa podarilo', 'v podstate z tých istých kebyže sa podarilo'], 'Interrupted/overlapping prefix versus following turn.'), (2082.4, 2083.5, ['mhm', 'hm', 'hmm'], 'Possible brief nasal acknowledgement: actual free phones and independent ASR required.'), (550.8, 553.4, ['na to ponaučenie stojí také', 'no to ponaučenie z toho je také', 'no a to ponaučenie z toho je také', 'no to ponaučenie je také'], 'Resolve internal function words; whole-cue mean must not conceal unsupported insertions.'), (960, 962.2, ['no čiže ono určite je také', 'no čiže onočenie také'], 'Resolve strongly reduced phrase rather than infer grammar.')]
windows += [(2088.1,2089.6,'Possibility qualifier before closing'),(2089.6,2092.6,'Difficulty-statement repair/echo and affirmative')]
alternatives += [(2088.1,2089.6,['možno áno','ale áno','áno'],'Preserve actual possibility qualifier; inspect all original phones instead of forcing an onset from preceding speech.'),(2089.6,2092.6,['ťažko povedať ťažko povedať áno','ťažko to nechávať ťažko povedať áno','ťažko nechať ťažko povedať áno'],'Resolve actual first difficulty phrase versus own repair/second turn; no duplicated words inferred merely from context.')]
prior_path=S/'episode-13-final-ctc-checks.sk.json'
prior=json.loads(prior_path.read_text()) if prior_path.exists() else {}
assert not prior or (prior['audioSha256']==SHA and prior['model']==name)
cache={(round(x['start'],3),round(x['end'],3)):x for x in prior.get('passages',[])}
out={'episode':13,'model':name,'audioSha256':SHA,'forcedTranscript':False,'humanListeningVerified':False,'status':'actual-acoustic-evidence-not-editorial-approval','complete':False,'passages':[],'comparisons':[]}
dest=S/'episode-13-final-ctc-checks.sk.json'
def save():dest.write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
def infer(a,b):
 a=max(0,a);b=min(duration,b)
 inputs=p(wave[int(a*16000):int(b*16000)],sampling_rate=16000,return_tensors='pt',padding=True)
 with torch.inference_mode():y=m(**inputs).logits.log_softmax(-1)
 return a,b,y
for a,b,reason in windows:
 key=(round(max(0,a),3),round(min(duration,b),3))
 if key in cache:
  out['passages'].append(cache[key]);save();print('Reused exact acoustic window',key,flush=True);continue
 a,b,y=infer(a,b);ids=y.argmax(-1)[0].tolist();probs=y[0].exp();ratio=(b-a)/len(ids);chars=[];previous=blank
 for t,token in enumerate(ids):
  if token!=blank:
   score=float(probs[t,token])
   if token==previous and chars:
    ch=chars[-1];ch['end']=round(a+(t+1)*ratio,3);ch['frames']+=1;ch['scoreSum']+=score
   else:chars.append({'char':inv[token],'token':token,'start':round(a+t*ratio,3),'end':round(a+(t+1)*ratio,3),'frames':1,'scoreSum':score})
  previous=token
 for ch in chars:ch['score']=round(ch.pop('scoreSum')/ch.pop('frames'),4)
 item={'start':round(a,3),'end':round(b,3),'reason':reason,'text':p.batch_decode(y.argmax(-1))[0],'characters':chars}
 out['passages'].append(item);save();print(json.dumps({k:z for k,z in item.items() if k!='characters'},ensure_ascii=False),flush=True)
for a,b,targets,reason in alternatives:
 cached=next((x for x in prior.get('comparisons',[]) if x['start']==a and x['end']==b),None)
 if cached:
  out['comparisons'].append(cached);save();print('Reused exact previous comparison',a,b,flush=True);continue
 a,b,y=infer(a,b);ratio=(b-a)/y.shape[1];rows=[]
 for target in targets:
  # Preserve diacritics in actual comparisons; supplied plain strings are
  # expanded below only by their explicit ordinary Slovak orthography.
  target=target.replace('fixne','fixné').replace('cize','čiže').replace('tridsat','tridsať').replace('tisic','tisíc').replace('milionu','miliónu').replace('zemeguli','zemegulí').replace('biely','biely').replace('hovorim','hovorím').replace('ziaden','žiaden').replace('este','ešte').replace('pozname','poznáme').replace('vela','veľa').replace('vidime','vidíme').replace('dost','dosť').replace('miliony','milióny').replace('su to','sú to').replace('stupnov','stupňov').replace('korone','koróne')
  chars=[c for c in target.lower().replace(' ',sep) if c in v and v[c]!=blank]
  ids=torch.tensor([[v[c] for c in chars]],dtype=torch.int32)
  try:
   path,scores=torchaudio.functional.forced_align(y,ids,blank=blank)
   spans=torchaudio.functional.merge_tokens(path[0],scores[0].exp(),blank=blank)
   assert len(spans)==len(chars)
   trace=[{'char':c,'start':round(a+s.start*ratio,3),'end':round(a+s.end*ratio,3),'score':round(float(s.score),4)} for c,s in zip(chars,spans)]
   phones=[z for z in trace if z['char']!=sep]
   rows.append({'target':target,'meanCharacterScore':round(sum(z['score'] for z in phones)/len(phones),4),'characters':trace})
  except Exception as e:rows.append({'target':target,'error':str(e)})
 out['comparisons'].append({'start':a,'end':b,'reason':reason,'forcedTranscript':True,'automaticallySelected':False,'variants':rows});save()
 print(json.dumps({'comparison':[a,b],'variants':[{k:z for k,z in r.items() if k!='characters'} for r in rows]},ensure_ascii=False),flush=True)
out['complete']=True;save()
