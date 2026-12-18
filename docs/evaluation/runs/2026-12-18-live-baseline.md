# Manual baseline run — 2026-12-18

## Configuration

- Date/time: 2026-12-18, Asia/Kolkata (exact start time not captured)
- Source file and revision: `IoT_Exam_Notes_SHORT.pdf`; Library document ID `380009ac-f28f-49ce-88bf-9605ac8cd9f1`; uploaded 2026-12-17; 54 KiB; Library reported 1 PDF page and 12 passages, status **Searchable**. App checkout commit: `3f43507`. Source file checksum was not recorded.
- Embedding model / dimensions: `@cf/baai/bge-m3` / 1024
- Qdrant collection: `citetrace_chunks_bge_m3_v1` (default; no local override)
- Chunker version / parent-child settings: `structure-aware-parent-child-3200-1200-160-v1`; 3,200-character parents, 1,200-character children, 160-character overlap
- Answer model: `openai/gpt-oss-120b`
- Retrieval top-k: 8

## Results

| Question ID | Evidence in top 8? | Best rank | Answer (Pass / Partial / Fail) | Citation supports answer? | Notes |
| --- | --- | ---: | --- | --- | --- |
| gps-satellite-count | Yes | 1 | Pass | Yes | Answer: “The GPS module receives signals from at least four satellites.” Citations at ranks 1 and 3; the linked source passages contain “at least 4 satellites.” |
| gps-output-fields | Yes | 1 | Pass | Yes | Answer included latitude, longitude, speed, and time. Rank 1 citation points to the source passage stating those fields. |
| tracker-data-flow | Yes | 1 | Pass | Partial | Answer correctly described GPS → microcontroller → cloud → live map. It additionally said the app “retrieves” the data; the source says it is visible on the app map but does not specify retrieval mechanics. |
| gps-module-and-board | Yes | 1 | Pass | Yes | Answer named NEO-6M and Arduino/ESP32. Rank 1 supports both; the additional rank 4 citation only corroborates NEO-6M. |
| tracker-connectivity | Yes | 1 | Fail (generation unavailable; correctness not gradable) | N/A | Retrieved evidence included “Wi-Fi (ESP) or GSM (SIM800L)” at rank 1, but the UI reported: “Groq's rate limit or available quota was reached. Try again later.” No answer or citation was generated. |

## Summary

- Verified labels: 5/5 anchors confirmed in the matching Searchable Library document.
- Evidence Hit@8: 5/5 (100%); every anchor appeared at rank 1.
- Answer Pass / Partial / Fail: 4 Pass / 0 Partial / 1 generation failure (the fifth answer was not gradable for correctness).
- Citation support rate: 3/4 generated answers fully supported (75%); one answer had a minor unsupported retrieval-mechanics detail. The fifth answer had no citation.
- Main failure stage(s): provider / generation — Groq reported a rate-limit or available-quota failure on `tracker-connectivity`.
- Follow-up change to evaluate: Re-run `tracker-data-flow` after the fact-only answer prompt change and retry `tracker-connectivity` after Groq quota is available. Compare both with this pre-change baseline; then expand the evaluation set beyond this five-question GPS smoke test.

## Run notes

The document detail page showed the cited `#passage-1` content as Passage 2 in the viewer, including the GPS output fields, tracker data flow, and component list. The `#passage-11` citation opened the final summary passage, which confirms NEO-6M and the four-satellite minimum. The Library's “1 page” count and embedded “Page 1” through “Page 12” text labels were both observed; page metadata should be checked separately if physical PDF pagination matters.
