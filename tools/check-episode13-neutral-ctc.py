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
windows=[(10,19,'prelude and possible omitted short phrase'),(174,187,'Aristarchus phonetic name'),(288,298,'pomery versus polomery'),(414,432,'geometry wording and 150 tisic'),(542,556,'torn-arm humorous reply'),(598,612,'motion-to-mass restart and possible acknowledgements'),(618,645,'mass-number self-corrections'),(704,720,'honey density and tea joke'),(782,791,'independently recovered English Fact of the year'),(1323,1368,'article title, compost comparison, corrections and smelly joke'),(1499,1510,'disc matter and rotation interruption'),(1535,1547,'death joke'),(1643,1660,'spoken white-dwarf size'),(1712,1726,'critical no/nehovorim negation'),(1771,1781,'English place to be and following response'),(1826,1840,'photosphere calm aside'),(1899,1914,'surface temperature summary'),(2024,2035.5,'heat rises upwards wording'),(2053,2084,'magnetohydrodynamics and qualifying restart'),(2090,2100,'closing Sun anticipation reply'),(2129,duration,'complete spoken tail')]
alternatives=[
 (294.0,295.9,['fixne polomery','fixne pomery'],'Compare only the disputed recognized noun; short-window length scores do not select speaker content.'),
 (629.9,635.4,['cize tristo tridsat tri tisic tretina milionu zemeguli','cize tristo tri tisic tretina milionu zemeguli','cize tretina milionu zemeguli'],'Preserve all numeric stumbles; alternative targets are hypotheses, never automatic repairs.'),
 (1717.9,1723.8,['biely trpaslik no hovorim ze este ziaden neexistuje bielych pozname vela tych vidime dost','biely trpaslik nehovorim ze este ziaden neexistuje bielych pozname vela tych vidime dost'],'Retain actual negation; compare shared contextual anchors and every disputed character.'),
 (1903.8,1912.1,['cize v jadre to boli miliony na povrchu stotisice a znova v tej korone su to miestami miliony stupnov celzia','cize v jadre to boli miliony na povrchu su to tisice a znova v tej korone su to miestami miliony stupnov celzia'],'Do not replace historical spoken number by factual expectation; inspect original phonetic path.')
]
prior_path=S/'episode-13-neutral-ctc-checks.sk.json'
prior=json.loads(prior_path.read_text()) if prior_path.exists() else {}
assert not prior or (prior['audioSha256']==SHA and prior['model']==name)
cache={(round(x['start'],3),round(x['end'],3)):x for x in prior.get('passages',[])}
windows += [(685,707,'explicit decimal pronunciations for diameter and density'),(1717.6,1721.4,'actual interrupted dwarf reply without invented prefix'),(0,35,'full prelude and introduction context'),(34,40,'vydani versus videni'),(72,88,'ancestor wording'),(939,970,'warmth response and introduction'),(998,1030,'energy missing grammatical words'),(1689,1705,'black dwarf emits versus requires light'),(1799,1813,'actual repeated millimetre and za restarts')]
alternatives += [(1717.6,1721.4,[
 'biely trpaslík ešte žiaden neexistuje bielych poznáme veľa',
 'biely trpaslík neexistuje bielych poznáme veľa',
 'biely trpaslík no hovorím že ešte žiaden neexistuje bielych poznáme veľa',
 'biely trpaslík nehovorím že ešte žiaden neexistuje bielych poznáme veľa'
],'Check actual phonemes against primary zero-duration hallucinated prefix; preserve the negative neexistuje. Scores alone do not select content.')]
out={'episode':13,'model':name,'audioSha256':SHA,'forcedTranscript':False,'humanListeningVerified':False,'status':'actual-acoustic-evidence-not-editorial-approval','complete':False,'passages':[],'comparisons':[]}
dest=S/'episode-13-neutral-ctc-checks.sk.json'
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
