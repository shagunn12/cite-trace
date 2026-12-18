# CiteTrace RAG evaluation

This is the initial manual baseline for checking retrieval and answer quality separately. It is a small seed set from the GPS section of `IoT_Exam_Notes_SHORT.pdf`, based on the passage excerpt surfaced during prior manual QA. It is not representative of the full product corpus yet.

## Before you run it

- Confirm the same source document, or a matching revision, is in your Library.
- Confirm its index status is **Searchable**.
- Sign in and use the Research page. The current app searches all of the signed-in user's indexed documents.
- If the source file or page content differs, update `seed-v1.jsonl` with the actual source name, page, and evidence text before scoring. Do not count a label as a retrieval miss until its evidence anchor is confirmed in the indexed source.

## Run procedure

1. Record the date, embedding model, Qdrant collection, chunker version, and answer model in the run template.
2. Submit each question from `seed-v1.jsonl` through Research.
3. Expand **Retrieved evidence**. Mark an evidence hit if a top-eight passage contains the listed evidence anchor or an equivalent passage from the same page.
4. Score the generated answer against `expectedAnswer`: **Pass**, **Partial**, or **Fail**. Do not require exact wording.
5. Check each displayed citation in the source document. Mark whether it supports the answer; record **N/A** if the answer has no citation.
6. Record the result in [run-template.md](run-template.md). Keep the retrieved rank and short notes so failures can be diagnosed.

## Read the results

- **Evidence Hit@8** = questions with a relevant passage in the first eight results ÷ questions with verified source labels.
- **Answer pass rate** = answers scored Pass ÷ questions with verified source labels. Report Partial separately.
- **Citation support rate** = answers whose cited passages support their claims ÷ answers with citations.
- If the expected passage is missing from the top eight, inspect extraction, page mapping, chunk boundaries, and dense retrieval first.
- If the passage is present but the answer is wrong or incomplete, inspect generation context and prompt behavior.
- If the answer is right but the citation does not support it, record a citation failure. Rank membership alone is not proof of entailment.

Run the same set again after any chunking or retrieval change. This five-question set is only an initial smoke baseline from one source; add questions from other document types and cross-document comparisons before drawing broad quality conclusions or tuning RRF.
