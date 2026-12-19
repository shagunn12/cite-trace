# CiteTrace — Database Design

**Status:** Initial design draft  
**Last updated:** 2026-12-16  
**Related documents:** [PRD.md](PRD.md) · [SYSTEM_DESIGN_ARCHITECTURE.md](SYSTEM_DESIGN_ARCHITECTURE.md)

## 1. Purpose and design boundaries

This document defines the proposed persistence model for CiteTrace V1. MongoDB is the system of record for authentication and application metadata. Qdrant is a derived search index for chunk vectors and payload. Private object storage holds uploaded source files and, if needed, intermediate extraction artifacts.

This is a logical design, not an applied schema or migration. The application currently writes `documents`, `document_parent_chunks`, and `document_chunks` records. Hosted Tigris uploads are implemented, but the actual bucket/credentials are not provisioned; collections and chunks remain implementation-specific and may need migration to match this proposal. Confirm the exact Better Auth adapter schema, indexes, Tigris bucket/credential configuration, vector dimensions, sparse encoder format, and queue implementation before production use.

## 2. Storage responsibilities

| Store | Authoritative data | Data that can be rebuilt |
| --- | --- | --- |
| MongoDB | Better Auth records; user settings; collections; document lifecycle and version; ingestion jobs; bounded query records | No MongoDB application record is rebuilt from Qdrant. |
| Qdrant | None for identity or lifecycle; serves indexed retrieval | All points can be rebuilt from source files plus versioned parser/chunk/encoder configuration. |
| Private object storage | Original uploaded bytes | Extracted text artifacts are optional and reproducible if parser behavior/version is retained. |

Never put full uploaded file bytes in MongoDB. Avoid treating Qdrant payload as the only copy of document ownership or lifecycle state.

## 3. MongoDB conventions

- Use BSON `ObjectId` for application `_id` values unless an integration requires another representation. Better Auth owns the IDs and shapes of its records; do not assume its IDs match application conventions without checking the adapter.
- Store timestamps as BSON UTC dates: `createdAt`, `updatedAt`, and state-specific timestamps.
- Use explicit schema/version fields for records that may evolve.
- Every user-owned record includes `ownerId`; repository methods require owner ID as an input and include it in the database predicate.
- Validate requests at the application boundary and add MongoDB JSON Schema validators for stable core document shapes where practical.
- Use MongoDB transactions only for related metadata writes that need atomicity. Do not call object storage, Qdrant, parsers, or AI providers inside a transaction.
- Keep records bounded. Store ingestion attempts and query evidence in separate records or capped/sanitized structures rather than unbounded arrays.

## 4. Proposed collections

### 4.1 Better Auth collections

Better Auth's MongoDB adapter manages its required user, session, account, and verification collections. Confirm exact names, field types, and required indexes from the pinned adapter version. Application code should reference the authenticated user ID through a single adapter-aware boundary rather than duplicate credentials or session state.

### 4.2 `user_profiles`

Optional application profile, separate from adapter-owned auth records.

```typescript
type UserProfile = {
  _id: ObjectId;
  authUserId: AuthUserId;       // Unique ID from Better Auth
  displayName: string | null;
  createdAt: Date;
  updatedAt: Date;
  schemaVersion: 1;
};
```

Do not store passwords, session tokens, provider secrets, or auth verification tokens here.

### 4.3 `collections`

Each user's document grouping. V1 may create a default collection at signup or let the user create one; this behavior is a product decision.

```typescript
type DocumentCollection = {
  _id: ObjectId;
  ownerId: AuthUserId;
  name: string;
  description: string | null;
  status: "ACTIVE" | "DELETING";
  documentCount: number;        // Optional denormalized UI count
  createdAt: Date;
  updatedAt: Date;
  schemaVersion: 1;
};
```

`documentCount` is a cache only; derive authoritative contents from `documents` queries and reconcile the count if retained.

### 4.4 `documents`

One record per uploaded source version. The record is the authority for ownership, original object, and ingestion state.

