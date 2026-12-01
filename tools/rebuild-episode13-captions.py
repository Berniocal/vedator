#!/usr/bin/env python3
"""Align reviewed episode 13 semantic utterances to authenticated original MP3."""
import hashlib,importlib.util,json,os,re,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent;OUT=ROOT/'captions';S=OUT/'source'
AUDIO=Path(os.environ.get('VEDATOR_EP13_AUDIO','/tmp/vedator-ep13-audio'))/'episode-13.mp3'
MODEL='comodoro/wav2vec2-xls-r-300m-sk-cv8'
SHA='84d76d767932cacdd0b038b80693589b70614864dc50eca1db51bf3ae25989df'
def read(p):return json.loads(p.read_text())
def write(p,v):p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def srt_time(t):
    ms=round(t*1000);h,ms=divmod(ms,3600000);m,ms=divmod(ms,60000);s,ms=divmod(ms,1000)
    return f'{h:02}:{m:02}:{s:02},{ms:03}'
def main():
    import numpy as np,torch,torchaudio
    from transformers import Wav2Vec2Processor,Wav2Vec2ForCTC
    torch.set_num_threads(4)
    edited=read(OUT/'episode-13.edited.json');draft=read(S/'episode-13-draft.sk.json')
    assert edited['review']['completeSlovakEditorialReview'] and edited['review']['completeCzechEditorialReview']
    assert hashlib.sha256((S/'episode-13-draft.sk.json').read_bytes()).hexdigest()==read(S/'episode-13-source-integrity.json')['transcriptSha256']
    assert draft['source']['audioSha256']==edited['source']['audioSha256']==SHA
    episode=next(e for e in read(ROOT/'content-v2.json')['episodes'] if e['number']==13)
    video=next(v for v in read(ROOT/'episode-videos.json') if v['episode']==13)
    assert episode['id']==draft['guid']==video['guid']=='vedatorskypodcast.podbean.com/ebd8a538-1441-5342-bea3-e6b515d51300'
    assert episode['enclosure']==draft['source']['audio']=='https://mcdn.podbean.com/mf/web/ngtf68/podcast_ep13.mp3'
    assert video['youtubeId']=='IQO-zk6Uo_c'
    spec=importlib.util.spec_from_file_location('reference',ROOT/'tools/download-caption-reference.py')
    ref=importlib.util.module_from_spec(spec);spec.loader.exec_module(ref)
    ref.download(episode['enclosure'],AUDIO,70489725,SHA)
    assert hashlib.sha256(AUDIO.read_bytes()).hexdigest()==SHA
    p=Wav2Vec2Processor.from_pretrained(MODEL);m=Wav2Vec2ForCTC.from_pretrained(MODEL);m.eval()
    vocab=p.tokenizer.get_vocab();blank=p.tokenizer.pad_token_id;delimiter=p.tokenizer.word_delimiter_token
    pcm=subprocess.check_output(['ffmpeg','-v','error','-i',str(AUDIO),'-f','f32le','-ac','1','-ar','16000','-'])
    wave=np.frombuffer(pcm,dtype=np.float32).copy();duration=len(wave)/16000
    prepared=edited['cues'];cursor=0
    for c in prepared:
        lo,hi=c['asrWordRange'];assert lo==cursor and hi>=lo and (hi>lo or c.get('recoveredSpeech'));cursor=hi
        assert all(t.strip() and len(t.split('\n'))<=2 and max(map(len,t.split('\n')))<=48 and len(t.replace('\n',' '))<=(96 if c.get('overlappingSpeech') else 48) for t in c['text'].values())
        assert not re.search(r'\d',c['alignmentText'])
    assert cursor==len(draft['words'])
    def align_block(indices,a,b):
        a=max(0,a);b=min(duration,b)
        chars=[];ranges=[]
        for idx in indices:
            text=prepared[idx]['alignmentText']
            part=[c for c in text.lower().replace(' ',delimiter) if c in vocab and vocab[c]!=blank]
            assert part,(idx,text)
            if chars:chars.append(delimiter)
            begin=len(chars);chars.extend(part);ranges.append((begin,len(chars)))
        ids=[vocab[c] for c in chars]
        inputs=p(wave[int(a*16000):int(b*16000)],sampling_rate=16000,return_tensors='pt',padding=True)
        with torch.inference_mode():y=m(**inputs).logits.log_softmax(-1)
        paths,scores=torchaudio.functional.forced_align(y,torch.tensor([ids],dtype=torch.int32),blank=blank)
        spans=torchaudio.functional.merge_tokens(paths[0],scores[0].exp(),blank=blank)
        assert len(spans)==len(ids),(len(spans),len(ids),indices)
        ratio=(b-a)/y.shape[1];results=[]
        for idx,(lo,hi) in zip(indices,ranges):
            pairs=list(zip(chars[lo:hi],spans[lo:hi]))
            speech=[span for ch,span in pairs if ch!=delimiter]
            start=round(a+speech[0].start*ratio,3);end=round(a+speech[-1].end*ratio,3)
            assert 0<start<end<=duration+.01,(idx,start,end)
            results.append({'cue':idx+1,'start':start,'end':end,
                'meanCharacterScore':round(sum(float(s.score) for s in speech)/len(speech),4),
                'asrStart':prepared[idx]['start'],'asrEnd':prepared[idx]['end'],
                'alignmentText':prepared[idx]['alignmentText'],
                'characters':[{'token':vocab[ch],'char':ch,'start':round(a+span.start*ratio,3),'end':round(a+span.end*ratio,3),'score':round(float(span.score),4)} for ch,span in pairs]})
        return results,p.batch_decode(y.argmax(-1))[0]
    cache_file=S/'episode-13-group-alignment.json'
    previous=read(cache_file) if cache_file.exists() else {}
    def semantic_signature(a,b,targets):
        return hashlib.sha256(json.dumps({'version':'semantic-group-v2-index-independent','model':MODEL,'audio':SHA,'start':a,'end':b,'targets':targets},ensure_ascii=False,sort_keys=True).encode()).hexdigest()
    previous_cache_sha=hashlib.sha256(cache_file.read_bytes()).hexdigest() if cache_file.exists() else None
    cache={}
    if previous.get('audioSha256')==SHA and previous.get('model')==MODEL:
        for old in previous.get('groups',[]):
            key=semantic_signature(old['windowStart'],old['windowEnd'],[r['alignmentText'] for r in old['cues']])
            cache[key]=old
    groups=[];audits=[None]*len(prepared)
    for g in edited['alignmentGroups']:
        a=max(0,g['start']-.5);b=min(duration,g['end']+.5)
        signature=semantic_signature(a,b,[prepared[i]['alignmentText'] for i in g['cues']])
        if signature in cache:
            old=cache[signature]
            rows=json.loads(json.dumps(old['cues']))
            assert len(rows)==len(g['cues'])
            for row,idx in zip(rows,g['cues']):
                assert row['alignmentText']==prepared[idx]['alignmentText']
                row['cue']=idx+1
            item={**old,**g,'windowStart':a,'windowEnd':b,'signature':signature,'cues':rows,
                'cacheProvenance':{'previousFileSha256':previous_cache_sha,'previousSignature':old['signature'],
                'rule':'Reuse only identical original-audio SHA, model, exact window and ordered acoustic targets; cue indices are labels and are relabeled after segmentation. Character times and scores are unchanged.'}}
        else:
            rows,decode=align_block(g['cues'],a,b)
            item={**g,'windowStart':a,'windowEnd':b,'signature':signature,'independentCtcDecode':decode,'cues':rows}
        for row in item['cues']:
            idx=row['cue']-1
            row['asrStart']=prepared[idx]['start'];row['asrEnd']=prepared[idx]['end']
            audits[idx]=row
        groups.append(item)
        if signature not in cache:write(cache_file,{'episode':13,'model':MODEL,'audioSha256':SHA,'status':'actual-group-character-alignment-before-boundary-review','groups':groups})
        print('GROUP',g['group'],'/',len(edited['alignmentGroups']),round(a,2),round(b,2),'lowest',min(x['meanCharacterScore'] for x in item['cues']),flush=True)
    assert all(audits)
    write(cache_file,{'episode':13,'model':MODEL,'audioSha256':SHA,'status':'actual-group-character-alignment-before-boundary-review','groups':groups})
    rechecks=[]
    for idx,c in enumerate(prepared):
        choice=c.get('boundedAlignment')
        if not choice:continue
        a,b=choice['window'];old=audits[idx]
        rows,decode=align_block([idx],a,b);audits[idx]=rows[0]
        rechecks.append({'cues':[idx+1],'window':[a,b],'previousBoundaries':[[old['start'],old['end']]],'newBoundaries':[[rows[0]['start'],rows[0]['end']]],'independentCtcDecode':decode,'boundedOriginalAudioEvidence':choice,'candidateCharacterPaths':rows,'appliedToFinal':True,'reason':choice['reason']})
    # Review isolated acknowledgements and weak inter-speaker boundaries in
    # context. This is a real new path through authenticated audio, never a
    # clamped time or a threshold exception. Source ranges stay stable.
    context_sources=[[1,1],[128,129],[223,223],[304,308],[349,349],
        [360,364],[377,380],[394,395],[409,410],[444,444],[478,480],[491,494]]
    low_indices=[i for i,row in enumerate(audits) if row['meanCharacterScore']<.45 and prepared[i]['sourceCueRange'] in context_sources]
    clusters=[]
    for i in low_indices:
        lo=max(0,i-2);hi=min(len(audits),i+3)
        if clusters and lo<=clusters[-1][1]:clusters[-1][1]=max(hi,clusters[-1][1])
        else:clusters.append([lo,hi])
    for lo,hi in clusters:
        old=audits[lo:hi]
        a=min(row['start'] for row in old)-.5;b=max(row['end'] for row in old)+.5
        rows,decode=align_block(list(range(lo,hi)),a,b)
        # Keep a wider-context candidate as evidence unless specifically accepted.
        # In particular a new context must not erase a valid adjacent acknowledgement
        # or stretch a faint reply into the next speaker merely to improve a score.
        accepted=any(prepared[i]['sourceCueRange']==[394,395] for i in range(lo,hi)) or lo==0
        selected=[i for i in range(lo,hi) if prepared[i].get('contextSelection')]
        if accepted:audits[lo:hi]=rows
        else:
            for i in selected:audits[i]=rows[i-lo]
        rechecks.append({'cues':list(range(lo+1,hi+1)),'window':[max(0,a),min(duration,b)],'previousBoundaries':[[row['start'],row['end']] for row in old],'newBoundaries':[[row['start'],row['end']] for row in rows],'independentCtcDecode':decode,'candidateCharacterPaths':rows,'appliedToFinal':accepted or bool(selected),'appliedCues':list(range(lo+1,hi+1)) if accepted else [i+1 for i in selected],'specificSelections':[prepared[i]['contextSelection'] for i in selected],'selectionReason':'Only the marked opening fragment and corrected Neexistuje question/reply context are accepted. Other wider paths remain diagnostic; their weak edges require specific final decisions, and original group paths are retained.','reason':'Explicit final low/near-low review: realign the weak utterance with neighboring complete utterances on one original-audio Slovak CTC path. Short isolated acknowledgement windows and zero-duration ASR prefixes must not steal adjacent phonemes. No hand-set boundaries or score suppression.'})
    # Align connected overlap clusters with neighboring full utterances.
    # Pair-only windows can steal each other's edge phonemes and oscillate.
    touched=[]
    for attempt in range(8):
        bad=[i for i in range(1,len(audits)) if audits[i]['start']<audits[i-1]['end']]
        if not bad:break
        clusters=[]
        for i in bad:
            lo=max(0,i-3);hi=min(len(audits),i+3)
            if clusters and lo<=clusters[-1][1]:clusters[-1][1]=max(hi,clusters[-1][1])
            else:clusters.append([lo,hi])
        # Keep earlier clusters connected when an updated edge reaches a neighbor.
        # Otherwise alternating local windows can move the same phoneme back and forth.
        expanded=sorted(clusters+touched)
        clusters=[]
        for lo,hi in expanded:
            if clusters and lo<=clusters[-1][1]:clusters[-1][1]=max(hi,clusters[-1][1])
            else:clusters.append([lo,hi])
        touched=[x[:] for x in clusters]
        for lo,hi in clusters:
            old=audits[lo:hi]
            a=min(r['start'] for r in old)-.35;b=max(r['end'] for r in old)+.35
            rows,decode=align_block(list(range(lo,hi)),a,b)
            audits[lo:hi]=rows
            rechecks.append({'cues':list(range(lo+1,hi+1)),'window':[max(0,a),min(duration,b)],'previousBoundaries':[[r['start'],r['end']] for r in old],'newBoundaries':[[r['start'],r['end']] for r in rows],'independentCtcDecode':decode,'reason':'Resolve a connected cross-group boundary cluster with neighboring full utterances on one shared original-audio CTC path; no time clamping or global shift.'})
    write(S/'episode-13-boundary-rechecks.json',{'episode':13,'model':MODEL,'audioSha256':SHA,'rechecks':rechecks})
    assert all(audits[i]['start']>=audits[i-1]['end'] for i in range(1,len(audits))),[(i+1,audits[i-1]['end'],audits[i]['start']) for i in range(1,len(audits)) if audits[i]['start']<audits[i-1]['end']]
    cues=[]
    for c,a in zip(prepared,audits):
        cues.append({'start':a['start'],'end':a['end'],'kind':'speech','text':c['text'],'asrWordRange':c['asrWordRange'],**({'recoveredSpeech':c['recoveredSpeech']} if c.get('recoveredSpeech') else {})})
    result={'version':1,'episode':13,'guid':episode['id'],'youtubeId':video['youtubeId'],'languages':['cs','sk'],'quality':'editorial-corrected-forced-aligned',
        'source':{**draft['source'],'type':'original-MP3-ASR-and-CTC-forced-alignment','alignmentModel':MODEL,'transcriptFile':'captions/source/episode-13-draft.sk.json','alignmentFile':'captions/source/episode-13-alignment.json','review':'Complete model-assisted Slovak editorial review and own Czech translation; original-audio character alignment. Explicitly marked unintelligible fragments remain. No claim of independent human listening or direct YouTube audio comparison.'},'cues':cues}
    write(OUT/'episode-13.json',result)
    write(S/'episode-13-alignment.json',{'episode':13,'model':MODEL,'audioSha256':SHA,'groupAuditFile':'captions/source/episode-13-group-alignment.json','cues':audits})
    write(S/'episode-13-ctc-checks.sk.json',{'episode':13,'model':MODEL,'audioSha256':SHA,'forcedTranscript':False,'passages':[{'start':g['windowStart'],'end':g['windowEnd'],'text':g['independentCtcDecode']} for g in groups]})
    # Probe actual subtitle gaps without a forced transcript, including the
    # pre-roll and final tail. These decodes are acoustic evidence to review,
    # never invented caption content.
    gap_file=S/'episode-13-gap-ctc-checks.sk.json'
    caption_hash=hashlib.sha256((OUT/'episode-13.json').read_bytes()).hexdigest()
    old_gaps=read(gap_file) if gap_file.exists() else {}
    if old_gaps.get('captionSha256')!=caption_hash or old_gaps.get('audioSha256')!=SHA:
        windows=[(0,cues[0]['start'],'pre-roll')]
        windows += [(cues[i-1]['end'],cues[i]['start'],'between-'+str(i)+'-'+str(i+1)) for i in range(1,len(cues)) if cues[i]['start']-cues[i-1]['end']>1.5]
        windows.append((cues[-1]['end'],duration,'final-tail'))
        probes=[];reused=0;computed=0
        acoustic_cache={(p['start'],p['end']):p for p in old_gaps.get('passages',[])} if old_gaps.get('audioSha256')==SHA and old_gaps.get('model')==MODEL and old_gaps.get('forcedTranscript') is False else {}
        previous_gap_sha=hashlib.sha256(gap_file.read_bytes()).hexdigest() if gap_file.exists() else None
        for a,b,label in windows:
            cached=acoustic_cache.get((round(a,3),round(b,3)))
            if cached:
                probes.append({**cached,'label':label});reused+=1
                print('GAP-CACHE',label,round(a,3),round(b,3),repr(cached['text']),flush=True)
                continue
            computed+=1
            inp=p(wave[int(a*16000):int(b*16000)],sampling_rate=16000,return_tensors='pt',padding=True)
            with torch.inference_mode():logits=m(**inp).logits
            decode=p.batch_decode(logits.argmax(-1))[0]
            probes.append({'start':round(a,3),'end':round(b,3),'label':label,'text':decode})
            print('GAP',label,round(a,3),round(b,3),repr(decode),flush=True)
        write(gap_file,{'episode':13,'model':MODEL,'audioSha256':SHA,'captionSha256':caption_hash,'forcedTranscript':False,'status':'unforced-gap-probes-awaiting-editorial-audit','acousticCache':{'reusedExactWindows':reused,'newlyComputedWindows':computed,'previousGapFileSha256':previous_gap_sha,'rule':'Reuse only unforced CTC on identical original-audio SHA/model and exact millisecond window; cue labels and caption hash are updated independently. No boundary inference.'},'passages':probes})
    for lang in ['sk','cs']:
        (OUT/f'episode-13.{lang}.srt').write_text('\n\n'.join(f"{i}\n{srt_time(c['start'])} --> {srt_time(c['end'])}\n{c['text'][lang]}" for i,c in enumerate(cues,1))+'\n')
    low=[{k:v for k,v in a.items() if k!='characters'} for a in audits if a['meanCharacterScore']<.35]
    write(OUT/'episode-13.review.json',{'episode':13,'cueCount':len(cues),'asrWordCount':len(draft['words']),'audioSha256':SHA,'lowScoreCues':low,'maxBoundaryChange':max(abs(a['start']-a['asrStart']) for a in audits),'unintelligibleSourceGroups':edited['review']['unintelligibleSourceGroups'],'status':'review-further-if-low-score-cues-otherwise-needs-independent-listening','publicationApproved':False})
    subprocess.run(['node','tools/build-mp3-seek-index.mjs',str(AUDIO),episode['enclosure']],cwd=ROOT,check=True)
    print('ALIGNED',len(cues),'cues;',len(low),'unresolved low scores;',len(rechecks),'actual boundary rechecks. Not registered or release-approved.',flush=True)
if __name__=='__main__':main()
