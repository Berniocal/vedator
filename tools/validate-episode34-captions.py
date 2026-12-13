"""Verify editor review, bilingual subtitles, original audio clock, and chapter links."""
import argparse,hashlib,json,re
from pathlib import Path
arg=argparse.ArgumentParser()
arg.add_argument('--audio',type=Path)
arg.add_argument('--registered',action='store_true')
args=arg.parse_args()
def rd(p):return json.loads(Path(p).read_text())
def digest(p):
    with Path(p).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
n=34; name='episode-34'; q=Path('captions'); file=q/(name+'.json')
track=rd(file); ed=rd(q/(name+'.edited.json')); entries=track['cues']; revisions=ed['cues']; source=track['source']; review=ed['review']
guid='vedatorskypodcast.podbean.com/2dd0cbd0-74d8-3dd4-bd28-bd4b64236e54'
mp3='https://mcdn.podbean.com/mf/web/e98wx2/vp_34_neutri_na_final8x8mk.mp3'
assert track['version']==1 and track['episode']==ed['episode']==34 and track['guid']==ed['guid']==guid and track['youtubeId']=='uWAONHtKNww'
assert review['completeBilingualEditorialRevision'] and review['editorialInputSha256']==review['alignmentInputSha256'] and ed['source']==source
assert source['audio']==mp3 and source['audioSha256']=='e2f3596be20c33062f3311a0f60caabae4cbcb01965b43e0b8269e0f7506f407'
assert source['audioBytes']==53762973
if args.audio:assert args.audio.stat().st_size==source['audioBytes'] and digest(args.audio)==source['audioSha256']
a=rd('audio-seek-index.json')['entries'][mp3]
assert a['size']==source['audioBytes'] and a['duration']==source['duration']==2588.003265 and len(a['anchors'])==2477
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(a['anchors'],a['anchors'][1:]))
assert len(review['sourceChunkSha256'])==22 and set(review['sourceChunkSha256'])=={f'{i:02}' for i in range(22)}
assert len(entries)==len(revisions)>550 and 12.0<entries[0]['start']<14.1 and 2500<entries[-1]['end']<source['duration']
p=0; short=[]
for i,(c,x) in enumerate(zip(entries,revisions,strict=True)):
    assert all(x[k]==v for k,v in c.items())
    lo,hi=x['asrWordRange']; assert lo==p<=hi and (hi>lo or x.get('restoredFromSourceAudio')),x
    p=hi
    assert 0<=c['start']<c['end']<=source['duration'] and c['start']==x['speechStart']<x['speechEnd']
    assert c['end']==(entries[i+1]['start'] if i+1<len(entries) else x['speechEnd'])
    assert x['speechEnd']-c['end']<=.25,x['reviewId']
    if x['ctcMean'] is None or x['ctcMean']<.18:
        assert any(z.get('evidence','').strip() for z in x.get('boundaryOrTextReview',{}).values()),(x['reviewId'],x['ctcMean'])
    if c['end']-c['start']<.72:short.append(x['reviewId'])
    assert set(c['text'])=={'cs','sk'}
    for t in c['text'].values():
        assert 1<=len(t.splitlines())<=2 and all(0<len(l)<=48 and l.strip()==l for l in t.splitlines()),t
assert p==review['sourceAsrWords']>4700
norm=lambda t:' '.join(t.split())
assert review['editorialAndClock']['originalAudioTimeline'] and not review['editorialAndClock']['humanAudioListenClaim']
starts={c['start']:c for c in entries}
all_links=review['editorialAndClock']['earlierEpisodeMentions']
assert len({(x['episode'],x['at']) for x in all_links})==len(all_links)
assert len(all_links)>=3 and {10,13,14}<={x['episode'] for x in all_links}
for x in all_links:
    assert x['chapterAt']<=x['at']<x['speechEnd'] and x['evidence'].strip()
    assert all(norm(starts[x['at']]['text'][lg]).count(x['phrase'][lg])==1 for lg in ('cs','sk'))
def ms(t):
    h,m,s,ms=map(int,re.split('[:,]',t));return (((h*60+m)*60+s)*1000+ms)
for lg in ('cs','sk'):
    blocks=(q/f'{name}.{lg}.srt').read_text().strip().split('\n\n')
    assert len(entries)==len(blocks)
    for i,(piece,c) in enumerate(zip(blocks,entries,strict=True),1):
        ind,times,text=piece.split('\n',2)
        assert int(ind)==i and list(map(ms,times.split(' --> ')))==[round(c['start']*1000),round(c['end']*1000)] and text==c['text'][lg]
if args.registered:
    v,=[x for x in rd('episode-videos.json') if x['episode']==34 and x['guid']==guid]
    ep,=[x for x in rd('content-v2.json')['episodes'] if x['id']==guid]
    assert ep['youtubeId']==v['youtubeId']==track['youtubeId'] and ep['captionFile']==v['captionFile']==str(file) and ep['enclosure']==mp3
    assert len(ep.get('references',[]))==len(all_links)
    observed={(x['episode'],x['at']):x for x in ep.get('references',[])}
    chapters=rd('content-v2.json')['nonquestions']['episodes']['34']
    for y in all_links:
        x=observed[(y['episode'],y['at'])]
        assert all(x[k]==y[k] for k in ('episode','at','chapterAt','phrase'))
        for lg in ('cs','sk'):
            assert max(c['seconds'] for c in chapters[lg] if c['seconds']<=x['at'])==y['chapterAt']
print(json.dumps(dict(episode=n,sourceWords=p,cues=len(entries),short=short,references=[(x['episode'],x['at'],x['chapterAt']) for x in all_links],sha256=digest(file))))