```typescript
type Document = {
  _id: ObjectId;
  ownerId: AuthUserId;
  collectionId: ObjectId;
  originalName: string;          // Display value, not an object path
  mediaType: "application/pdf" | "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    | "text/markdown" | "text/plain";
  extension: "pdf" | "docx" | "md" | "txt";
  byteSize: number;
  checksumSha256: string;
  storageProvider: "local" | "tigris";
  objectKey: string;             // Private stable key; never a signed URL
  sourceVersion: number;
  status: "UPLOADING" | "QUEUED" | "PROCESSING" | "READY" | "FAILED" | "DELETING" | "DELETED";
  indexStatus: "PENDING" | "INDEXING" | "READY" | "FAILED";
  failure: { code: string; message: string; retryable: boolean } | null;
  extractedCharacterCount: number | null;
  chunkCount: number | null;
  processingConfig: {
    parserId: string | null;
    parserVersion: string | null;
    chunkerVersion: string | null;
    embeddingModel: string | null;
    embeddingDimensions: number | null;
    sparseEncoder: string | null;
    qdrantCollection: string | null;
  };
  indexGeneration: number;       // Increments on explicit re-index/replacement
  createdAt: Date;
  updatedAt: Date;
  uploadedAt: Date | null;
  indexedAt: Date | null;
  deletedAt: Date | null;
  schemaVersion: 1;
};
```

The current synchronous implementation stores an application-generated string document ID, `collectionId: "default"`, `storageProvider`, ingestion `status`, and a separate `indexStatus`. After successful hybrid indexing it adds `embeddingModel`, `vectorCollection`, and `sparseEncoder` to the document and child chunk records. Treat the object-key/collection IDs in the production proposal as a migration target, not a claim that the local schema is already identical.

The local `document_parent_chunks` records hold larger structure-aligned context text and source metadata. `document_chunks` holds smaller child passages with `parentId` references; Qdrant embeds and retrieves the child, while search loads the corresponding parent from MongoDB for surrounding context. Keep child citation offsets/page references distinct from the parent span.

The application checks the file signature and allowlisted format; `mediaType` supplied by a browser is not trusted. Keep object keys opaque and scoped by an internal user/document identifier. The original filename is untrusted display text and must be escaped on render.

### 4.5 `ingestion_jobs`

Durable work state for extraction and indexing. A worker claims jobs using atomic state/lease updates.

```typescript
type IngestionJob = {
  _id: ObjectId;
  ownerId: AuthUserId;
  collectionId: ObjectId;
  documentId: ObjectId;
  sourceVersion: number;
  indexGeneration: number;
  state: "QUEUED" | "RUNNING" | "RETRY_WAIT" | "COMPLETED" | "FAILED" | "CANCELLED";
  stage: "VALIDATE" | "EXTRACT" | "CHUNK" | "ENCODE" | "INDEX" | "VERIFY" | null;
  attempts: number;
  nextAttemptAt: Date;
  leaseToken: string | null;
  leaseOwner: string | null;
  leaseExpiresAt: Date | null;
  heartbeatAt: Date | null;
  expectedChunkCount: number | null;
  indexedChunkCount: number | null;
  inputHash: string;
  error: { code: string; message: string; retryable: boolean } | null;
  createdAt: Date;
  updatedAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
  schemaVersion: 1;
};
```

Use a unique key for one current job generation per document source version. A deliberate re-index increments `indexGeneration`; an ordinary retry reuses that generation and its idempotency identity.

### 4.6 `query_runs`

Optional, privacy-conscious record for recent query history and quality/operations analysis. Retention and whether users can view/delete history must be decided before storing raw query or answer text.

