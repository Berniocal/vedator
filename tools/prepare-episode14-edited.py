"""Build fully reviewed bilingual semantic cues from explicit source-range TSV.

Each row: first-last source cue, Slovak parts separated by |, matching Czech
parts, optional explicitly reviewed phonetic parts (mandatory for numerals).
Word attribution uses text correspondence only; acoustic boundaries are never
interpolated. This tool cannot register captions or approve incomplete reading.
"""
import difflib,hashlib,json,re,unicodedata
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent;S=ROOT/'captions/source'
def read(p):return json.loads(p.read_text())
def norm(t):return ''.join(c for c in unicodedata.normalize('NFD',t.casefold()) if c.isalnum())
def boundary_map(a,b):
    out={0:0,len(a):len(b)}
    for tag,i,j,k,l in difflib.SequenceMatcher(a=a,b=b,autojunk=False).get_opcodes():
        for n in range(j-i+1):out.setdefault(i+n,k+round(n*(l-k)/max(1,j-i)))
    return out

def main():
    path=S/'episode-14-draft.sk.json';draft=read(path);frozen=read(S/'episode-14-source-integrity.json')
    assert hashlib.sha256(path.read_bytes()).hexdigest()==frozen['transcriptSha256']
    review=read(S/'episode-14-final-text-review.json')
    tsv=S/'episode-14-editorial-bilingual.tsv';digest=hashlib.sha256(tsv.read_bytes()).hexdigest()
    assert review.get('completeSlovakEditorialReview') and review.get('completeCzechEditorialReview')
    assert review['editorialTsvSha256']==digest and review['sourceTranscriptSha256']==frozen['transcriptSha256']
    source_cursor=1;word_cursor=0;cues=[];groups=[];decisions=[]
    for row in tsv.read_text().splitlines():
        cols=row.split('\t');assert len(cols) in (3,4)
        key,sk,cs=cols[:3];bounds=list(map(int,key.split('-')));a,b=bounds[0],bounds[-1]
        assert a==source_cursor and b>=a
        source=draft['cues'][a-1:b];assert len(source)==b-a+1
        lo,hi=source[0]['asrWordRange'][0],source[-1]['asrWordRange'][1];assert lo==word_cursor
        parts={'sk':[x.replace(r'\n','\n') for x in sk.split('|')],'cs':[x.replace(r'\n','\n') for x in cs.split('|')]};assert len(parts['sk'])==len(parts['cs'])
        phones=cols[3].split('|') if len(cols)==4 and cols[3] else list(parts['sk'])
        assert len(phones)==len(parts['sk'])
        reviewed=' '.join(parts['sk']).split();original=[w['text'] for w in draft['words'][lo:hi]]
        lineage=boundary_map(list(map(norm,reviewed)),list(map(norm,original)))
        offset=0;indices=[];group=len(groups)+1
        options=review.get('groupOverrides',{}).get(key,{})
        for pi,(x,y,target) in enumerate(zip(parts['sk'],parts['cs'],phones)):
            overlap=options.get('overlappingSpeech',{}).get(str(pi+1))
            assert all(t.strip()==t and 0<len(t.replace('\n',' '))<=(96 if overlap else 48) and len(t.split('\n'))<=2 and max(map(len,t.split('\n')))<=48 for t in (x,y)),(key,pi,x,y)
            assert target.strip()==target and target and not re.search(r'\d',target),(key,pi,'Numerals need explicit reviewed Slovak acoustic expansion')
            offset+=len(x.split());end=hi if pi==len(phones)-1 else lo+lineage[offset]
            if str(pi+1) in options.get('sourceWordEnds',{}):end=int(options['sourceWordEnds'][str(pi+1)])
            recovered=options.get('recoveredSpeech',{}).get(str(pi+1))
            assert lo<=word_cursor<=end<=hi and (end>word_cursor or recovered),(key,pi,'Empty source range needs independent recovered-speech evidence')
            words=draft['words'][word_cursor:end];start=words[0]['start'] if words else draft['words'][max(0,word_cursor-1)]['end'];finish=words[-1]['end'] if words else start
            c={'start':start,'end':finish,'text':{'sk':x,'cs':y},'asrWordRange':[word_cursor,end],'sourceCueRange':[a,b],'alignmentText':target,'alignmentGroup':group}
            if recovered:c['recoveredSpeech']=recovered
            if overlap:c['overlappingSpeech']=overlap
            bounded=options.get('boundedAlignment',{}).get(str(pi+1))
            if bounded:c['boundedAlignment']=bounded
            selection=options.get('contextSelection',{}).get(str(pi+1))
            if selection:c['contextSelection']=selection
            if norm(x)!=norm(target):
                decision=options.get('alignmentDecisions',{}).get(str(pi+1));assert decision and decision.get('reason'),(key,pi,'Undocumented acoustic spelling/number expansion')
                decisions.append({'sourceCues':key,'part':pi+1,'displayedSlovak':x,'spokenSlovak':target,**decision})
            indices.append(len(cues));cues.append(c);word_cursor=end
        assert word_cursor==hi and offset==len(reviewed)
        groups.append({'group':group,'sourceCueRange':[a,b],'asrWordRange':[lo,hi],'start':options.get('start',source[0]['start']),'end':options.get('end',source[-1]['end']),'cues':indices})
        source_cursor=b+1
    assert source_cursor==len(draft['cues'])+1 and word_cursor==len(draft['words'])
    assert review['cueCount']==len(cues)
    out={'episode':14,'source':draft['source'],'review':{**review,'segmentationTsvSha256':digest,'status':'complete-bilingual-text-review-awaiting-final-acoustic-and-mobile-verification','publicationApproved':False,'alignmentDecisions':decisions},'alignmentGroups':groups,'cues':cues}
    (ROOT/'captions/episode-14.edited.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'cues':len(cues),'alignmentGroups':len(groups),'sourceWords':word_cursor,'registered':False}))
if __name__=='__main__':main()
