# CiteTrace — API Design

**Status:** Proposed V1 contracts with a partially implemented local API slice
**Last updated:** 2026-12-18
**Related documents:** [PRD.md](PRD.md) · [SYSTEM_DESIGN_ARCHITECTURE.md](SYSTEM_DESIGN_ARCHITECTURE.md) · [DATABASE_DESIGN.md](DATABASE_DESIGN.md)

## 1. Purpose and conventions

This document describes the proposed V1 HTTP API and identifies the implemented local and hosted upload paths. The Next.js server owns application routes and authentication integration. Better Auth exposes its own auth endpoints; application resources use the `/api/v1` prefix. Local and direct-to-Tigris uploads, list/delete, reindex, dense and sparse retrieval, RRF fusion, grounded answer generation, and a local retrieval benchmark are implemented. Collection CRUD, durable query resources, and worker operations remain proposals.

- Base path: `/api/v1`
- Content type: JSON except multipart upload requests, direct object-storage uploads, and the local document-processing NDJSON stream.
- Authentication: Better Auth session cookie; all resource routes require an authenticated session unless marked public.
- Authorization: derive `ownerId` from the session. Never accept it from request bodies or query parameters.
- IDs: opaque strings representing internal MongoDB IDs; clients must not infer authority from them.
- Timestamps: ISO-8601 UTC strings.
- Pagination: opaque cursor, stable ordering by `createdAt` descending and ID descending.
- Mutations: support an `Idempotency-Key` header for retriable create/submit operations.
- API versioning: breaking contract changes require a new version or a documented migration window.

## 2. Common response shapes

### Success envelope

```json
{
  "data": {},
  "meta": { "requestId": "req_..." }
}
```

List responses include `meta.nextCursor` (string or `null`). Async operations include a resource state and identifier. Do not return database internals, provider credentials, object keys, signed URLs beyond their intended upload/download response, or raw provider errors.

