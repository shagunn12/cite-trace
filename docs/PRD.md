# CiteTrace — Product Requirements Document

**Status:** Draft for review  
**Product name:** CiteTrace  
**Description:** Evidence-based research assistant  
**Last updated:** 2026-12-16

## 1. Product overview

CiteTrace is a retrieval-augmented generation (RAG) research assistant. It lets people upload research and reference documents, ask questions about them, and receive answers grounded in passages retrieved from those documents. Answers should make it easy to inspect the supporting evidence and understand when the available sources do not support a confident answer.

The core product value is reliable retrieval and traceable answers. CiteTrace focuses on answering questions from a user's documents rather than acting as a general-purpose chatbot.

## 2. Problem

People working with several papers or reference documents need to find specific facts, understand relationships, and compare findings. Reading each document or searching them one at a time is slow. A fluent AI answer without clear source evidence is difficult to verify and may misstate what the documents say.

CiteTrace should make it faster to ask questions across a personal document collection while keeping the answer tied to inspectable source passages.

## 3. Goals

- Let users create accounts and maintain private document collections.
- Accept PDF, DOCX, Markdown, and plain text files in V1.
- Extract and index document content with enough metadata to cite the original source and location.
- Answer questions about one document or across multiple documents in a collection.
- Show citations that open the relevant source and passage or page when available.
- Clearly communicate when sources are missing, conflicting, or insufficient to answer.
- Make retrieval and answer quality measurable with a repeatable evaluation set.
- Build the application locally first, with an architecture suitable for deployment to Vercel.
- Demonstrate core RAG techniques, including dense and lexical retrieval with Reciprocal Rank Fusion (RRF); add reranking when evaluation supports its value.

## 4. Non-goals for V1

- Image and video ingestion or visual question answering.
- A general web search engine or autonomous research agent.
- Collaborative workspaces, organization administration, and enterprise role management.
- Guaranteed factual correctness or replacement for reading and verifying original sources.
- Supporting every document format, language, or very large archival corpus.
- Adding advanced retrieval components without measuring whether they improve results.

## 5. Users and primary use cases

### Primary users

Anyone who wants to ask questions across a private collection of research or reference documents.

### Use cases

1. Upload a paper and ask for a specific fact, method, limitation, or result, with a citation to the supporting passage.
2. Ask a question across several papers and see which sources support each part of the answer.
3. Compare how multiple documents describe a method, result, or limitation, including disagreements where evidence differs.
4. Inspect retrieved passages when an answer is incomplete or surprising.
5. See whether a document is uploading, processing, ready, or failed, and retry or remove it as appropriate.

## 6. V1 scope and requirements

### 6.1 Accounts and collections

- Users can register, sign in, and sign out.
- Each user can create and manage a private collection of documents.
- A user must never be able to access another user's documents, chunks, or answers.

### 6.2 Document ingestion

- Support PDF, DOCX, Markdown (`.md`), and plain text (`.txt`) files.
- Validate file type and configured size limits before processing.
- Extract text and useful source metadata, including filename and page or section location when the parser provides it.
- Split extracted text into retrievable chunks while retaining document identity and source location.
- Show ingestion states: queued/processing, ready, or failed, with a useful non-sensitive error and retry path.
- Detect unusable or empty extracted text and report that the document could not be indexed.
- Allow users to remove their documents and associated searchable content.

### 6.3 Question answering

- Users can ask natural-language questions about a selected document or their collection.
- Support questions that require synthesizing information across documents.
- Retrieve candidate passages using semantic and lexical search and combine rankings with RRF.
- The answer generator must be instructed to use retrieved evidence, preserve distinctions between sources, and abstain when evidence is inadequate.
- Answers include citations linked to source documents and passage/page locations where available.
- Users can inspect the evidence passages used to form an answer.
- If sources conflict, identify the conflict and cite each relevant source instead of silently choosing one.

### 6.4 Evaluation and quality

- Maintain a versioned, repeatable evaluation set of representative questions, relevant source passages, and expected answer characteristics.
- Measure retrieval quality separately from answer quality. Initial measures should include retrieval Recall@k or nDCG@k and citation/evidence coverage, plus a documented human review rubric for answer faithfulness and usefulness.
- Compare vector-only, lexical-only, and hybrid RRF retrieval on the same evaluation set.
- Record model, embedding, chunking, retrieval, and prompt configuration for each evaluation run so results can be reproduced.
- Do not claim production-grade quality until evaluation results and limitations are documented.

### 6.5 Local development and hosting

- The first usable version runs locally for development and review.
- Deployment target is Vercel, subject to confirming compatible choices for background ingestion, file/object storage, database, and provider limits.
- Keep provider credentials server-side and out of source control and client responses.
- Hosted deployment must use environment-specific configuration and protect user documents and derived data.

## 7. Product principles

- **Evidence first:** answers should make their supporting passages easy to check.
- **Honest uncertainty:** say when the collection does not contain enough evidence.
- **Visible retrieval:** let users inspect what the system retrieved.
- **Measured complexity:** retain advanced RAG steps only when evaluation shows a meaningful benefit.
- **Privacy by ownership:** every document and query is scoped to its owner.

## 8. Success measures

V1 is successful when:

- A new user can register, upload each supported format, and see a document become ready or receive an actionable failure state.
- A user can ask a question about one or several documents and receive an answer with working, relevant citations.
- Queries with no supporting evidence return a clear limitation rather than an invented answer.
- Cross-document questions preserve source attribution and surface conflicting evidence.
- The evaluation set can be run repeatedly, and the results distinguish retrieval behavior from generation behavior.
- The application runs locally and has a documented, verified deployment path to Vercel.

