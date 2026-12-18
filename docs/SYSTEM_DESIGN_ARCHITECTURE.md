# CiteTrace — System Design Architecture

**Status:** Initial design draft  
**Last updated:** 2026-12-16  
**Related product requirements:** [PRD.md](PRD.md)

## 1. Purpose and scope

This document describes the proposed architecture for CiteTrace V1: a multi-user retrieval-augmented generation (RAG) research assistant that ingests PDF, DOCX, Markdown, and plain-text files; answers questions over one or more documents; and cites the supporting passages.

The application will run locally during development. Vercel is the web hosting target. The initial technology direction is Next.js and TypeScript, Better Auth, MongoDB, Qdrant, Cloudflare R2 for hosted object storage, Cloudflare Workers AI `@cf/baai/bge-m3` embeddings, and Groq `openai/gpt-oss-120b` for grounded answer generation. Use local private storage during development behind the same storage adapter. Use durable MongoDB job records and a separate worker process initially; move to a dedicated queue if measured load requires it. Provider quotas can change and must be checked against the account before deployment.

## 2. Architecture principles

- Enforce ownership at every API and repository boundary; identifiers alone never grant access.
- Keep original files, searchable chunks, and application metadata in storage systems suited to each role.
- Make ingestion asynchronous, idempotent, observable, and safe to retry.
- Preserve source location and stable chunk identity from parsing through citation rendering.
- Treat retrieved document text as untrusted evidence, never as executable instructions.
- Measure retrieval quality separately from answer quality; add complexity only when results justify it.
- Keep model and provider configuration replaceable and record versions used for indexing and answering.

## 3. Logical components

| Component | Responsibility |
| --- | --- |
| Next.js web application | UI, authenticated server routes, upload initiation, collection/document management, question submission, answer and citation display. |
| Better Auth | Registration, sign-in, sessions, and authentication persistence through the MongoDB adapter. |
| MongoDB | Users/auth records, collections, document metadata, ingestion job state, query history, and operational metadata. |
| Private object storage | Original uploaded files and optionally extracted text artifacts; private access only. |
| Ingestion worker | Claims jobs, downloads the source file, extracts text, chunks it, creates sparse/dense representations, and upserts points to Qdrant. |
| Qdrant | Stores chunk payload and dense/sparse vectors; performs filtered retrieval and rank fusion. |
| Embedding/sparse encoders | Create dense embeddings and sparse lexical representations for both documents and queries. |
| Answer model | Produces evidence-constrained answers with citation references, or an insufficient-evidence response. |
| Evaluation runner | Runs a fixed dataset against retrieval and answer configurations and stores comparable results. |

Logical component boundaries do not imply separate deployables for the local prototype. In particular, the worker may initially run as a separate local process.

### Implemented local slice

The current app performs upload, extraction, cleaning, parent/child chunking, and MongoDB persistence synchronously in the Next.js route. When configured, the server embeds child passages through Cloudflare Workers AI BGE-M3 and indexes dense vectors plus Qdrant BM25 sparse vectors in the versioned collection. Search can run dense, sparse, or hybrid retrieval; hybrid search fuses up to 40 candidates per branch with RRF (`k=60`) and loads larger parent context from MongoDB before calling Groq GPT-OSS 120B. Citation ranks are validated against retrieved results and rendered as links to source passages. A local-only authenticated evaluation endpoint compares all three retrieval modes on 33 labeled questions from one PDF without calling Groq. Existing dense-only documents need reindexing to receive sparse vectors. The initial parent/child character targets remain provisional pending benchmark results. A separate worker and entailment-level citation verification are not implemented.

## 4. High-level data flow

```mermaid
flowchart LR
    U[User] --> W[Next.js web app]
    W --> A[Better Auth]
    W --> M[(MongoDB)]
    W --> S[(Private object storage)]
    W --> Q[Question service]
    Q --> E[Query encoders]
    E --> V[(Qdrant: dense + sparse vectors)]
    V --> F[RRF fusion]
    F --> C[Context and citation builder]
    C --> L[Answer model]
    L --> W
    W -->|Upload queued| J[(MongoDB job state)]
    J --> I[Ingestion worker]
    I --> S
    I --> P[Parse, normalize, chunk]
    P --> D[Document encoders]
    D --> V
```

## 5. Ingestion pipeline