```typescript
type QueryRun = {
  _id: ObjectId;
  ownerId: AuthUserId;
  collectionId: ObjectId;
  selectedDocumentIds: ObjectId[] | null;
  questionText?: string;          // Store only if product retention policy allows
  questionHash: string;
  answerText?: string;            // Avoid persisting by default unless history is required
  evidence: Array<{
    documentId: ObjectId;
    chunkId: string;
    citationId: string;
    rankDense: number | null;
    rankSparse: number | null;
    rankFused: number;
    sourceLocation: Record<string, unknown>;
  }>;
  retrievalConfig: { denseModel: string; sparseEncoder: string; rrfK: number; topK: number; reranker: string | null };
  answerConfig: { provider: string; model: string; promptVersion: string } | null;
  outcome: "ANSWERED" | "INSUFFICIENT_EVIDENCE" | "FAILED";
  timingsMs: { retrieval: number; rerank: number | null; generation: number | null; total: number };
  tokenUsage: { input: number | null; output: number | null } | null;
  createdAt: Date;
  schemaVersion: 1;
};
```

Do not store full retrieved passages in query history unless needed for a user-visible feature and covered by retention controls. Evidence references can be reloaded from Qdrant only after checking document ownership and readiness. This history is not required for the first end-to-end RAG slice.

### 4.7 `idempotency_records` (optional)

For mutation APIs where a client retry could create duplicate uploads or jobs, store a bounded command record keyed by `(ownerId, key)`, containing a request hash, resource ID, response status, and expiry. Decide whether this is needed when API contracts are designed. Never use client keys as authorization tokens.

## 5. Qdrant point and collection design

Use a Qdrant collection per environment and compatible vector schema, not per user. Tenant separation is enforced by payload filters and application authorization. A typical point represents one chunk.

```typescript
type ChunkPointPayload = {
  ownerId: string;
  collectionId: string;
  documentId: string;
  sourceVersion: number;
  indexGeneration: number;
  chunkId: string;
  chunkOrdinal: number;
  text: string;
  source: {
    pageStart: number | null;
    pageEnd: number | null;
    headingPath: string[];
    charStart: number | null;
    charEnd: number | null;
  };
  contentHash: string;
  chunkerVersion: string;
  embeddingModel: string;
  sparseEncoder: string;
};
```

The current local point payload is a smaller V1 subset: `ownerId`, `collectionId`, `documentId`, `chunkId`, `chunkIndex`, `parentId`, page range, heading path, and child passage text. Search first loads owner-owned MongoDB documents with `status: READY` and `indexStatus: READY`, then includes only those document IDs in the Qdrant filter. It loads parent context from MongoDB after retrieval. Source/index generations and content hashes are not yet stored in Qdrant.

The implemented local collection has an unnamed 1,024-dimensional cosine dense vector and a named sparse vector `bm25` with the IDF modifier. Each point writes the dense embedding and Qdrant BM25 inference input (`{ text, model: "qdrant/bm25" }`), plus the payload subset above. `ownerId` and `documentId` have Qdrant keyword payload indexes. Search applies the owner and selected-document filters on every branch and scopes sparse IDF corpus statistics to the authenticated owner. The local application marks older dense-only records stale through the `sparseEncoder` version field; they must be reindexed before current search will include them. The configured Qdrant service must support BM25 inference; owner-scoped IDF corpus queries are available from Qdrant v1.19. The single-document evaluation runner scopes its IDF corpus to that test document so adding unrelated documents does not change its scores.

- Point IDs are deterministic from document ID, source version, index generation, and chunk ordinal/content hash, or generated once and retained. The choice must make retries idempotent and replacement generations separable.
- Dense vector name/dimension and distance metric depend on the selected embedding model; create a new compatible collection or named vector during a model/dimension migration.
- Sparse vector representation depends on the selected encoder. Ensure query-time and indexing-time encoder compatibility.
- Create payload indexes for fields used in mandatory filters: `ownerId`, `collectionId`, `documentId`, `sourceVersion`, and `indexGeneration`.
- All query filters are built server-side and include owner and active document generation/state constraints. Never accept arbitrary Qdrant filters from clients.
- Retain content in Qdrant payload for returned evidence only if access is protected and deletion is reliable. Otherwise store chunk text in a separate chunk collection or private artifact store and use Qdrant payload for references. Select one approach before implementation; initial architecture favors payload text for fewer components.

