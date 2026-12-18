# Hybrid retrieval benchmark — 2026-12-18

## Run configuration

- Run time: 2026-12-18 20:14 IST (2026-12-18 14:44 UTC)
- Source: `IoT_Exam_Notes_SHORT.pdf`, 12 PDF pages
- Dataset: `seed-v2.jsonl`, 33 questions
- Document status: Searchable after in-place reprocessing; 13 parent contexts and 34 child passages
- Embeddings: Cloudflare Workers AI `@cf/baai/bge-m3` (1,024 dimensions)
- Sparse encoder: Qdrant `qdrant/bm25`
- Qdrant collection: `citetrace_chunks_bge_m3_v1`
- Retrieval: top 8; RRF rank constant 60; 40 candidates per retrieval branch
- Chunker: `structure-aware-parent-child-3200-1200-160-v1`
- Answer generation: not run; this benchmark measures retrieval only and does not call Groq

## Results

| Method | Hit@8 | MRR@8 | nDCG@8 | Notes |
| --- | ---: | ---: | ---: | --- |
| Dense | 33/33 (100%) | 0.8207 | 0.8662 | All labeled evidence appeared in the top eight. |
| Sparse BM25 | 32/33 (97.0%) | 0.8687 | 0.8947 | Missed `gps-adaptive-power-saving`. |
| Hybrid RRF | 33/33 (100%) | **0.9192** | **0.9401** | Highest MRR and nDCG in this run. |

For the Bluetooth/Wi-Fi power comparison, the corrected evidence anchor ranked 4th in dense results, 3rd in BM25, and 2nd in hybrid results. The first run had treated this as a miss because the expected anchor represented a table layout rather than the extracted source wording. The label now matches the passage text.

## Source page correction

Manual QA found that the existing MongoDB record had stale metadata: it listed one PDF page and assigned all 12 stored child passages to page 1. The PDF parser now extracts all 12 pages separately. The existing document was reprocessed in place, creating 13 parent contexts and 34 child passages, then reindexed. Manual search confirmed the Bluetooth/Wi-Fi passage opens at **Page 10** and the document is Searchable. No duplicate document was created.

## Interpretation and limits

- Dense and hybrid both found all 33 labeled evidence anchors. Hybrid ranked evidence best overall by MRR@8 and nDCG@8; it did not improve Hit@8 over dense for this run.
- BM25 missed one question that hybrid retrieved. This is a useful signal for this dataset, not proof that hybrid is universally better.
- This is retrieval-only evaluation on one PDF. It says nothing about generated answer correctness, citation entailment, multi-document behavior, other file types, or unsupported-question abstention.
- The corrected run used the same one-document source and current Qdrant index for all three methods. Full per-question ranks and configuration are in [the JSON report](2026-12-18-hybrid-retrieval-seed-v2.json).
