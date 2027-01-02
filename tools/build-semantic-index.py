#!/usr/bin/env python3
"""Precompute Vedátor E5 q8 passage embeddings; source is deployed public catalog only."""
import argparse, hashlib, json, os, re, sqlite3, time, urllib.request
from pathlib import Path
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
MODEL='Xenova/multilingual-e5-small'
REV='761b726dd34fb83930e26aab4e9ac3899aa1fa78'
DIM=384

def clean(s):
 return ' '.join(str(s or '').split())
def short(s):
 return re.split(r'Podcast vzniká\s+(?:v|ve)\s+spolupráci\s+(?:so|se)\s+SME',clean(s),flags=re.I)[0].strip()
def pack(a,b):
 return {'cs':clean(a),'sk':clean(b or a)}
def read(root):
 data=json.loads((root/'content-v2.json').read_text());eps={e['number']:e for e in data['episodes'] if e.get('enclosure') or e.get('audioFile')};rows=[]
 def add(id,k,e,order,seconds,cs,sk):
  if e not in eps:return
  if not cs['title'] and not sk['title']:return
  if not cs['points'] and not sk['points'] and k!='episode':return
  rows.append(dict(id=id,type=k,episode=e,order=order,seconds=max(0,seconds),cs=cs,sk=sk))
 def copy(v):return {'title':clean(v.get('title')),'points':[clean(p) for p in v.get('points',[]) if clean(p)]}
 for e,d in eps.items():
  a=d.get('i18n',{}).get('cs',d);b=d.get('i18n',{}).get('sk',d)
  add(f'e:{e}','episode',e,0,0,copy({'title':a.get('title'),'points':[short(a.get('description'))]}),copy({'title':b.get('title'),'points':[short(b.get('description'))]}))
 for q in data.get('questions',[]):
  a=q.get('i18n',{}).get('cs',q);b=q.get('i18n',{}).get('sk',q);e=q['episode'];i=q['order'];add(f'q:{e}:{i}','question',e,i,q.get('seconds',0) or 0,copy(a),copy(b))
 for e,l in data.get('nonquestions',{}).get('episodes',{}).items():
  e=int(e);a=l.get('cs',[]);b=l.get('sk',[])
  for i in range(max(len(a),len(b))):
   x=a[i] if i<len(a) else b[i];y=b[i] if i<len(b) else a[i];add(f'n:{e}:{i}','nonquestion',e,i,x.get('seconds',y.get('seconds',0)) or 0,copy(x),copy(y))
 caption_count=0
 for e,d in eps.items():
  f=d.get('captionFile','');
  if not re.fullmatch(r'captions/episode-\d+\.json',f):continue
  cap=json.loads((root/f).read_text()); assert cap['episode']==e,(f,e);caption_count+=1
  a=[];b=[];start=None;end=0;i=0
  def emit():
   nonlocal a,b,start,i
   if not a or start is None:return
   title=d.get('i18n',{}).get('cs',d).get('title');title2=d.get('i18n',{}).get('sk',d).get('title')
   add(f'c:{e}:{i}','caption',e,i,start,copy({'title':title,'points':[' '.join(a)]}),copy({'title':title2,'points':[' '.join(b)]}));a=[];b=[];start=None;i+=1
  for cue in cap.get('cues',[]):
   t=cue.get('text',{});cs=clean(t.get('cs'));sk=clean(t.get('sk'));at=float(cue.get('start',0))
   if not cs and not sk:continue
   if start is not None and (at-start>=44 or at-end>12 or sum(map(len,a))+len(cs)>760):emit()
   if start is None:start=at
   a.append(cs or sk);b.append(sk or cs);end=float(cue.get('end',at))
  emit()
 return rows,caption_count

def encoded(row):
 c=row['cs']; x=' '.join(c['points']); return 'passage: '+(x if row['type']=='caption' else c['title']+'. '+x)
def fetch_model(root):
 root.mkdir(parents=True,exist_ok=True)
 for name in ['tokenizer.json','onnx/model_quantized.onnx']:
  file=root/Path(name).name
  if not file.exists():
   tmp=file.with_suffix('.tmp');urllib.request.urlretrieve(f'https://huggingface.co/{MODEL}/resolve/{REV}/{name}',tmp);tmp.replace(file)
 return root