### Error envelope

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request could not be accepted.",
    "requestId": "req_...",
    "details": [{ "field": "name", "reason": "required" }]
  }
}
```

Error `details` are safe, bounded validation information. Do not disclose whether another user's resource exists.

| HTTP | Meaning |
| --- | --- |
| 400 | Invalid request shape or unsupported value. |
| 401 | Missing or invalid session. |
| 403 | Authenticated, but action is not permitted. |
| 404 | Resource absent or not visible to this user. |
| 409 | State or idempotency conflict. |
| 413 | Upload exceeds configured limit. |
| 415 | Unsupported file format. |
| 422 | Valid request but content cannot be processed (for example, empty extraction). |
| 429 | Rate or resource limit reached. |
| 500 | Unexpected internal failure; response contains no sensitive details. |
| 503 | A required dependency is temporarily unavailable. |

## 3. Authentication

Better Auth manages registration, sign-in, sign-out, sessions, and configured account recovery endpoints. Exact routes and payloads follow the pinned Better Auth configuration and are not duplicated here. Application routes read the verified session server-side and map its user ID to `ownerId`.

Candidate auth flows:

- `POST` registration/sign-in through Better Auth configured endpoints.
- `POST` sign-out through Better Auth.
- Session lookup through Better Auth client/server helpers; no custom endpoint unless the UI requires a sanitized `/api/v1/me` response.

Public self-registration and account recovery configuration remain product/deployment decisions. Every application route still checks ownership even when the user is authenticated.

## 4. Collections

### `POST /collections`

Create a collection.

Request:

```json
{ "name": "Machine learning papers", "description": "Optional description" }
```

Response `201`: `{ id, name, description, documentCount, createdAt, updatedAt }`.

### `GET /collections`

List the caller's collections. Query: `limit` (bounded) and `cursor` (optional).

### `GET /collections/:collectionId`

Return one collection only if owned by the caller.

### `PATCH /collections/:collectionId`

Update `name` and/or `description`. Reject empty names and unsupported fields.

### `DELETE /collections/:collectionId`

Proposed behavior: return `409 COLLECTION_NOT_EMPTY` unless the request explicitly opts into deleting contained documents, or define cascading deletion as the default. This behavior must be finalized before implementation because it schedules multi-store cleanup.

## 5. Documents and upload

### `POST /collections/:collectionId/uploads`

Initiate an upload for a supported PDF, DOCX, Markdown, or plain text file. The implementation may use server-proxied multipart upload or a short-lived signed upload target; the latter is returned only after owner authorization.

Request metadata example:

```json
{
  "fileName": "paper.pdf",
  "mediaType": "application/pdf",
  "byteSize": 812345,
  "checksumSha256": "hex-digest"
}
```

Response `201`:

```json
{
  "data": {
    "document": { "id": "doc_...", "status": "UPLOADING", "fileName": "paper.pdf" },
    "upload": { "method": "PUT", "url": "short-lived-url", "headers": {}, "expiresAt": "..." }
  },
  "meta": { "requestId": "req_..." }
}
```

If the server proxies upload, it may instead accept multipart bytes and return the queued document directly. Choose one flow when object storage is selected. Validate actual bytes, signatures, size, and ownership server-side; client metadata is advisory.

### Implemented local upload slice

- `POST /api/v1/documents` accepts multipart fields `files` or `file` for PDF, DOCX, Markdown, and UTF-8 TXT files up to 20 MiB each. It requires a Better Auth session, stores the original under ignored private `.local-storage/`, and persists the document plus traceable chunks in MongoDB.
- `GET /api/v1/documents` lists the caller's latest 100 documents and omits private storage keys.
- `DELETE /api/v1/documents/:id` marks an owned document `DELETING`, then removes its local or Tigris source object, Qdrant points, chunks, and MongoDB document record. Cleanup can be retried after a partial failure.
- `POST /api/v1/documents/upload-targets` validates an authenticated user's file metadata. In local mode it returns `{ "data": { "mode": "local" } }`; in hosted mode it returns owner-scoped document IDs, pending object keys, and one-hour signed Tigris `PUT` URLs. Signed URLs are private bearer capabilities and are returned only to the authenticated caller. The browser uploads each file directly to the private bucket.
- In hosted mode, the browser then sends one file at a time to `POST /api/v1/documents` as JSON metadata (`documentId`, `fileName`, `size`, `objectKey`). The server verifies that the pending key belongs to the signed-in owner and document, checks the stored object size, reads the bytes, validates and processes the actual file content, promotes it to `documents/`, and removes the pending copy. In local mode, the same endpoint accepts multipart fields `files` or `file`.
- The upload flow accepts up to 10 files per selection (20 MiB each, 100 MiB batch total). Local mode caps the request stream at 101 MiB (including multipart overhead) before parsing form data. Hosted processing uses one Vercel request per file. Successful local and hosted processing returns HTTP `200` with an `application/x-ndjson` stream containing per-file stage events (`extracting`, `cleaning`, `chunking`, `saving`, `indexing`), per-file results, and a final completion event. Validation failures before streaming use the standard JSON error shape and HTTP error status; per-file processing failures are included in the stream.
- This local implementation uses an implicit `default` collection and synchronous processing. It stores larger context units in `document_parent_chunks` and smaller child passages in `document_chunks`. If `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and `QDRANT_URL` are configured, upload embeds child passages with Cloudflare Workers AI `@cf/baai/bge-m3` and indexes the 1,024-dimensional dense vectors plus Qdrant `qdrant/bm25` sparse vectors; otherwise the document remains `indexStatus: PENDING`. Embedding/index failures are reported as `FAILED` without discarding the original or cleaned text. Search only includes documents indexed with the current dense model, sparse encoder, and collection; dense-only documents are marked stale and must be reindexed. The UI keeps search disabled until at least one current-format document has `indexStatus: READY`.
- `POST /api/v1/documents/:id/index` retries indexing for an owned, ready document. `INDEXING` is claimed conditionally so concurrent retries do not duplicate active work.
- `POST /api/v1/search` accepts `{ "question": "...", "documentIds": ["..."], "retrievalMode": "hybrid", "includeAnswer": true }`; `documentIds` is optional and narrows scope to an owner-verified subset. `retrievalMode` supports `dense`, `sparse`, or `hybrid` and defaults to hybrid. Dense retrieval uses Cloudflare Workers AI BGE-M3, sparse retrieval uses Qdrant BM25, and hybrid retrieval fuses up to 40 candidates per branch with Reciprocal Rank Fusion at `k=60`; all searches remain owner-filtered. The endpoint returns up to eight child passages and matching parent context from MongoDB. Unless `includeAnswer` is false, the server sends those passages and bounded parent context to Groq `openai/gpt-oss-120b`, requesting a concise answer and a separate structured list of supporting result ranks. Citation ranks must point to returned results; the UI links them to their source passages. With `includeAnswer: false`, the route skips Groq for retrieval-only comparisons. If no passages match, the endpoint returns an insufficient-evidence answer when answer generation is enabled. If answer generation is unconfigured or fails, it returns the evidence with `answer: null` and a safe `answerError`, so retrieval remains usable. The response does not treat vector similarity as confidence.
- `POST /api/v1/evaluations/retrieval` is local-development-only and authenticated. It accepts `{ "documentId": "..." }`, validates ownership and the `IoT_Exam_Notes_SHORT.pdf` source, then compares dense, sparse BM25, and hybrid RRF on the same 33-question seed set without calling Groq. Candidate results and BM25 IDF statistics are both scoped to the benchmark document so unrelated files do not change its ranking baseline. It returns Hit@8, MRR@8, nDCG@8, and question-level anchor ranks. The endpoint is disabled in production.

