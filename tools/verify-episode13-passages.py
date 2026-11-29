import json,subprocess,sys
from pathlib import Path
import os
import importlib.util
from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio
from faster_whisper.vad import VadOptions,get_speech_timestamps
root=Path(__file__).resolve().parent.parent
draft=json.loads((root/"captions/source/episode-13-draft.sk.json").read_text())
file=Path(os.environ.get("VEDATOR_EP13_AUDIO","/tmp/vedator-ep13-audio"))/"episode-13.mp3"
spec=importlib.util.spec_from_file_location("caption_reference",root/"tools/download-caption-reference.py")
reference=importlib.util.module_from_spec(spec);spec.loader.exec_module(reference)
reference.download(draft["source"]["audio"],file,draft["source"]["audioBytes"],draft["source"]["audioSha256"])
import hashlib
assert hashlib.sha256(file.read_bytes()).hexdigest()==draft["source"]["audioSha256"]
wave=decode_audio(str(file),sampling_rate=16000)
speech=get_speech_timestamps(wave,VadOptions(min_silence_duration_ms=180,speech_pad_ms=0))
speech=[(s["start"]/16000,s["end"]/16000) for s in speech]
words=draft["words"];candidates=[]
for left,right in zip(words,words[1:]):
    a,b=left["end"],right["start"]
    if 1.4<b-a<16:
        covered=sum(max(0,min(b,y)-max(a,x)) for x,y in speech)
        if covered>.7:candidates.append({"start":max(0,a-1),"end":b+1,"reason":"speech-in-ASR-gap","priority":covered})
gaps=sorted(candidates,key=lambda c:c["priority"],reverse=True)[:12]
low=sorted((w for w in words if w["confidence"]<.5),key=lambda w:w["confidence"])[:12]
windows=gaps+[{"start":max(0,w["start"]-2),"end":w["end"]+2,"reason":"low-ASR-confidence","priority":1-w["confidence"]} for w in low]
# Include representative checks across the timeline; never override ASR/VAD candidates.
duration=len(wave)/16000
windows += [{"start":max(0,duration*f-5),"end":min(duration,duration*f+7),"reason":"timeline-sample","priority":.8}
            for f in (.02,.25,.5,.75,.98)]
# Optional later editorial verification windows without hard-coded prior-episode timestamps.
review_file=root/"captions/source/episode-13-review-windows.json"
if "--editorial-review" in sys.argv:
    assert review_file.is_file(), f"Missing edited review windows: {review_file}"
    windows=[{"start":float(a),"end":float(b),"reason":"editorial-review","priority":1}
             for a,b in json.loads(review_file.read_text(encoding="utf-8"))["windows"]]
windows.sort(key=lambda c:c["start"]);merged=[]
for w in windows:
    if merged and w["start"]<merged[-1]["end"] and max(w["end"],merged[-1]["end"])-merged[-1]["start"]<35:
        merged[-1]["end"]=max(w["end"],merged[-1]["end"]);merged[-1]["reason"]+=";"+w["reason"]
    else:merged.append(dict(w))
print("Cross-check windows:",json.dumps(merged),flush=True)
request=json.loads(review_file.read_text()) if "--editorial-review" in sys.argv else None
if request:
    assert isinstance(request.get("passId"),int) and request["passId"]>0
    outfile=root/f'captions/source/episode-13-followup-{request["passId"]}-checks.sk.json'
else:outfile=root/"captions/source/episode-13-extra-checks.sk.json"
prior=json.loads(outfile.read_text()) if outfile.exists() else {}
assert not prior or (prior.get("audioSha256")==draft["source"]["audioSha256"] and prior.get("model")=="large-v3" and prior.get("vadFilter") is False)
if request and prior.get("complete"):
    assert {(p["start"],p["end"]) for p in prior["passages"]}=={(w["start"],min(len(wave)/16000,w["end"])) for w in merged}, "Completed pass has different requested windows; use a new passId."
cache={}
for evidence_file in sorted((root/"captions/source").glob("episode-13-*checks.sk.json")):
    evidence=json.loads(evidence_file.read_text())
    if evidence.get("model")=="large-v3" and evidence.get("vadFilter") is False and evidence.get("audioSha256")==draft["source"]["audioSha256"]:
        cache.update({(p["start"],p["end"]):p for p in evidence.get("passages",[])})
cache.update({(p["start"],p["end"]):p for p in prior.get("passages",[])})
model=None;out=[]
for window in merged:
    a,b=window["start"],min(len(wave)/16000,window["end"])
    if (a,b) in cache:result=cache[a,b]
    else:
        if model is None:model=WhisperModel("large-v3",device="cpu",compute_type="int8",cpu_threads=4)
        segments,_=model.transcribe(wave[int(a*16000):int(b*16000)],language="sk",beam_size=5,temperature=0,
            word_timestamps=True,vad_filter=False,condition_on_previous_text=False)
        result={**window,"end":b,"segments":[{"start":round(a+s.start,3),"end":round(a+s.end,3),"text":s.text.strip(),"words":[{"start":round(a+w.start,3),"end":round(a+w.end,3),"text":w.word.strip(),"confidence":round(w.probability,4)} for w in s.words or []]} for s in segments]}
    out.append(result);print(json.dumps(result,ensure_ascii=False),flush=True)
    outfile.write_text(json.dumps({"episode":13,"model":"large-v3","vadFilter":False,"conditionOnPreviousText":False,"audioSha256":draft["source"]["audioSha256"],"complete":len(out)==len(merged),"plannedWindowCount":len(merged),"passages":out},ensure_ascii=False,indent=2)+"\n")