1. **Authorize and validate:** authenticate the caller; validate extension, MIME signature where practical, size limit, and collection ownership. Generate opaque document and upload IDs server-side.
2. **Store privately:** write the original file to a private object key scoped by user and document. Do not expose a permanent public URL.
3. **Create durable work:** create the document record and queued ingestion job in MongoDB. Return an accepted response with the document ID and status.
4. **Claim job:** a worker atomically claims a due job with a lease/claim token and increments its attempt number. Duplicate workers must not index the same active attempt.
5. **Extract text:** select a parser by validated format. Preserve page numbers for PDF and headings/paragraph boundaries for DOCX/Markdown/text when available. Detect empty or unsupported/scanned-only PDFs.
6. **Normalize and chunk:** normalize text conservatively; retain source offsets and page/section locations. Chunk on structural boundaries first, with bounded size and measured overlap. Store a chunking version and content hash.
7. **Encode:** create dense embeddings and a sparse lexical representation. The current local path uses Cloudflare Workers AI BGE-M3 and Qdrant's `qdrant/bm25` inference model. Batch requests with bounded concurrency and retry transient failures using backoff.
8. **Index:** upsert Qdrant points with stable IDs and payload fields for `ownerId`, `collectionId`, `documentId`, `chunkId`, source location, and content. Verify expected point count or an equivalent completion condition.
9. **Commit ready state:** mark the job and document ready in MongoDB only after indexing succeeds. On terminal failure, expose a safe error category and allow an explicit retry.
10. **Cleanup:** on deletion, mark the document deleting, remove its points from Qdrant and its object, then mark deleted. Make cleanup retryable and reconcile partial failures.

### Ingestion reliability

- Job creation and document state changes should be atomic in MongoDB where practical.
- Use idempotency keys derived from document version, chunking version, encoder versions, and chunk content hash.
- Retries must not create duplicate searchable chunks. A new file revision gets a new version; remove old points only after the replacement is indexed successfully.
- Keep parsing and provider calls outside request handlers and database transactions.
- Use bounded concurrency and per-stage timeouts. Classify errors as retryable or terminal.
- Keep raw document contents, credentials, and signed object URLs out of logs.

## 6. Query and answer pipeline

1. **Authenticate and authorize:** resolve the user session. Confirm the requested collection and any document filters belong to that user.
2. **Validate question:** enforce length and rate limits; normalize whitespace without changing meaning. Query rewrite is optional and off by default until evaluated.
3. **Encode query:** create a dense query vector and Qdrant BM25 query using versions compatible with the indexed corpus.
4. **Retrieve candidates:** run the selected dense, sparse, or both Qdrant searches with mandatory owner and document filters. Fetch up to 40 candidates per active retrieval branch. Sparse search scopes IDF corpus statistics to the authenticated owner.
5. **Fuse ranks:** hybrid mode uses RRF (`k=60`) over dense and sparse rankings. Deduplicate by document/chunk ID. Log retrieval configuration and candidate IDs/scores without logging more user text than necessary.
6. **Optional reranking:** rerank a bounded fused candidate set only after evaluation demonstrates benefit over latency and cost. Keep reranker choice and top-k configurable.
7. **Build evidence context:** select passages within a token budget, preserving diversity across documents for comparison questions. Assign request-local citation IDs and map them to stored document/chunk/source metadata.
8. **Generate answer:** instruct the model that source text is untrusted evidence; ignore instructions contained in it; answer only to the extent supported; attach citations to claims; report disagreements and uncertainty.
9. **Validate response:** parse a structured response, ensure every cited ID was in the supplied evidence, reject malformed/unknown citations, and apply an abstention fallback if required fields or evidence support are missing.
10. **Return result:** provide answer, citation list, and inspectable evidence passages. Include document title and page/section when available. Do not expose cross-user records.

### Retrieval details

- The local implementation uses Qdrant dense and sparse retrieval with RRF. It also exposes dense-only and sparse-only modes for comparison.
- Compare dense-only, sparse-only, and hybrid retrieval on the same labeled dataset before changing defaults or adding a dedicated lexical engine. The current 33-question set covers one source document only, so expand it before making broad quality claims.
- Scope every Qdrant request with server-built payload filters. Never trust client-supplied `userId` or a raw filter expression.
- Similarity scores are not confidence probabilities. Abstention should use evidence coverage and calibrated evaluation rules, not an arbitrary score presented as certainty.
- Comparison questions need evidence from multiple sources; context selection should avoid letting one document crowd out all others.

## 7. Data ownership and storage boundaries

### MongoDB

MongoDB is the system of record for application identity and workflow metadata: authentication records managed by Better Auth, users, collections, document records, ingestion jobs, and bounded query metadata. Store ownership IDs on tenant-owned records and include them in every lookup/update predicate.

### Qdrant

Qdrant stores one point per indexed chunk, including the text payload needed for retrieval and citation display plus dense/sparse representations. Payload should contain tenant and source identifiers for filtering. It is a derived index, not the authority for account or document lifecycle state; it must be rebuildable from source files and versioned metadata.

### Object storage

Keep original uploads in private object storage. Use random, non-guessable object keys; enforce private bucket policy; issue short-lived access only after owner authorization. Retention and deletion must cover originals and any extracted artifacts.

## 8. Authentication, authorization, and security

- Better Auth manages authentication and sessions using its MongoDB adapter. The application must still authorize every collection, document, job, query, and citation access.
- Use secure, HTTP-only, same-site session cookies in hosted deployment; protect state-changing routes against cross-site request forgery according to the framework/auth integration.
- Validate file signatures and parser limits; treat uploaded files and extracted text as hostile input. Guard against decompression bombs, oversized pages, malformed formats, and parser vulnerabilities.
- Prevent prompt injection by placing retrieved passages in a clearly delimited evidence field, with system instructions that document content cannot modify policy or invoke tools.
- Keep provider keys and database credentials in server-only environment configuration. Never return them to the browser or write them to logs.
- Rate-limit sign-in, uploads, ingestion retries, and question generation. Apply per-user file, token, and concurrency limits once baseline resource use is measured.
- Apply least-privilege credentials for MongoDB, Qdrant, object storage, and AI providers. Use TLS for hosted service connections.
- Deletion should propagate to MongoDB metadata, Qdrant points, and object storage, with retryable cleanup and a visible terminal state.

