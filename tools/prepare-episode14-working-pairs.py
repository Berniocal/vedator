"""Reproduce the unapproved whole-text editorial working copy, never release captions.

Each original ASR word keeps its immutable source index.  Czech rows were written
and read in full by the editor; provisional spellings remain explicitly labelled.
This tool neither sets final-review flags nor invents acoustic cue boundaries.
"""
import hashlib,json
from pathlib import Path
R=Path(__file__).resolve().parent.parent
S=R/'captions/source';W=S/'episode-14-editorial-work'
def read(p):return json.loads(p.read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
    frozen=read(S/'episode-14-source-integrity.json');source=S/'episode-14-draft.sk.json'
    assert sha(source)==frozen['transcriptSha256']
    draft=read(source);corrections=read(W/'slovak-corrections.json')['correctionsBySourceGroup']
    czech={};files={}
    for p in sorted(W.glob('czech-*.tsv')):
        files[p.name]=sha(p)
        for row in p.read_text().splitlines():
            i,t=row.split('\t',1);i=int(i)
            assert i not in czech and t.strip()==t and t
            czech[i]=t
    assert sorted(czech)==list(range(1,len(draft['cues'])+1))
    cursor=0;rows=[]
    for n,c in enumerate(draft['cues'],1):
        a,b=c['asrWordRange'];assert a==cursor and b>a;cursor=b
        original=c['text']
        if isinstance(original,dict):original=original['sk']
        sk=corrections.get(str(n),original)
        rows.append({'sourceGroup':n,'asrWordRange':[a,b],
                     'sourceTimeWindow':[c['start'],c['end']],
                     'sourceSlovak':original,'workingText':{'sk':sk,'cs':czech[n]},
                     'status':'unapproved-working-pair-not-a-timed-caption'})
    assert cursor==len(draft['words'])==4308
    out={'episode':14,'status':'whole-text-working-copy-awaiting-independent-evidence-and-semantic-segmentation',
         'sourceTranscriptSha256':sha(source),'sourceAudioSha256':draft['source']['audioSha256'],
         'sourceGroupCount':len(rows),'sourceWordCount':cursor,'originalWordCoverage':[0,cursor],
         'CzechDraftFilesSha256':files,'SlovakCorrectionsSha256':sha(W/'slovak-corrections.json'),
         'completeSlovakEditorialReview':False,'completeCzechEditorialReview':False,
         'finalSegmentationPerformed':False,'acousticAlignmentPerformed':False,
         'mobileLayoutVerified':False,'publicationApproved':False,
         'note':'Working windows are immutable ASR provenance, not final subtitle timing. Provisional lexical readings must be resolved. Retain every original source word index; independently recovered speech must have explicit separate evidence and real alignment.',
         'groups':rows}
    (W/'bilingual-working-pairs.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
    status=read(W/'review-status.json');status.update({'draftFiles':files,'pendingIndependentPasses':[i for i in (2,3,4) if not (S/f'episode-14-followup-{i}-checks.sk.json').exists() or not read(S/f'episode-14-followup-{i}-checks.sk.json').get('complete')],
           'SlovakWorkingCorrections':len(corrections),'originalWordCoverage':[0,cursor]})
    (W/'review-status.json').write_text(json.dumps(status,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({k:out[k] for k in ('episode','sourceGroupCount','sourceWordCount','publicationApproved')}))
if __name__=='__main__':main()