RRF results do not need a separate persistent collection. Compute fused ranks per query and store only bounded references/configuration in optional query history.

## 6. Relationships and invariants

```mermaid
erDiagram
    AUTH_USER ||--o{ COLLECTION : owns
    AUTH_USER ||--o{ DOCUMENT : owns
    COLLECTION ||--o{ DOCUMENT : contains
    DOCUMENT ||--o{ INGESTION_JOB : processed_by
    DOCUMENT ||--o{ QDRANT_POINT : indexed_as
    AUTH_USER ||--o{ QUERY_RUN : submits
    COLLECTION ||--o{ QUERY_RUN : scopes
```

Enforce these invariants in application services and database predicates:

1. A collection's `ownerId` must match the authenticated user for every read or mutation.
2. A document's `ownerId` and `collectionId` must match its owning collection.
3. An ingestion job's owner, collection, document, and source version must agree with the referenced records.
4. Only a `READY` document with a verified active index generation is eligible for retrieval.
5. Qdrant points must carry the same owner/collection/document/version identity as their MongoDB document.
6. A stale worker cannot commit document readiness after its lease expires or a newer index generation starts.
7. A deleted/deleting document is excluded from retrieval immediately, even while physical cleanup is pending.

MongoDB does not enforce foreign keys. Use repository methods that verify owner-scoped references, and use transactions for document/collection counters only if needed. Avoid stale denormalized authorization data.

## 7. Index plan

Indexes below are proposed. Validate them against actual queries and MongoDB explain plans before hosted release.

| Collection | Index | Purpose |
| --- | --- | --- |
| Better Auth collections | Adapter-required indexes, confirmed for pinned version | Authentication/session lookups and uniqueness. |
| `user_profiles` | `{ authUserId: 1 }` unique | One profile per auth user. |
| `collections` | `{ ownerId: 1, createdAt: -1, _id: -1 }` | Owner collection listing. |
| `collections` | `{ ownerId: 1, name: 1 }` unique only if duplicate names are disallowed | Optional owner-scoped naming rule. |
| `documents` | `{ ownerId: 1, collectionId: 1, createdAt: -1, _id: -1 }` | Owner-scoped collection listing/pagination. |
| `documents` | `{ ownerId: 1, status: 1, updatedAt: -1 }` | Document status views and recovery. |
| `documents` | `{ objectKey: 1 }` unique | One logical document per private object key. |
| `documents` | `{ ownerId: 1, checksumSha256: 1, byteSize: 1 }` non-unique | Optional duplicate-upload detection; do not enforce uniqueness without product decision. |
| `ingestion_jobs` | `{ state: 1, nextAttemptAt: 1, createdAt: 1 }` | Worker queue scan. |
| `ingestion_jobs` | `{ state: 1, leaseExpiresAt: 1 }` | Expired lease recovery. |
| `ingestion_jobs` | `{ documentId: 1, sourceVersion: 1, indexGeneration: 1 }` unique | One job generation per document version. |
| `ingestion_jobs` | `{ ownerId: 1, createdAt: -1 }` | Owner-scoped job history if exposed. |
| `query_runs` | `{ ownerId: 1, createdAt: -1, _id: -1 }` | Owner query history pagination. |
| `idempotency_records` | `{ ownerId: 1, key: 1 }` unique | Safe mutation retries. |
| `idempotency_records` | `{ expiresAt: 1 }` TTL (optional) | Cleanup; expiry must not be a security or correctness clock. |

Do not add a TTL index to documents, jobs, or query history until retention is explicitly designed. MongoDB TTL deletion is asynchronous and must not implement authorization, queue timing, or user-visible deletion completion.

## 8. State and lifecycle

### Document lifecycle

```text
UPLOADING -> QUEUED -> PROCESSING -> READY
                              \-> FAILED -> QUEUED (explicit retry)
READY -> QUEUED (new index generation/re-index)
any non-deleted state -> DELETING -> DELETED
```

