# Manual baseline run

Copy this file for each evaluation run. Attach the downloaded JSON report and compare methods using the same indexed source revision and question set.

## Configuration

- Date/time:
- Source file and revision:
- Embedding model / dimensions:
- Qdrant collection:
- Chunker version / parent-child settings:
- Answer model:
- Dataset version:
- Retrieval top-k:
- Candidate depth per retrieval branch:
- RRF rank constant:

## Retrieval results

| Method | Hit@8 | MRR@8 | nDCG@8 | Notes |
| --- | ---: | ---: | ---: | --- |
| Dense |  |  |  |  |
| Sparse BM25 |  |  |  |  |
| Hybrid RRF |  |  |  |  |

### Question level

Keep the JSON report's per-question hit ranks. Add brief notes here only for failures or material ranking changes.

| Question ID | Dense rank | Sparse rank | RRF rank | Notes |
| --- | ---: | ---: | ---: | --- |

## Answer and citation review

Complete this section separately from retrieval-only metrics.

| Question ID | Answer (Pass / Partial / Fail) | Citation supports answer? | Notes |
| --- | --- | --- | --- |

## Summary

- Verified labels:
- Dense / Sparse / Hybrid Hit@8:
- Dense / Sparse / Hybrid MRR@8:
- Dense / Sparse / Hybrid nDCG@8:
- Answer Pass / Partial / Fail:
- Citation support rate:
- Main failure stage(s): extraction / chunking / retrieval / generation / citation / provider
- Follow-up change to evaluate:
