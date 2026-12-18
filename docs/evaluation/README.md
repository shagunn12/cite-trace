# CiteTrace RAG evaluation

This evaluation separates retrieval quality from answer quality. `seed-v1.jsonl` records the original five-question GPS smoke baseline. `seed-v2.jsonl` expands the same source PDF to 33 labeled questions across GPS, sensors, IoT architecture, cloud services, Bluetooth, and warehouse monitoring. It broadens topic coverage, but it still represents one document and one file type.

## Before you run it

- Upload `IoT_Exam_Notes_SHORT.pdf` to your signed-in Library.
- Reindex it after the hybrid retrieval update. Existing dense-only documents show **Needs indexing** until their BM25 vectors are added.
- Confirm its index status is **Searchable**.
- Sign in and open Research. The local benchmark button appears when this source is searchable.
- If the source content changes, update `seed-v2.jsonl` from the actual indexed source before scoring. Do not count a label as a retrieval miss until its evidence anchor is confirmed in the document.

## Run procedure

1. On Research, choose **Retrieval only** when comparing methods. This skips Groq answer generation.
2. Click **Run benchmark** for the 33 labeled questions. The runner issues the same questions through dense retrieval, Qdrant BM25, and their RRF fusion, all scoped to the selected user's document. For consistent single-document comparisons, the BM25 IDF statistics are scoped to that benchmark document too.
3. Download the JSON report and record its date, embedding model, sparse encoder, Qdrant collection, chunker version, top-k, and RRF rank constant in the run template.
4. Review the per-question ranks. A hit means a top-eight passage contains that question's evidence anchor after whitespace and case normalization.
5. For answer quality, switch off **Retrieval only** and use the chosen retrieval mode. Compare the answer to `expectedAnswer`, then open every citation and confirm it supports the answer.
6. Save the JSON report under `docs/evaluation/runs/` with a date and retrieval configuration in its filename. Keep previous runs unchanged.

## Read the results

- **Hit@8** = questions with an evidence anchor in the first eight results ÷ questions with verified source labels.
- **MRR@8** = mean reciprocal rank of the first evidence anchor, with zero for a miss.
- **nDCG@8** = normalized discounted gain for the single labeled evidence anchor per question.
- **Answer pass rate** = answers scored Pass ÷ questions with verified source labels. Report Partial separately.
- **Citation support rate** = answers whose cited passages support their claims ÷ answers with citations.
- Compare dense, sparse, and hybrid scores on the same questions and index generation. A higher score on this one-source set is a signal for follow-up, not proof of general improvement.
- If the expected passage is missing from the top eight, inspect extraction, page mapping, chunk boundaries, and each retrieval branch before changing chunk sizes.
- If the passage is present but the answer is wrong or incomplete, inspect generation context and prompt behavior.
- If the answer is right but the citation does not support it, record a citation failure. Rank membership alone is not proof of entailment.

Run the same set again after any chunking or retrieval change. This 33-question set comes from one PDF; add more source documents, formats, cross-document questions, and answerable/unanswerable cases before drawing broad quality conclusions or tuning RRF.
