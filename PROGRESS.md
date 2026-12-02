# Citebound — Zyrelyx Global AI Hackathon build log (times ET)

- 6:50 PM Dec 1: Re-verified live Devpost pages (overview, rules, dates, resources). Deadline Dec 7, 2026 12:00 AM EST (= 10:30 AM IST). $15,000 cash, 1 winner. No prize-payment terms published. Repo started (sprint window open since Dec 1 12:00 AM EST).
- 7:00–7:35 PM: Core agent (planner, 3 search tools, http retry/back-off, dedupe/cache, BM25 evidence, clause-level citation checker, conflicts, extractive + LLM composer), UI (kinetic hero, trace, wired citations, inspector, questions, conflicts, exports, sound cues muted by default). 81 unit tests pass; lint 0 warnings; typecheck clean. 30 Playwright headless-Chrome E2E (desktop + Pixel 7) pass with 0 console errors (2 flaked once from box memory, re-ran green).
- Pollinations keyless model refuses localhost origins (Turnstile), works from github.io; E2E mocks it.
- 7:37 PM: repo https://github.com/mogzz2008/citebound pushed; Pages via Actions (CI runs lint/type/unit/build/E2E first).
- Voice: /workspace/citebound-demo (12 lines, F5 clone, Whisper-checked). Box load ~100-290, so F5 is ~75x realtime; switched to nfe 16 from line 03.
- 8:13 PM: all 12 narration lines done in Mohammad's cloned voice (F5, Whisper WER 0.00 on every line; 06 re-run after an OOM kill). 155 s of speech.
- 8:20 PM: v1 recording (live site, 1080p screencast, 0 console errors) composed → 2:30. Text small at 1080p and long near-static stretches, so re-recording at 1.5x DPI with eased camera zoom/pan (tools/record-demo.mjs + citebound-demo/compose2.py).
- ~8:45 PM: v2 video done (camera zoom, 153 s, -14.5 LUFS, 0 console errors): /workspace/citebound-demo/citebound-demo-1080p.mp4 (+ .srt). Self-check found narration gaps (08→09 4.9 s) and static stretches → v3 re-record with tighter timings + camera drift.
- 9:05 PM: v3 recordings crash Chrome renderer (box global OOM kills from other agents; the pipeline itself runs fine in node: 6.6 s, 4 supported). Recorder timeouts raised to 150 s, committed 8e6af81, CI+Pages green. citebound-demo/rec_retry.sh waits for >4.5 GB free and retries up to 4x. v2 stays the fallback.
