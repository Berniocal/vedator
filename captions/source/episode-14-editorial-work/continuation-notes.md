Episode 14 – Vesmírny šum: editorial continuation

This is unapproved working material. No final caption count, final text approval,
acoustic cue alignment, mobile review, caption registration or deployment exists.
Do not start episode15 or recompute the frozen full primary transcript.

Reproduce the full405-group working copy with:

    python tools/prepare-episode14-working-pairs.py

It verifies the immutable primary transcript SHA and complete original-word
coverage0–4308. Source windows in this copy are provenance, not subtitle timings.
All405 Slovak source groups have been read, and all405 have an own Czech draft.
Provisional Czech readings of suspect primary errors must still be corrected
against independent evidence. The review flags intentionally remain false.

Evidence already computed

- Full primary faster-whisper large-v3-turbo, word timestamps, Slovak, CPUint8,
  beam5, VAD500ms,405 groups/4308 words. Frozen transcript SHA256:
  d8032b350503c38f00e024be38a31dcfc0d82f36bf058db3e6dde34577d03053.
- Independent large-v3 noVAD initial28 windows in episode-14-extra-checks.sk.json.
- Independent large-v3 noVAD pass1, six explicit windows, complete.
- Unforced Slovak CTC initial6 windows: opening, intro, distributed anchors, tail.
- Current RSS MP3 authenticated C0e7… and exact1719-anchor seek index. The official
  feed has migrated from the catalog Podbean URL to Podigee. Both public recordings
  are the same performance with12 measured zero-lag windows and globalPCM
  correlation0.999099. Register only the current authenticated RSS enclosure, and
  change only episode14 metadata at final approval. Existing app remains unchanged.
- Full official YouTube identity established; no direct YouTube audio retrieved or
  acoustically compared. No independent human listening performed.

Specific independent work requested

All requested independent work is complete and read: initial28 +pass1six +pass2
29(run48706025355) +pass3ten(run48706671081) +pass4thirteen(run48707905470)
=86 actual large-v3 noVAD windows. Read independent-asr-review.json for specific
accept/reject decisions. No need to rerun these completed checks. Additional unforced CTC (run48707095031) succeeded:36 windows, all texts read,
with exact-hash findings in neutral-evidence-review.json. Read ASR outputs when
completed; do not infer completion from queued/running Actions.

Historical investigation notes

All requested ASR/CTC computations below are now complete. Their current
accept/reject decisions are in independent-asr-review.json and
neutral-evidence-review.json. References to waiting for a pass in the historical
notes are superseded by those records; do not rerun completed checks. The final
segmentation/alignment/mobile gates remain open.

Important source passages for final semantic segmentation

- Groups1–8: count-in begins near11.6s, no speech atzero. Original English CMB
  phrase and question/answer must remain complete; Czech draft translates its
  meaning. Pass1's0–35s output hallucinates a generic thank-you and omits the intro;
  it is not evidence that the actual intro is missing. Use primary, neutral CTC
  and the shorter pass3 opening windows.
- Groups17–24: English numbers joke, quiet reply, date-of-release wording.
- Groups53–59: album joke says19th century then explicitly corrects to20th/1964.
  Preserve both; verify pristroj and the reduced remove-verb, not inferred facts.
- Groups66–77: cupboard joke, pigeons, scrapers/brushes and reduced overlapping
  replies. Working lexical hypotheses remain pending; preserve source IDs.
- Group84: Dicke surname is provisional until the actual independent words and
  neutral characters are inspected. Do not repair based only on history.
- Groups100–102: initial independent V3 clearly recovers predbehli ste nas then
  A dostali Penzias a Wilson za… in the primary gap440.12–443.2. These require
  explicit recoveredSpeech provenance and actual new CTC boundaries, not shifting
  neighboring original words. Read pass2/3 first.
- Groups104–105: preserve speaker's tento rok about the Nobel prize; do not
  silently replace it with a later historical date.
- Groups123–128: broken connective, thousand-listeners and Christian
  fundamentalists joke; resolve function words, preserve all content/negations.
- Groups136–151: plasma explanation, interrupted atoms/nuclei correction. Do not
  smooth over the genuine self-correction or insert a guessed explanatory word.
- Groups152–159: keep speaker's300/400thousand uncertainty, not a fact correction.
- Groups160–162: first-elements question, reduced words.
- Groups173–188: preserve spoken1100times,13billion years and infinity joke.
- Groups196–199:13.5/14/13.8 correction and the result/last-digit wording.
- Groups210–224: antenna, blabotat while finding wavelength, millimetre and oven
  mesh claims. Preserve actual spoken claims even if imprecise.