Successful local response shape:

```json
{
  "data": {
    "mode": "hybrid_rrf",
    "fusion": { "method": "RRF", "rankConstant": 60, "candidateLimit": 40 },
    "answer": {
      "text": "GPS estimates the tracker's location from satellite signals.",
      "insufficientEvidence": false,
      "citations": [1]
    },
    "answerError": null,
    "results": [
      {
        "rank": 1,
        "document": { "id": "doc_...", "fileName": "tracker-notes.pdf", "extension": "pdf" },
        "passage": {
          "chunkId": "chunk_...",
          "chunkIndex": 4,
          "pageStart": 2,
          "pageEnd": 2,
          "headingPath": ["GPS"],
          "text": "GPS estimates the tracker's location from satellite signals."
        },
        "context": { "text": "Parent passage context..." }
      }
    ]
  }
}
```

When generation fails, `answer` is `null` and `answerError` contains a safe `{ "code", "message" }` pair; the same response still includes `results`.
- Document deletion removes indexed Qdrant points before MongoDB child/parent chunks and private local file cleanup. Stale vector points from failed indexing are excluded because search derives the permitted document IDs from MongoDB.
- Entailment-level citation verification, durable ingestion jobs, collection CRUD, and idempotency keys remain unimplemented. See [the deployment guide](DEPLOYMENT.md) before configuring Tigris or Vercel.
- Each stored document records a cleaning version and bounded processing metrics (source/cleaned character counts, blank/retained pages, parent/child size targets, overlap, and chunker version). Owner-scoped document preview displays child passages and their context-unit relationship before embedding.
- PDF extraction uses the parser's per-page callback; every parent and child retains its source page. Chunk boundaries prefer Markdown heading/section, paragraph, line, sentence, and word boundaries, and child overlap starts are aligned to word boundaries. Current sizes are character-based starting settings, not final token-tuned values.
- PDFs without selectable text return `422 NO_EXTRACTABLE_TEXT`; OCR is not enabled.

### `POST /documents/:documentId/complete-upload`

For direct-to-storage uploads, verify the object exists and matches expected size/checksum, then atomically enqueue ingestion. Idempotent completion returns the existing state. Response `202`: sanitized document summary and current status.

### `GET /collections/:collectionId/documents`

List owner-scoped documents. Filters: `status`, `limit`, `cursor`. Include ID, original filename, format, size, status, safe error category, timestamps, extracted page/chunk counts when ready. Never return object keys.

### `GET /documents/:documentId`

Return a sanitized owner-scoped document detail.

### `GET /documents/:documentId/status`

Return ingestion status, stage, progress counts if available, retryability, and safe error information. Do not promise precise percentage unless the worker can measure it reliably.

### `POST /documents/:documentId/retry`

Retry a retryable failed ingestion job. Require an idempotency key; reject non-retryable or already-running states. Response `202` with job/document status.

### `DELETE /documents/:documentId`

Mark the document `DELETING` immediately so new retrieval excludes it, then enqueue idempotent cleanup of Qdrant points and stored files. Response `202` with deletion state. Status endpoint can report eventual `DELETED`.

### `GET /documents/:documentId/download`

After ownership validation, return a short-lived redirect or a short-lived signed URL for the original file. Do not persist the signed URL.

## 6. Question answering

