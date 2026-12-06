# ADAPT2US Bible 2.0 — increment R21 candidate (2026-12-06)

No release or production-readiness claim. Public base: 6cf4c25773f9e35026ca7ea3d3c50c552b2a56ba; private distribution base: 2957cd873c24e997fa8d8309112f1413ef860f73. Preserve both histories and private backend. Existing public release verification and verified Pages publishing runs 47716253220 and 47716253100 failed; log retrieval returned BlobNotFound. Native runtime, live website and remote services not verified in this pass. No spending.

| Capability | Status | Evidence / acceptance gate |
|---|---|---|
| Selected-passage Listen, exact previous/next verse, explicit chapter narration | Implemented but untested | Reader audio model and UI; run regression tests and physical iOS audio |
| Resume same chapter/edition and sleep timer | Implemented but untested | Local checkpoint and timer; verify browser lifecycle and actual audio |
| Human audio | Partially implemented | Existing 259 WEB links; BSB URL mapping; independently verify links and text revision; no verse-aligned audio |
| WEB/BSB reading, search, annotation, offline, study | Implemented but untested | Existing source and corpus; execute full validation and browser tests |
| Journal and creative studio | Implemented but untested | Existing UI/storage; test migration, exports, accessibility |
| Sermon recording, Scripture detection and summary | Partially implemented | Existing extractive fallback, optional local Whisper/Ollama; run actual microphone and inference tests |
| Account and church collaboration | Externally blocked | Private PocketBase hooks exist; secure deployed HTTPS backend, email verification and access-control tests needed |
| Native iOS/Android | Externally blocked | Private Capacitor build scripts exist; SDK, signing and physical devices needed |
| AI semantic study, full audio coverage, native background playback, full sync, maps and commercial verification | Partially implemented | Full feature-by-feature audit and acceptance tests outstanding |

## Acquisition / provenance
No new dependency or competitor source acquired in R21. Existing upstream Perfect Freehand 1.2.3 MIT is retained. BSB publisher confirms CC0 audio: https://bereanbible.com/audio/ ; verify actual URL coverage and revision. Existing WEB recording manifest: https://ebible.org/eng-web/audio/ ; license/coverage review remains open. Native browser Web Speech and HTMLMediaElement retained to avoid unverified dependency expansion. Full SBOM and license audit outstanding.

## Initial benchmark evidence
- Blue Letter Bible: https://www.blueletterbible.org/android/ — lexicons, interlinear, commentaries, dictionaries, notebook tools; ADAPT2US needs comparable verified data quality and resource breadth.
- Digible: https://digibleapp.com/compare/blue-letter-bible — creative journaling; ADAPT2US has existing creative studio, physical stylus and workflow tests outstanding.
- Olive Tree: https://apps.apple.com/us/app/bible-study-app-by-olive-tree/id332615624 — side-by-side translations, resource guide and semantic search; ADAPT2US has partial equivalent, semantic retrieval outstanding.
- Competitor actual app/device testing, remaining competitors, accessibility and performance comparison: not completed. No superiority claim.

## Executed verification — same source in both candidates
Node v22.16.0: `node --test tests/reader-audio.test.mjs` — 4 passed, 0 failed. Git blob hashes matched local tested files in both repositories: model 82e49a0633d8d2ee494240848aa183e372e90603; tests 63fef7ebf9d7d62a3a1c8b44d9642e90535ae645. Coverage: grouping and voice preference; selected verse precedence; checkpoint validation; earlier verse navigation and single-verse isolation. UI, actual audio, sleep timer and integration remain untested. Public candidate CI run https://github.com/Bowc92/adapt2us-bible-web/actions/runs/47717962230 failed; step listing empty, log retrieval BlobNotFound. Direct container clone blocked by DNS; public site retrieval unsuccessful. No bypass of release gates. Draft PRs: https://github.com/Bowc92/adapt2us-bible-web/pull/1 and https://github.com/Bowc92/Adapt2us-bible/pull/2. Do not merge before passing acceptance checks.

Further benchmarks: Dwell (https://dwellapp.io/articles/pKptfvpD) — timer, speed, downloads; candidate adds timer, existing speed, no offline recording package. Logos (https://support.logos.com/hc/en-us/articles/23526184005261-Find-Answers-Faster-with-Smart-Search) — natural-language Scripture search; ADAPT2US semantic retrieval not verified. Digible (https://digibleapp.com/help/ipad) — canvas, stylus, stickers, photos, typed objects; hardware benchmark pending. Candidate is not a published 2.0 release.
