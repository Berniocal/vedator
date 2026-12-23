import subprocess,numpy as np,json,hashlib
from pathlib import Path
import os,importlib.util
R=Path(__file__).resolve().parent.parent;S=R/'captions/source';P=Path(os.environ.get('VEDATOR_EP14_COMPARISON_AUDIO','/tmp/vedator-ep14-comparison'));P.mkdir(parents=True,exist_ok=True)
identity=json.loads((S/'episode-14-source-identity.json').read_text());spec=importlib.util.spec_from_file_location('reference',R/'tools/download-caption-reference.py');reference=importlib.util.module_from_spec(spec);spec.loader.exec_module(reference)
sources={'original-catalog':{'url':identity['catalogAudioBeforeMigration'],'bytes':58926278,'sha256':identity['catalogAudioBeforeMigrationSha256']},'current-rss':{'url':identity['audio'],'bytes':identity['audioBytes'],'sha256':identity['audioSha256']}}
for label,item in sources.items():reference.download(item['url'],P/(label+'.mp3'),item['bytes'],item['sha256'])
waves=[]
for name in ['original-catalog','current-rss']:
 raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(P/(name+'.mp3')),'-f','f32le','-ac','1','-ar','16000','-']);waves.append(np.frombuffer(raw,dtype=np.float32));print(name,len(waves[-1])/16000,flush=True)
a,b=waves;n=min(len(a),len(b));corr=float(np.dot(a[:n],b[:n])/(np.linalg.norm(a[:n])*np.linalg.norm(b[:n])));anchors=[]
for t in [8,30,180,360,540,720,900,1080,1260,1440,1620,1770]:
 x=a[int(t*16000):int((t+12)*16000)].astype(float);y=b[int(t*16000):int((t+12)*16000)].astype(float);k=min(len(x),len(y));x=x[:k]-x[:k].mean();y=y[:k]-y[:k].mean();window=np.hanning(k);x*=window;y*=window;z=1<<(2*k-1).bit_length();c=np.fft.irfft(np.fft.rfft(x,z)*np.conj(np.fft.rfft(y,z)),z);lags=np.arange(-8000,8001);lag=int(lags[np.argmax(c[lags%z])]);zero=float(np.dot(x,y)/(np.linalg.norm(x)*np.linalg.norm(y)));anchors.append({'start':t,'end':t+12,'measuredLagSamplesAt16k':lag,'measuredLagSeconds':lag/16000,'zeroLagCorrelation':round(zero,7)})
out={'episode':14,'status':'actual-decoded-PCM-host-migration-comparison-not-editorial-or-YouTube-approval','sourceIdentities':sources,'sampleRate':16000,'durations':[len(w)/16000 for w in waves],'globalZeroLagCorrelation':corr,'anchors':anchors,'humanListeningVerified':False,'youtubeAudioCompared':False};(S/'episode-14-host-audio-comparison.json').write_text(json.dumps(out,indent=2));print(json.dumps(out))