- Groups235–237: zoskupeni is a word split across source groups236/237; final
  segmentation must rejoin it. The working Czech keeps the whole word together.
- Groups246–252: nacuvatko, shorter wavelength, and omitted Ale je tam viditelny
  ten rozdiel at1087.53–1090.01; broad pass2 and short pass3 to resolve all replies.
- Groups262–264: initial V3 recovers hovori sa tomu, ze anizotropie reliktoveho
  ziarenia at1143.08–1146.48; its cut-off following phrase has hallucinated final
  zero-duration words. Use full1135–1155 and1138–1154 windows. Do not include those
  clipped hallucinations or omit the real definition/overlapping Nerovnosti.
- Group274: working Slovak v istom slova zmysle, Czech v jistem smyslu slova;
  check actual independent wording. Do not turn it into v pravem slova smyslu.
- Groups281–300: gravitational-wave imprint/retraction, photo-of-slide story,
  interrupted question. Preserve the speaker's historical story as told.
- Groups309–318: mexicka vlna, interrupted freeze-out explanation, baryonic
  acoustic fluctuations as spoken. Czech working text translates freeze-out as
  vymrznuti across311/312; merge the related groups for final correspondence.
- Groups333–347: Planck pronunciations, WMAP/COBE, spatial resolution, actual
  interrupted planned-mission explanation; don't invent what ran out.
- Groups352–360: omitted project-cost phrase around1540–1542 versus overlapping
  Ani naplanovany. Initial V3 has100 miliony, while later primary explicitly says
 100 miliard. Confirm the first phrase independently and retain any real mismatch;
  don't standardize amounts. Verify the spoken Higgs word/partial repair.
- Groups370–375: PR predava and panel-discussion joke with reduced words.
- Groups389–395: possible second mapovat and omitted reaction around1730.
- Group400: Este nepi appears in both primary and initial V3. Retain the aside.
- After405: pass1 alone produces Dakujem at1793.14–1794.54, but unforced CTC has
  NO characters after1785.209 anywhere in full1760–1795.553 tail. This is a
  suspected music hallucination, NOT confirmed recovered speech. Pass3 and the
  separate unforced1785.4–end window must be read before any decision.

Next publication gates

1. Resolve the specific independent results; update both languages and document
   each omission/uncertainty without adding guessed speech. Preserve frozen
   source and every source-word index. Use explicit recoveredSpeech for real
   omissions and boundedAlignment only when supported by actual windows.
2. Rejoin related source fragments into semantic groups and split short bilingual
   meaning units, normally flat<=48chars, never arbitrary time interpolation.
   Review both whole texts after insertion and segmentation. Only then create
   canonical editorial TSV + exact-hash final-text-review and editedJSON.
3. Run real comodoro Slovak CTC through the episode14 alignment workflow. Read all
   low/near-low paths, boundaries, probes, gaps, endpoints, interjections and
   distributed anchors. Request extra ASR/CTC if unresolved. Never suppress a low
   score without a specific actual evidence decision.
4. Exact-hash CI-browser layout proposals, manual individual redaction, all-cue
   CZ/SK360/390px100/130% MP3/video/reader, real screenshot review. Apply only
   whitespace or resegment/re-align if semantics/timing change.
5. Strict pre-registration validation, exact acoustic/mobile approval, targeted
   registration and only14 RSS migration. Add14 to shared captionclock and
   production verification CI, version offline cache, preserve other changes.
6. Require successful relevant exact-head CI before expected-SHA merge, successful
   Pages build/deploy and actual productionJSON +bothSRT/hash verification.

Friday PR359/new367 and unrelated PR328 remain untouched. Existing1–13 and
361–366 are not rewritten. Main/index/app UI are unchanged. Keep PR360 draft until
all publication gates pass; a working-copy commit is not a completed episode.

Latest checkpoint: independent-asr-review.json and neutral-evidence-review.json
contain actual results, including four explicit CTC comparisons. Working labels
replace unsupported pristroj/skrine/nabehli/tma guesses in groups54/68/75/123.
Confirmed recovery now includes the cost stamiliony in353 and measurable-difference
reply in251, plus earlier three recoveries. Final cue segmentation, precise
word attribution of overlap/labels, actual whole-episode cue CTC alignment and
mobile browser review are still unperformed. No final caption count is known.
