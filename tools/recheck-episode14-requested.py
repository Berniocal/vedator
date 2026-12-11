"""Independent large-v3 checks on authenticated requested windows; no subtitle approval."""
import hashlib,importlib.util,json,os
from pathlib import Path
from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio
R=Path(__file__).resolve().parent.parent;S=R/'captions/source';identity=json.loads((S/'episode-14-source-identity.json').read_text());request=json.loads((S/'episode-14-review-windows.json').read_text());assert request['audioSha256']==identity['audioSha256'];pass_id=request['passId'];assert isinstance(pass_id,int) and pass_id>0
file=Path(os.environ.get('VEDATOR_EP14_AUDIO','/tmp/vedator-ep14-audio'))/'episode-14.mp3';spec=importlib.util.spec_from_file_location('reference',R/'tools/download-caption-reference.py');ref=importlib.util.module_from_spec(spec);spec.loader.exec_module(ref);ref.download(identity['audio'],file,identity['audioBytes'],identity['audioSha256'])
wave=decode_audio(str(file),sampling_rate=16000);duration=len(wave)/16000;windows=[(max(0,float(a)),min(duration,float(b))) for a,b in request['windows']];assert all(a<b for a,b in windows)
outfile=S/f'episode-14-followup-{pass_id}-checks.sk.json';prior=json.loads(outfile.read_text()) if outfile.exists() else {}
assert not prior or(prior['audioSha256']==identity['audioSha256'] and prior['model']=='large-v3' and prior['vadFilter'] is False)
if prior.get('complete'):assert [(p['start'],p['end']) for p in prior['passages']]==windows,'Use a new pass ID for different requested windows'
cache={}
for path in S.glob('episode-14-*checks.sk.json'):
 e=json.loads(path.read_text())
 if e.get('model')=='large-v3' and e.get('vadFilter') is False and e.get('audioSha256')==identity['audioSha256']:cache.update({(p['start'],p['end']):p for p in e.get('passages',[])})
model=None;out=[]
for a,b in windows:
 if (a,b) in cache:result=cache[a,b]
 else:
  if model is None:model=WhisperModel('large-v3',device='cpu',compute_type='int8',cpu_threads=4)
  segments,_=model.transcribe(wave[int(a*16000):int(b*16000)],language='sk',beam_size=5,temperature=0,word_timestamps=True,vad_filter=False,condition_on_previous_text=False)
  result={'start':a,'end':b,'reason':'explicit-original-audio-review','segments':[{'start':round(a+s.start,3),'end':round(a+s.end,3),'text':s.text.strip(),'words':[{'start':round(a+w.start,3),'end':round(a+w.end,3),'text':w.word.strip(),'confidence':round(w.probability,4)} for w in s.words or []]} for s in segments]}
 out.append(result);outfile.write_text(json.dumps({'episode':14,'model':'large-v3','vadFilter':False,'conditionOnPreviousText':False,'audioSha256':identity['audioSha256'],'complete':len(out)==len(windows),'plannedWindowCount':len(windows),'passages':out},ensure_ascii=False,indent=2)+'\n');print(json.dumps(result,ensure_ascii=False),flush=True)
