#!/usr/bin/env python3
"""Structural and provenance gate for episode 13 captions; NOT an acoustic-listening test."""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CAP = ROOT / "captions"
N = 13


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def srt_time(value):
    ms = round(value * 1000)
    hours, ms = divmod(ms, 3600000)
    minutes, ms = divmod(ms, 60000)
    seconds, ms = divmod(ms, 1000)
    return f"{hours:02}:{minutes:02}:{seconds:02},{ms:03}"


def parse_srt(path):
    contents = path.read_text(encoding="utf-8-sig").strip()
    result = []
    for block in re.split(r"\n\s*\n", contents):
        lines = block.splitlines()
        assert len(lines) >= 3, (path, block[:50])
        assert int(lines[0]) == len(result) + 1, (path, lines[0])
        assert " --> " in lines[1], (path, lines[1])
        start, end = lines[1].split(" --> ", 1)
        result.append((start, end, "\n".join(lines[2:])))
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--audio", type=Path, help="Actual episode 13 MP3, if available")
    parser.add_argument("--allow-unregistered", action="store_true", help="Check source/caption data before registration; never reports release readiness")
    args = parser.parse_args()
    issues, warnings = [], []
    def check(condition, message):
        if not condition:
            issues.append(message)

    required = [CAP / f"episode-{N}.{language}.srt" for language in ("cs", "sk")]
    required += [CAP / f"episode-{N}.json", CAP / f"episode-{N}.edited.json",
                 CAP / f"episode-{N}.review.json",
                 CAP / "source" / f"episode-{N}-draft.sk.json",
                 CAP / "source" / f"episode-{N}-alignment.json"]
    absent = [str(path.relative_to(ROOT)) for path in required if not path.exists()]
    if absent:
        print(json.dumps({"ok": False, "missing": absent}, ensure_ascii=False, indent=2))
        return 1
    active_path = CAP / f"episode-{N}.json"
    active = load(active_path)
    presentation = active.get("presentation")
    if presentation:
        from validate_caption_midpoints import validate_display
        try:
            validate_display(ROOT, N)
            other = CAP / "episode-14.json"
            if other.is_file() and load(other).get("presentation"):
                validate_display(ROOT, 14)
        except (ValueError, KeyError, AssertionError, OSError) as exc:
            issues.append(f"Invalid presentation: {exc}")
        anchor_path = CAP / "source" / f"episode-{N}-presentation-anchor.json"
        final = load(anchor_path)
    else:
        anchor_path, final = active_path, active
    edited = load(CAP / f"episode-{N}.edited.json")
    draft = load(CAP / "source" / f"episode-{N}-draft.sk.json")
    alignment = load(CAP / "source" / f"episode-{N}-alignment.json")
    review = load(CAP / f"episode-{N}.review.json")
    video = next((v for v in load(ROOT / "episode-videos.json") if v["episode"] == N), {})
    cues = final["cues"]
    word_count = len(draft["words"])
    integrity=load(CAP/"source"/"episode-13-source-integrity.json")
    check(hashlib.sha256((CAP/"source"/"episode-13-draft.sk.json").read_bytes()).hexdigest()==integrity["transcriptSha256"], "Frozen source transcript hash mismatch")
    check(word_count==integrity["wordCount"], "Frozen source word count mismatch")
    check(draft["source"].get("model")=="large-v3-turbo" and draft["source"].get("language")=="sk" and draft["source"].get("wordTimestamps") is True, "Source must be complete Slovak large-v3-turbo ASR with word times")
    check(edited["review"].get("completeSlovakEditorialReview") and edited["review"].get("completeCzechEditorialReview"), "Both complete editorial reviews are required")
    check(len(cues) == len(edited["cues"]) == len(alignment["cues"]), "Cue count mismatch")
    check(final["episode"] == N == draft["episode"], "Episode number mismatch")
    check(final["guid"] == video.get("guid") == draft["guid"], "Podcast GUID mismatch")
    check(final["youtubeId"] == video.get("youtubeId"), "YouTube ID mismatch")
    registered = video.get("captionFile") == f"captions/episode-{N}.json"
    check(registered or (args.allow_unregistered and not video.get("captionFile")), "Caption mapping not published or points to an unexpected file")
    check(hashlib.sha256((CAP/"source"/"episode-13-editorial-bilingual.tsv").read_bytes()).hexdigest()==edited["review"].get("segmentationTsvSha256"), "Reviewed segmentation hash mismatch")
    check(edited["review"].get("cueCount")==len(cues), "Final count differs from explicitly reviewed segmentation")
    check(final.get("quality") == "editorial-corrected-forced-aligned",
          "Caption quality/provenance flag must not imply unreviewed ASR is final")
    sha = draft["source"].get("audioSha256")
    check(sha == "84d76d767932cacdd0b038b80693589b70614864dc50eca1db51bf3ae25989df",
          "Source differs from authenticated episode 13 original RSS MP3")
    evidence_files=edited["review"].get("independentEvidenceFiles",[])
    check("captions/source/episode-13-extra-checks.sk.json" in evidence_files, "Missing initial independent large-v3 review")
    for name in [Path(f).name for f in evidence_files]+["episode-13-ctc-checks.sk.json"]:
        evidence_path = CAP / "source" / name
        check(evidence_path.is_file(), f"Missing independent audio evidence: {name}")
        if evidence_path.is_file():
            if name != "episode-13-ctc-checks.sk.json":
                check(load(evidence_path).get("model")=="large-v3" and load(evidence_path).get("vadFilter") is False and load(evidence_path).get("complete") is True, "Independent ASR review is incomplete or not the specified no-VAD model")
            check(load(evidence_path).get("audioSha256") == sha,
                  f"Independent audio evidence hash mismatch: {name}")
    gap_path=CAP/"source"/"episode-13-gap-ctc-checks.sk.json"
    check(gap_path.is_file(), "Missing actual unforced gap probes")
    gaps=load(gap_path) if gap_path.is_file() else {}
    caption_hash=hashlib.sha256(anchor_path.read_bytes()).hexdigest()
    gap_hash=hashlib.sha256(gap_path.read_bytes()).hexdigest() if gap_path.is_file() else None
    check(gaps.get("audioSha256")==sha and gaps.get("captionSha256")==caption_hash and gaps.get("forcedTranscript") is False, "Gap probes refer to different caption/audio bytes or a forced transcript")
    expected_gaps=[(0,round(cues[0]["start"],3),"pre-roll")]
    expected_gaps += [(round(cues[i-1]["end"],3),round(cues[i]["start"],3),"between-"+str(i)+"-"+str(i+1)) for i in range(1,len(cues)) if cues[i]["start"]-cues[i-1]["end"]>1.5]
    expected_gaps += [(round(cues[-1]["end"],3),round(float(draft["source"]["duration"]),3),"final-tail")]
    check([(p["start"],p["end"],p["label"]) for p in gaps.get("passages",[])]==expected_gaps, "Actual gap probes omit or change a current gap/endpoint")
    if not args.allow_unregistered:
        approval_path=CAP/"source"/"episode-13-acoustic-review-approved.json"
        check(approval_path.is_file(), "Missing final acoustic editorial approval")
        if approval_path.is_file():
            approval=load(approval_path)
            check(approval.get("completeFinalAcousticReview") is True and approval.get("completeMobileVisualReview") is True and approval.get("captionSha256")==caption_hash and approval.get("gapProbeSha256")==gap_hash and approval.get("reviewedGapProbeCount")==len(expected_gaps), "Final acoustic editorial approval does not match actual captions or complete gap probes")
    rss=load(CAP/"source"/"episode-13-source-identity.json")
    check(rss["guid"]==final["guid"] and rss["audio"]==draft["source"]["audio"] and rss["audioSha256"]==sha and rss.get("originalRssVerified") is True, "Caption source differs from authenticated original RSS identity")
    check(bool(sha) and sha == final["source"].get("audioSha256") == alignment.get("audioSha256"),
          "Audio SHA-256 mismatch")
    check(review.get("audioSha256") == sha and review.get("cueCount") == len(cues),
          "Review report does not match source and final captions")
    check(final["source"].get("alignmentModel") == "comodoro/wav2vec2-xls-r-300m-sk-cv8",
          "Unexpected acoustic alignment model")

    layout_file=CAP / "source" / "episode-13-layout-overrides.json"
    layout = load(layout_file) if layout_file.exists() else {"overrides":[]}
    for choice in layout["overrides"]:
        cue = cues[choice["cue"] - 1]
        check(cue["text"][choice["language"]] == choice["text"], "Final caption differs from selected mobile layout")
        check(re.sub(r"\s+", " ", choice["text"]) == choice["flatText"], "Mobile layout changed spoken words")
    if layout.get("inherentNaturalWraps"):
        measured=load(CAP/"source"/"episode-13-layout-candidates.json")
        for choice in layout["inherentNaturalWraps"]:
            text=cues[choice["cue"]-1]["text"][choice["language"]]
            prior=next((p for p in measured["proposals"] if p["cue"]==choice["cue"] and p["lang"]==choice["language"]),None)
            check("\n" not in text and len(re.sub(r"\s+"," ",text).split())==3 and re.sub(r"\s+"," ",text).strip()==choice["flatText"] and bool(choice.get("reason")) and prior and prior["fail"]==choice["measuredMinimumFailureCount"]>0, "Natural-wrap review must match an exact measured three-word phrase; no fixed-break or overflow exemption")

    last_end, word_end = 0, 0
    duration = float(draft["source"]["duration"])
    scores, long_lines, three_lines, fast = [], [], [], []
    for i, (cue, audit) in enumerate(zip(cues, alignment["cues"]), 1):
        a, b = cue["start"], cue["end"]
        check(isinstance(a, (int, float)) and isinstance(b, (int, float)) and
              last_end <= a < b <= duration + .1, f"Cue {i}: invalid boundaries")
        check(abs(a - audit["start"]) <= .0011 and abs(b - audit["end"]) <= .0011,
              f"Cue {i}: JSON/CTC timing mismatch")
        lo, hi = cue["asrWordRange"]
        recovered = cue.get("recoveredSpeech")
        if recovered:
            path = ROOT / recovered.get("evidence", "missing")
            check(path.is_file(), f"Cue {i}: recovered speech has no source evidence")
            if path.is_file():
                source_evidence = load(path)
                check(source_evidence.get("audioSha256") == sha,
                      f"Cue {i}: recovered speech has wrong audio hash")
                check(any(p["start"] <= a and p["end"] >= b
                          for p in source_evidence.get("passages", [])),
                      f"Cue {i}: recovered speech lies outside evidence windows")
        check(lo == word_end and hi >= lo and
              (lo < hi or bool(cue.get("recoveredSpeech"))),
              f"Cue {i}: ASR word-range gap or invalid range")
        check(edited["cues"][i - 1]["asrWordRange"] == cue["asrWordRange"],
              f"Cue {i}: edited/final word-range mismatch")
        check(audit.get("alignmentText") == edited["cues"][i - 1].get("alignmentText", edited["cues"][i - 1]["text"]["sk"]),
              f"Cue {i}: alignment does not describe the reviewed Slovak text")
        check(bool(audit.get("characters")), f"Cue {i}: missing character alignment evidence")
        spoken_chars=[c for c in audit.get("characters",[]) if c.get("char")!="|"]
        check(bool(spoken_chars) and all("char" in c for c in spoken_chars), f"Cue {i}: missing explicit acoustic characters")
        if spoken_chars:
            measured=sum(c["score"] for c in spoken_chars)/len(spoken_chars)
            check(abs(measured-audit["meanCharacterScore"])<.0002, f"Cue {i}: CTC score differs from preserved character scores")
            check(all(a-.0011<=c["start"]<c["end"]<=b+.0011 for c in spoken_chars), f"Cue {i}: character boundary lies outside its subtitle")
        for left,right in zip(audit.get("characters",[]),audit.get("characters",[])[1:]):
            check(left["end"]<=right["start"]+.0011, f"Cue {i}: acoustic characters overlap")

        check(not re.search(r"\d", audit.get("alignmentText", "")),
              f"Cue {i}: printed numerals were silently omitted from acoustic alignment")
        for language in ("cs", "sk"):
            check(re.sub(r"\s+", " ",cue["text"][language]).strip() == re.sub(r"\s+", " ",edited["cues"][i - 1]["text"][language]).strip(),
                  f"Cue {i}: final {language} text differs from reviewed text")
            lines = cue["text"][language].split("\n")
            check(not any(re.search(r"(?:^| )[aikosuvz]$", line, re.I) for line in lines[:-1]),
                  f"Cue {i}: avoidable single-letter word at a fixed line ending in {language}")
            if len(lines) > 2:
                three_lines.append((i, language, len(lines)))
            if max(map(len, lines)) > 48:
                long_lines.append((i, language, max(map(len, lines))))
            if len(cue["text"][language].replace("\n", " ")) / (b - a) > 25:
                fast.append((i, language))
        scores.append(float(audit.get("meanCharacterScore", 0)))
        word_end, last_end = hi, b
    check(word_end == word_count, f"ASR words omitted at end: {word_end}/{word_count}")
    low_alignment = [(i+1,a) for i,a in enumerate(alignment['cues']) if a['meanCharacterScore'] < .35]
    exceptions_file=CAP/"source"/"episode-13-reviewed-low-score.json"
    exceptions=load(exceptions_file).get("exceptions",[]) if exceptions_file.exists() else []
    for i,audit in low_alignment:
        evidence=next((e for e in exceptions if e["cue"]==i),None)
        check(bool(evidence), f"Cue {i}: unresolved low CTC score")
        if evidence:
            path=ROOT/evidence.get("evidence","missing")
            check(evidence.get("text")==cues[i-1]["text"]["sk"] and bool(evidence.get("reason")) and path.is_file(), f"Cue {i}: low-score decision must match text and actual evidence")
            check(abs(evidence.get("start",-1)-audit["start"])<.0011 and abs(evidence.get("end",-1)-audit["end"])<.0011 and abs(evidence.get("score",-1)-audit["meanCharacterScore"])<.0001, f"Cue {i}: low-score decision refers to different acoustic boundaries or score")
            if path.is_file():
                acoustic=load(path)
                check(acoustic.get("audioSha256")==sha and acoustic.get("model")=="large-v3", f"Cue {i}: low-score evidence must use independent large-v3 on identical original audio")
                check(any(p["start"]<=audit["start"] and p["end"]>=audit["end"] for p in acoustic.get("passages",[])), f"Cue {i}: low-score evidence does not cover actual speech")
    # A separately aligned low-confidence prefix must have its own explicit
    # decision; a high whole-cue mean must not hide an unreliable first word.
    boundary_checks=load(CAP/"source"/"episode-13-boundary-rechecks.json")
    character_choices=load(exceptions_file).get("characterExceptions",[]) if exceptions_file.exists() else []
    for item in boundary_checks.get("rechecks",[]):
        prefix=item.get("prefixCharacterAudit")
        if prefix and prefix["meanCharacterScore"]<.35:
            n=prefix["cue"]; ch=alignment["cues"][n-1]["characters"][0]
            e=next((e for e in character_choices if e["cue"]==n and e["characterIndex"]==0),None)
            check(bool(e), f"Cue {n}: unresolved low-confidence separately aligned prefix")
            if e:
                evidence_path=ROOT/e.get("evidence","missing")
                check(e.get("character")==ch["char"] and abs(e.get("start",-1)-ch["start"])<.0011 and abs(e.get("end",-1)-ch["end"])<.0011 and abs(e.get("score",-1)-ch["score"])<.0001 and bool(e.get("reason")) and evidence_path.is_file(), f"Cue {n}: prefix decision does not match actual character evidence")
                if evidence_path.is_file():
                    ev=load(evidence_path)
                    check(ev.get("audioSha256")==sha and ev.get("model")=="large-v3" and any(p["start"]<=ch["start"] and p["end"]>=ch["end"] for p in ev.get("passages",[])), f"Cue {n}: prefix uncertainty lacks original-audio independent large-v3 coverage")
    check(not long_lines, f"Lines exceed 48 characters: {long_lines}")
    check(not three_lines, f"Cues exceed two lines: {three_lines}")
    if fast:
        warnings.append(f"{len(fast)} cue/language variants across {len({i for i,language in fast})} cues exceed 25 characters per second")

    # The current exported SRTs are checked against the presentation above.
    for language in (() if presentation else ("cs", "sk")):
        srt = parse_srt(CAP / f"episode-{N}.{language}.srt")
        check(len(srt) == len(cues), f"{language} SRT cue count mismatch")
        for i, (cue, row) in enumerate(zip(cues, srt), 1):
            start, end, text = row
            check(start == srt_time(cue["start"]) and end == srt_time(cue["end"]),
                  f"{language} SRT cue {i}: timestamp mismatch")
            check(text == cue["text"][language], f"{language} SRT cue {i}: text mismatch")

    index = load(ROOT / "audio-seek-index.json")["entries"].get(draft["source"]["audio"])
    check(index is not None, "Missing exact frame index for source MP3")
    if index:
        check(abs(index["duration"] - duration) < .2, "MP3 frame index duration mismatch")
        check(index["size"] == draft["source"]["audioBytes"], "MP3 frame index byte count mismatch")
        check(bool(index["anchors"]), "MP3 index has no anchors")
    stored_index=load(CAP/"source"/"episode-13-seek-index.json")
    check(stored_index.get("audioSha256")==sha and stored_index.get("audio")==draft["source"]["audio"], "Frame scan refers to another recording or RSS URL")
    check(index=={k:stored_index[k] for k in ("size","duration","anchors")}, "Registered MP3 frame anchors differ from authenticated complete original scan")
    if args.audio:
        check(args.audio.is_file(), "MP3 path not readable")
        if args.audio.is_file():
            actual = hashlib.file_digest(args.audio.open("rb"), "sha256").hexdigest()
            check(actual == sha, "Source MP3 SHA-256 does not match subtitles")

    result = {"ok": not issues, "episode": N, "cueCount": len(cues),
              "registered": registered, "releaseReady": not issues and registered and not args.allow_unregistered,
              "captionSha256": caption_hash, "gapProbeSha256": gap_hash, "gapProbeCount": len(expected_gaps),
              "editedSha256": hashlib.sha256((CAP/f"episode-{N}.edited.json").read_bytes()).hexdigest(),
              "asrWordsCovered": word_end, "asrWordCount": word_count,
              "duration": duration, "audioSha256": sha,
              "lowCtcScoreCount": sum(v < .35 for v in scores),
              "documentedLowScoreExceptions": len(exceptions),
              "fastCueLanguageVariants": len(fast), "fastCueCount": len({i for i,language in fast}),
              "warnings": warnings, "issues": issues,
              "caution": "Automated structure checks do not prove accuracy of spoken text or YouTube/MP3 acoustic sync."}
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if not issues else 1


if __name__ == "__main__":
    sys.exit(main())
