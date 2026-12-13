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
n=30; name='episode-30'; q=Path('captions'); file=q/(name+'.json')
track=rd(file); ed=rd(q/(name+'.edited.json')); entries=track['cues']; revisions=ed['cues']; source=track['source']; review=ed['review']
guid='vedatorskypodcast.podbean.com/b0360fdc-0dc4-52aa-9e95-5fbc3ca4713a'
mp3='https://mcdn.podbean.com/mf/web/muwua0/podcast_ep30_iMovie.mp3'
assert track['version']==1 and track['episode']==ed['episode']==30 and track['guid']==ed['guid']==guid and track['youtubeId']=='spwrHEPhG9k'
assert review['completeBilingualEditorialRevision'] and review['editorialInputSha256']==review['alignmentInputSha256'] and ed['source']==source
assert source['audio']==mp3 and source['audioSha256']=='d3275f01e17c048d152ecad339027e26f51df74f5bafa26393e4330cb99ff589'
assert source['audioBytes']==152159757
if args.audio:assert args.audio.stat().st_size==source['audioBytes'] and digest(args.audio)==source['audioSha256']
a=rd('audio-seek-index.json')['entries'][mp3]
assert a['size']==source['audioBytes'] and a['duration']==source['duration']==4660.767347 and len(a['anchors'])==4461
assert all(x[0]<y[0] and x[1]<y[1] for x,y in zip(a['anchors'],a['anchors'][1:]))
assert len(review['sourceChunkSha256'])==39 and set(review['sourceChunkSha256'])=={f'{i:02}' for i in range(39)}
assert len(entries)==len(revisions)>1150 and 11.8<entries[0]['start']<13.6 and 4400<entries[-1]['end']<source['duration']
p=0; short=[]
for i,(c,x) in enumerate(zip(entries,revisions,strict=True)):
    assert all(x[k]==v for k,v in c.items())
    lo,hi=x['asrWordRange']; assert lo==p<=hi and (hi>lo or x.get('restoredFromSourceAudio')),x
    p=hi
    assert 0<=c['start']<c['end']<=source['duration'] and c['start']==x['speechStart']<x['speechEnd']
    assert c['end']==(entries[i+1]['start'] if i+1<len(entries) else x['speechEnd'])
    assert x['speechEnd']-c['end']<=.25,x['reviewId']
    if c['end']-c['start']<.72:short.append(x['reviewId'])
    assert set(c['text'])=={'cs','sk'}
    for t in c['text'].values():
        assert 1<=len(t.splitlines())<=2 and all(0<len(l)<=48 and l.strip()==l for l in t.splitlines()),t
assert p==review['sourceAsrWords']>9000
norm=lambda t:' '.join(t.split())
starts={c['start']:c for c in entries}
all_links=review['editorialAndClock']['earlierEpisodeMentions']
assert len({(x['episode'],x['at']) for x in all_links})==len(all_links)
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
    v,=[x for x in rd('episode-videos.json') if x['episode']==30 and x['guid']==guid]
    ep,=[x for x in rd('content-v2.json')['episodes'] if x['id']==guid]
    assert ep['youtubeId']==v['youtubeId']==track['youtubeId'] and ep['captionFile']==v['captionFile']==str(file) and ep['enclosure']==mp3
    assert len(ep.get('references',[]))==len(all_links)
    observed={(x['episode'],x['at']):x for x in ep.get('references',[])}
    chapters=rd('content-v2.json')['nonquestions']['episodes']['30']
    for y in all_links:
        x=observed[(y['episode'],y['at'])]
        assert all(x[k]==y[k] for k in ('episode','at','chapterAt','phrase'))
        for lg in ('cs','sk'):
            assert max(c['seconds'] for c in chapters[lg] if c['seconds']<=x['at'])==y['chapterAt']
print(json.dumps(dict(episode=n,sourceWords=p,cues=len(entries),short=short,references=[(x['episode'],x['at'],x['chapterAt']) for x in all_links],sha256=digest(file))))