The local app currently performs dense retrieval and grounded answer generation synchronously through `POST /api/v1/search`, documented above. The collection-scoped query resource below is a proposed hosted contract; it adds persistent query IDs, collection routing, and a richer citation shape that the local endpoint does not yet implement.

### `POST /collections/:collectionId/queries`

Submit a question scoped to a collection. Optional `documentIds` narrows the search to an owner-verified subset.

Request:

```json
{
  "question": "How do the papers compare on evaluation methodology?",
  "documentIds": ["doc_a", "doc_b"],
  "options": { "includeEvidence": true }
}
```

Response `200` for synchronous V1 query:

```json
{
  "data": {
    "queryId": "qry_...",
    "status": "COMPLETED",
    "answer": {
      "text": "...",
      "outcome": "ANSWERED",
      "citations": [
        {
          "id": "C1",
          "documentId": "doc_...",
          "fileName": "paper.pdf",
          "pageStart": 4,
          "pageEnd": 5,
          "headingPath": ["Methods", "Evaluation"],
          "chunkId": "opaque-chunk-id",
          "excerpt": "..."
        }
      ]
    },
    "retrieval": { "mode": "hybrid_rrf", "candidateCount": 18 },
    "timingsMs": { "retrieval": 120, "generation": 900, "total": 1050 }
  },
  "meta": { "requestId": "req_..." }
}
```

`outcome` is `ANSWERED` or `INSUFFICIENT_EVIDENCE`. Each citation ID must map to a passage actually supplied to the answer model. `excerpt` is bounded and sanitized. Do not expose raw vector scores as confidence.

If query execution must be asynchronous due to provider or hosting limits, return `202` with a query resource and provide `GET /queries/:queryId`. Keep this implementation choice open until latency and hosting behavior are measured.

### `GET /queries/:queryId`

Optional query-history endpoint, owner-scoped. Only implement if query history is a product feature and retention rules are decided. It returns stored sanitized data; it must not reconstruct a past answer from changed documents without indicating that it is a new run.

## 7. Health and operational endpoints

- `GET /api/health/live`: process is running; no dependency checks that make liveness flap.
- `GET /api/health/ready`: verify required config and dependency readiness; return a minimal status and appropriate `503` when not ready. Protect detailed diagnostics from public exposure.
- Worker operations (retry, reindex, reconciliation) should use authenticated internal tooling or queue operations, not public arbitrary job mutation endpoints.

## 8. Idempotency, concurrency, and retries

- Require `Idempotency-Key` for upload initiation, upload completion, ingestion retry, and any mutation whose network retry could create duplicate work.
- Scope keys to authenticated owner and operation. Store a canonical request hash; same key and same request replays the sanitized result, while same key with a different request returns `409 IDEMPOTENCY_KEY_REUSED`.
- Use conditional state transitions and job lease tokens for worker races. A duplicate completion or retry should not create parallel active jobs for the same document version/index generation.
- The client may poll status with backoff. Avoid tight polling and return `Retry-After` for rate limiting.
- Provider calls are not exactly-once. Use idempotent index point IDs, record attempt state, and reconcile ambiguous failures.

## 9. Security and privacy requirements

- Derive owner identity only from the validated server session.
- Every resource lookup includes both resource ID and owner ID, including nested collection/document relationships.
- Build Qdrant filters on the server from verified resources; do not accept raw filters or user IDs from clients.
- Check the collection belongs to the user before initiating upload, query, delete, or download.
- Use CSRF protections appropriate to cookie-authenticated mutation routes and same-site secure cookies in production.
- Apply request size, question length, per-user rate, and concurrent-job limits.
- Sanitize errors and excerpts; never return credentials, raw provider messages, storage keys, or internal stack traces.
- Avoid storing query/answer text until query-history retention has been chosen; default telemetry should use IDs and configuration metadata.

## 10. Contract decisions to settle

- Choose direct-to-object-storage or server-proxied uploads after selecting storage.
- Decide collection cascade deletion behavior.
- Decide whether queries are synchronous or return an asynchronous query resource.
- Decide whether query history is a V1 feature and define retention/export/deletion.
- Set upload limits, pagination bounds, question limits, and rate limits after baseline testing.
- Pin exact Better Auth endpoints/configuration and document any app-specific `/me` endpoint.
- Define detailed error codes and validation schema in shared API types during implementation.

No endpoint in this document is implemented merely by being specified here.