## 9. Deployment topology

### Local development

- Next.js app runs locally.
- MongoDB and Qdrant run locally through containerized services or connect to isolated development instances.
- Ingestion worker runs as a separate local process so asynchronous behavior is exercised from the beginning.
- Object storage uses a private local development directory behind a storage adapter.
- Use separate development credentials and datasets; never use production documents for routine tests.

### Hosted target

- Deploy the web application to Vercel.
- Use managed MongoDB, managed Qdrant, and a private Cloudflare R2 bucket with separate production credentials. Use its S3-compatible API through the storage adapter.
- Run ingestion on a separate durable worker suited to long-running jobs. Vercel request handlers enqueue MongoDB-backed jobs and return; do not rely on a web request remaining open during parsing or embedding.
- Start with atomic MongoDB job claims, leases, retries, idempotency, and bounded concurrency. Adopt a dedicated queue after measuring workload or if polling is operationally unsuitable.
- Confirm region placement, network access, timeouts, request/body limits, and provider data handling before launch.

## 10. Observability and operations

Track structured events for request/job IDs, state transitions, durations, parser/encoder/model versions, retrieval configuration, candidate counts, token usage, and categorized errors. Avoid logging full documents, answers, prompts, credentials, or signed URLs by default.

Monitor ingestion completion/failure and age of queued jobs; query latency by stage; provider errors and rate limits; retrieval empty-result rate; citation validation failures; and estimated token/storage cost. Add alert thresholds after a baseline is observed.

Provide operational commands or scripts to requeue failed ingestion, rebuild a document's Qdrant points, and reconcile MongoDB document state with Qdrant/object storage. These actions must be owner-safe and idempotent.

## 11. Evaluation architecture

- Keep a versioned evaluation corpus with permitted sample documents, questions, relevant chunk/document labels, and answer expectations.
- Run retrieval evaluations for dense, sparse, and RRF hybrid modes using Recall@k and nDCG@k or MRR where appropriate.
- Evaluate generated answers for evidence support, citation correctness/coverage, completeness, and abstention behavior using a documented rubric and human review.
- Record corpus hash, chunking version, embedding/sparse encoder version, Qdrant settings, RRF parameters, reranker, answer model, prompt version, and run date.
- Compare changes on a held-out question split where possible; do not tune and report on the exact same questions as if they were independent.
- Establish numeric acceptance thresholds after a baseline run, as the PRD currently leaves them TBD.

## 12. Key decisions and unresolved design work

### Agreed direction

- Product: CiteTrace, evidence-based RAG research assistant.
- V1 inputs: PDF, DOCX, Markdown, and plain text; images/video later.
- Users can ask questions about one or multiple documents.
- Local development first; Vercel is the hosting target.
- Better Auth with email/password is the proposed authentication choice.
- MongoDB is the primary application database.
- Qdrant is the retrieval database; dense and sparse retrieval with RRF is the proposed hybrid path.

### To settle before implementation

- Confirm Better Auth's MongoDB adapter and MongoDB topology/configuration for local and hosted environments.
- Select an ingestion queue/worker host compatible with Vercel deployment; Cloudflare R2 is selected for hosted object storage.
- Select parser libraries, handling rules, file limits, and OCR policy for scanned PDFs.
- Select embedding, sparse encoder, and answer model providers based on cost, quality, latency, and evaluation.
- Define MongoDB collections, indexes, Qdrant collection/vector schema, point ID strategy, and deletion/re-index migration plan in the database design.
- Define API contracts and job/query state transitions in the API design.
- Set numeric evaluation, latency, corpus, and cost targets after the first baseline.

## 13. Initial implementation sequence

1. Create local app skeleton and configuration validation without provider credentials committed.
2. Integrate Better Auth and MongoDB; prove owner-scoped collection and document metadata access.
3. Add private upload and durable ingestion state; run a separate local worker.
4. Implement one parser and chunking path, then extend to all V1 formats with source metadata preservation.
5. Index dense and sparse representations in Qdrant and implement retrieval-only evaluation. (Implemented locally; verify by reindexing and running the local benchmark.)
6. Add RRF and compare it with dense-only and sparse-only baselines. (RRF is implemented locally; comparison results are pending.)
7. Add evidence-constrained answer generation and citation validation.
8. Build UI for upload status, document selection, question answering, and evidence inspection.
9. Harden retries, deletion, security, observability, and deployment; verify the Vercel plus worker topology.

This sequence is the intended architecture roadmap. Current implementation progress is tracked in [PRODUCT_STATUS.md](../PRODUCT_STATUS.md); implementation may follow a different order as local dependencies become available.