def load_model(root):
 t=Tokenizer.from_file(str(root/'tokenizer.json'));t.enable_truncation(max_length=256);t.enable_padding(pad_id=1,pad_token='<pad>');s=ort.SessionOptions();s.intra_op_num_threads=min(4,os.cpu_count() or 2);s.inter_op_num_threads=1;m=ort.InferenceSession(str(root/'model_quantized.onnx'),sess_options=s,providers=['CPUExecutionProvider']);return t,m

def encode(t,m,strings):
 es=t.encode_batch(strings);ids=np.asarray([e.ids for e in es],np.int64);mask=np.asarray([e.attention_mask for e in es],np.int64)
 inputs={'input_ids':ids,'attention_mask':mask};
 if any(i.name=='token_type_ids' for i in m.get_inputs()):inputs['token_type_ids']=np.zeros_like(ids)
 out=m.run(None,inputs)[0];pooled=(out*mask[:,:,None]).sum(1)/mask.sum(1)[:,None];pooled/=np.maximum(np.linalg.norm(pooled,axis=1,keepdims=True),1e-8);return pooled

def main():
 p=argparse.ArgumentParser();p.add_argument('--root',default='.');p.add_argument('--cache',default='.semantic-cache');p.add_argument('--limit',type=int);a=p.parse_args();root=Path(a.root);cache=Path(a.cache);rows,n=read(root);print('rows',len(rows),'caption episodes',n,flush=True)
 if a.limit:rows=rows[:a.limit]
 model=fetch_model(cache/'model');db=sqlite3.connect(cache/'vectors.sqlite');db.execute('create table if not exists vectors (key text primary key, embedding blob not null)');t,m=load_model(model);strings=[encoded(r) for r in rows];keys=[hashlib.sha256((REV+'\0max256\0'+s).encode()).hexdigest() for s in strings];vectors=[None]*len(keys);pending=[]
 for i,k in enumerate(keys):
  found=db.execute('select embedding from vectors where key=?',(k,)).fetchone()
  if found and len(found[0])==DIM:vectors[i]=found[0]
  else:pending.append(i)
 print('uncached',len(pending),flush=True);start=time.monotonic()
 # Sort by passage length to minimize padding cost.
 pending.sort(key=lambda i:len(strings[i]));BATCH=12
 for offset in range(0,len(pending),BATCH):
  batch=pending[offset:offset+BATCH];v=encode(t,m,[strings[i] for i in batch]);q=np.clip(np.rint(v*256),-127,127).astype(np.int8)
  for i,vec in zip(batch,q):
   val=vec.tobytes();vectors[i]=val;db.execute('insert or replace into vectors values (?,?)',(keys[i],val))
  if offset%120==0:db.commit();print(offset+len(batch),'/',len(pending),'seconds',round(time.monotonic()-start,1),flush=True)
 db.commit();out=root/'semantic';out.mkdir(exist_ok=True);binary=b''.join(vectors);meta=json.dumps(rows,ensure_ascii=False,separators=(',',':')).encode();vh=hashlib.sha256(binary).hexdigest()[:16];mh=hashlib.sha256(meta).hexdigest()[:16]
 (out/f'vectors-{vh}.bin').write_bytes(binary);(out/f'rows-{mh}.json').write_bytes(meta);manifest=dict(version=1,model=MODEL,revision=REV,dimension=DIM,count=len(rows),captionEpisodes=n,catalogGeneratedAt=json.loads((root/'content-v2.json').read_text()).get('generatedAt',''),coverage={k:sum(r['type']==k for r in rows) for k in ['episode','question','nonquestion','caption']},vectors=f'vectors-{vh}.bin',rows=f'rows-{mh}.json',catalogSHA256=hashlib.sha256((root/'content-v2.json').read_bytes()).hexdigest());(out/'manifest.json').write_text(json.dumps(manifest));print(manifest,flush=True)
if __name__=='__main__':main()
