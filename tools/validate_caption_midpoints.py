#!/usr/bin/env python3
"""Verify that display grouping uses audited words and gap midpoints exactly."""
import hashlib
import json
from pathlib import Path
import sys

STYLE = "pair-continuations-and-midpoint-gaps-v1"
HOLD_PREVIOUS = "pair-continuations-and-hold-previous-v1"

def _load(path):
    return json.loads(path.read_text(encoding="utf-8"))

def _ms(value):
    return round(1000 * value)

def _clock(t):
    hour, rest = divmod(t, 3600000)
    minute, rest = divmod(rest, 60000)
    second, ms = divmod(rest, 1000)
    return f"{hour:02}:{minute:02}:{second:02},{ms:03}"

def _words(text):
    return " ".join(text.split())

def validate_display(root, episode):
    cap = root / "captions"
    active = _load(cap / f"episode-{episode}.json")
    p = active.get("presentation")
    if not p or p.get("style") not in (STYLE, HOLD_PREVIOUS):
        raise ValueError(f"{episode}: missing display timing metadata")
    hold_previous = p["style"] == HOLD_PREVIOUS
    rel = f"captions/source/episode-{episode}-presentation-anchor.json"
    baseline_path = root / rel
    if p.get("sourceFile") != rel or hashlib.sha256(baseline_path.read_bytes()).hexdigest() != p.get("originalSha256"):
        raise ValueError(f"{episode}: timing anchor snapshot digest mismatch")
    a = _load(baseline_path)
    for k in ("version", "episode", "guid", "youtubeId", "languages", "source"):
        if active[k] != a[k]:
            raise ValueError(f"{episode}: {k} changed from the audited track")
    if active["episode"] != episode:
        raise ValueError("Wrong audio identity")
    src, dst = a["cues"], active["cues"]
    ends = p["sourceEnds"]
    if not dst or len(dst) != len(ends) or ends[-1] != len(src):
        raise ValueError(f"{episode}: incomplete anchor coverage")
    previous = 0
    anchors = []
    for display, stop in zip(dst, ends):
        if type(stop) is not int or stop - previous not in (1, 2) or stop > len(src):
            raise ValueError(f"{episode}: can only merge two adjacent captions")
        chose = src[previous:stop]
        for l in ("cs", "sk"):
            t = display["text"][l]
            if _words(t) != _words(" ".join(q["text"][l] for q in chose)):
                raise ValueError(f"{episode}: edited words at anchor cue {previous+1}")
            if not 1 <= len(t.splitlines()) <= 2 or any(not line or len(line) > 48 for line in t.splitlines()):
                raise ValueError(f"{episode}: invalid display lines at anchor cue {previous+1}")
        if "asrWordRange" in chose[0]:
            assert display["asrWordRange"] == [chose[0]["asrWordRange"][0], chose[-1]["asrWordRange"][1]]
        anchors.append((_ms(chose[0]["start"]), _ms(chose[-1]["end"])))
        previous = stop
    def middle(x,y):
        if y < x:
            raise ValueError(f"{episode}: overlapped source intervals")
        return (x + y + 1) // 2
    for i, (q, (a0, a1)) in enumerate(zip(dst, anchors)):
        left = a0 if hold_previous or not i else middle(anchors[i-1][1], a0)
        if i+1 == len(anchors):
            right = a1
        else:
            next_start = anchors[i+1][0]
            cut = middle(a1, next_start)
            right = next_start if hold_previous else cut
        if _ms(q["start"]) != left or _ms(q["end"]) != right or not 0 <= left < right:
            raise ValueError(f"{episode}: display cue {i+1} does not match the audited speech and its reading-time rule")
    for lang in ("cs", "sk"):
        text = "\n\n".join(f"{i}\n{_clock(_ms(q['start']))} --> {_clock(_ms(q['end']))}\n{q['text'][lang]}" for i,q in enumerate(dst,1))+"\n"
        if (cap/f"episode-{episode}.{lang}.srt").read_text(encoding="utf-8") != text:
            raise ValueError(f"{episode}: {lang} SRT differs")
    return {"episode":episode,"ok":True,"baselineCues":len(src),"displayCues":len(dst),"pairMerges":len(src)-len(dst),"gapTreatment":p["style"],"sharedBoundaries":len(dst)-1}

if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    result = [validate_display(root,int(n)) for n in sys.argv[1:]]
    print(json.dumps(result,ensure_ascii=False,indent=2))