Numerical quality, latency, corpus-size, and cost targets are **TBD**. Set them after selecting the initial providers and establishing a baseline on representative documents.

## 9. Risks and constraints

- PDF parsing can fail on scanned or complex-layout papers. OCR is not included in V1 unless implementation research shows it is necessary; unsupported scans should be identified clearly.
- Hosted Vercel functions may not suit long-running ingestion. The architecture may need a queue and separate worker or managed background service.
- Model quality, token usage, and provider pricing can change. Keep model/provider choices configurable and measure cost and latency during evaluation.
- Citations can point to retrieved text without proving the generated claim is entailed. Evaluation and user inspection remain necessary.
- Document text may contain hostile instructions. Treat retrieved content as untrusted data and prevent it from overriding system instructions or triggering actions.
- Multi-user support raises privacy and deletion requirements from the first release; authorization must be enforced in every data access path.

## 10. Initial technology direction

These are proposed starting choices to make the project concrete. Confirm compatibility, cost, and operational fit during implementation planning.

| Area | Initial direction | Notes |
| --- | --- | --- |
| Web application | Next.js and TypeScript | Run locally during development; target Vercel for hosting. |
| Authentication | Better Auth with email and password | Use its MongoDB adapter; confirm account recovery and session configuration in system design. |
| Primary database | MongoDB | Store users, collections, document records, ingestion state, and query metadata. |
| Retrieval database | Qdrant | Store chunk representations and perform dense and sparse retrieval; combine ranked results with RRF. Validate sparse retrieval quality against the evaluation set. |
| Original files | Local private storage in development; Cloudflare R2 for hosting | Keep uploads outside MongoDB; use R2's S3-compatible API through a storage adapter. |
| Ingestion jobs | MongoDB-backed durable job records with a separate worker | Run a worker process locally and as a separate hosted worker; web requests enqueue work and return. Reassess the queue if measured load requires it. |
| AI services | Cloudflare Workers AI `@cf/baai/bge-m3` for embeddings; Groq `openai/gpt-oss-120b` for evidence-grounded answer generation | Quotas and access depend on current provider terms and account limits. Keep providers configurable and do not promise a fixed free-use period. |

### Initial ingestion defaults

- Maximum upload size: 20 MiB per file for V1; enforce on the server before persisting bytes.
- Accept PDF, DOCX, Markdown, and plain text. Scanned PDFs without selectable text are reported as unsupported in V1; OCR is deferred.
- Process synchronously for local development only, while recording ingestion state so work can move to a durable worker before hosted use.
- Store originals under private local storage outside `public/`; hosted storage uses the same adapter with a private Cloudflare R2 bucket.
- Preserve page numbers for PDF and heading/paragraph locations for text-like formats. Use versioned, overlapping chunks (initially 800 tokens with 120-token overlap) and evaluate before tuning.
- Clean conservatively: normalize Unicode and line endings, remove extraction control characters and repeated whitespace, and repair likely PDF line-wrap hyphenation. Preserve headings, source page numbers, punctuation, and the untouched original; show processing metrics and chunk previews.

### Selected model plan

| Role | Provider and model | V1 status |
| --- | --- | --- |
| Embeddings | Cloudflare Workers AI `@cf/baai/bge-m3` (1,024-dimensional dense vectors) | Used by current indexing and dense search. |
| Answer generation | Groq `openai/gpt-oss-120b` | Used by the search route to generate answers from retrieved evidence and return source citation references. |

Free-tier quotas can change, vary by account, and are not a guarantee of one or two weeks of daily use. Check current account limits before relying on the free allocation. The local implementation now supports dense BGE-M3, Qdrant BM25 sparse retrieval, and hybrid RRF. Retrieval quality remains under evaluation; the current 33-question set uses one IoT PDF and is not a broad quality guarantee. Dense-only documents must be reindexed to add sparse vectors before they can be searched by the current application.

## 11. Open decisions

- Whether public self-registration is enabled for the hosted release.
- Job queue/worker choices.
- Evaluate embedding and answer quality, latency, and actual account quotas before deployment; keep both providers replaceable.
- File size, per-user storage, and collection limits for V1.
- Whether scanned PDFs receive OCR in V1 or are reported as unsupported.
- Whether users can select a subset of documents per query in addition to searching a whole collection.
- Numeric quality, response-time, and cost targets after a baseline evaluation.

## 12. Proposed delivery sequence

1. Agree on this product scope and the open decisions needed for the first technical design.
2. Define system architecture, ingestion and retrieval flow, and evaluation approach.
3. Derive database and API designs from the agreed architecture.
4. Build a small end-to-end local RAG slice and establish a quality baseline.
5. Add hybrid retrieval with RRF and compare it with the baseline. (Implemented locally; live comparison is pending reindexing and a benchmark run.)
6. Add reranking or other advanced steps only when evaluation demonstrates value.
7. Harden multi-user privacy, ingestion reliability, observability, and deployment; then deploy to Vercel.

## 13. Initial release boundary

V1 is a multi-user web research assistant for PDF, DOCX, Markdown, and text documents. It supports single-document and cross-document questions, hybrid retrieval with RRF, inspectable citations, and a repeatable evaluation set. Image and video support are future work. The app is developed and reviewed locally before hosted deployment to Vercel.