The API rejects retrieval for documents outside `READY`. On re-index, retain the old active generation until the new generation is indexed and verified, then switch the active generation and clean old points. The initial V1 may simplify this to temporarily mark the document unavailable during re-index if dual-generation consistency is too complex.

### Ingestion job lifecycle

```text
QUEUED -> RUNNING -> COMPLETED
                  \-> RETRY_WAIT -> RUNNING
                  \-> FAILED
QUEUED/RETRY_WAIT -> CANCELLED
```

Claims use atomic predicates on eligible state and time. Store a random lease token and expiry. Heartbeats and final commits must match the current token and generation. Expired jobs are recovered by a sweeper or claim query; attempts are bounded and errors categorized.

## 9. Upload, index, and deletion consistency

MongoDB, object storage, and Qdrant do not share a transaction. Use a staged workflow:

1. Create a document record in `UPLOADING` with an opaque object key.
2. Upload the object; verify byte size/checksum.
3. In a MongoDB transaction, move to `QUEUED` and insert the job. If the upload failed, mark the record failed and clean the object.
4. Worker writes Qdrant points idempotently and verifies indexing.
5. Worker conditionally marks the document `READY` using the current source version/index generation and valid lease.

For deletion:

1. Atomically mark document `DELETING`; this state immediately excludes it from new search filters.
2. Delete Qdrant points by server-built document/version filter; retry until confirmed.
3. Delete source and derived objects; retry until confirmed.
4. Mark `DELETED` and clear references or retain a minimal tombstone according to audit/retention policy.

Provide a reconciliation routine for stuck `UPLOADING`, expired `PROCESSING`, `DELETING`, and mismatched indexed counts. Reconciliation must be idempotent and must never delete a live document's data based on a partial check.

## 10. Privacy, retention, and backup

- Every tenant-owned MongoDB read/write uses `ownerId` in the query predicate, including resource lookups by `_id`.
- Never rely only on Qdrant filters for authorization; authorize in MongoDB first, then apply server-generated Qdrant filters.
- Avoid storing raw question/answer text by default until query-history behavior and retention are agreed. Operational logs use IDs and hashes where possible.
- Define retention for originals, extracted text, failed uploads, query history, and account deletion before hosted release.
- Back up MongoDB according to the selected managed service's options. Qdrant is derived and can be rebuilt, but keep a compatible snapshot/export strategy if rebuild cost becomes material.
- Keep development and production credentials and datasets separate. Do not commit credentials, local database dumps, or user documents.

## 11. Migration and schema evolution

- Start with versioned application migrations for indexes, validators, and any data backfills. Do not rely on an undocumented one-time setup script for production schema changes.
- Record migration ID, checksum, status, and timestamps in a `schema_migrations` collection if migration tooling does not already maintain them.
- Use additive/expand migrations before switching readers; remove old fields only after all deployed app/worker versions stop using them.
- Qdrant collection changes for vector dimensions/encoders should use a new collection or named vector, backfill from source, validate counts/quality, switch reads, then retire the old index.
- Keep parser, chunker, dense embedding, and sparse encoder versions with each document/index generation so stale points are detectable.

## 12. Decisions still open

- Confirm exact Better Auth MongoDB collection/index requirements for the chosen version.
- Decide default collection behavior and whether collection names must be unique per owner.
- Tigris is selected for hosted object storage and direct signed uploads are implemented; provision the account, private bucket, bucket-scoped credentials, CORS, and `pending/` expiration rule before deployment.
- Confirm BM25 inference and owner-filtered IDF corpus queries are supported by the configured Qdrant service; evaluate sparse retrieval quality against the benchmark.
- Set dense vector dimensions, distance metric, payload text policy, and point ID scheme after model/encoder selection.
- Decide whether query history is a V1 feature and what data it may persist.
- Start with MongoDB-backed durable jobs and a separate worker; select hosted worker runtime and tune leases, retries, and concurrency.
- Define concrete MongoDB schema validators and migration tooling during implementation planning.

This document describes a target data design. No database, Qdrant collection, object bucket, validator, or migration is created by documenting it.
