# CiteTrace — Product Status

**Current stage:** Product and technical design drafts prepared; application implementation has not started.  
**Next milestone:** Review and settle the initial product/API/architecture decisions, then build a small local end-to-end RAG slice.  
**Deployment target:** Vercel after local validation.  
**Last updated:** 2026-12-16

## Product updates

### 2026-12-16 — Initial product and technical design drafts prepared

- Drafted the CiteTrace product requirements, system architecture, MongoDB/Qdrant database design, and HTTP API design.
- Recorded V1 direction: multi-user document research assistant for PDF, DOCX, Markdown, and text files; questions over one or multiple documents; Better Auth; MongoDB for application records; Qdrant for dense/sparse retrieval with RRF; local development first and Vercel as the hosting target.
- Set initial infrastructure candidates: local private file storage behind an adapter, Cloudflare R2 for hosted object storage, and MongoDB-backed durable jobs claimed by a separate worker. These are design defaults, not provisioned services.
- Image and video ingestion remain future scope. Specific AI providers/models, size limits, and quality targets remain undecided.
- These documents are design drafts only. No application features, database collections, Qdrant indexes, storage buckets, or API endpoints have been implemented or verified.

## Completion overview

| Deliverable | Status | Notes |
| --- | --- | --- |
| Product requirements | Draft | [PRD.md](PRD.md); review and open decisions remain. |
| System design architecture | Draft | [SYSTEM_DESIGN_ARCHITECTURE.md](SYSTEM_DESIGN_ARCHITECTURE.md); providers and deployment details remain to be settled. |
| Database design | Draft | [DATABASE_DESIGN.md](DATABASE_DESIGN.md); no schema or indexes provisioned. |
| API design | Draft | [API_DESIGN.md](API_DESIGN.md); no endpoints implemented. |
| Local application scaffold | Not started | No app code exists yet. |
| RAG ingestion and retrieval | Not started | No parser, embeddings, Qdrant collection, RRF query, or answer generation implemented. |
| Evaluation dataset and harness | Not started | Quality targets and baseline remain open. |
| Hosted deployment | Not started | Vercel is the target; hosting path not yet verified. |

## Backlog

| Priority | Work item | Status |
| --- | --- | --- |
| P0 | Review PRD scope and settle signup, collections, file limits, OCR, and query-history behavior. | Planned |
| P0 | Choose object storage, ingestion queue/worker, embedding/sparse encoder, and answer model. | Planned |
| P0 | Define local environment and app skeleton with server-only configuration. | Planned |
| P1 | Implement Better Auth and owner-scoped MongoDB collections/documents. | Planned |
| P1 | Implement private upload, asynchronous ingestion, parsing, chunking, and status/retry flow. | Planned |
| P1 | Index dense and sparse chunk representations in Qdrant; measure dense, sparse, and RRF retrieval. | Planned |
| P1 | Implement evidence-grounded answers with validated citations and insufficient-evidence behavior. | Planned |
| P1 | Create evaluation corpus, harness, and baseline quality report. | Planned |
| P2 | Add reranking if evaluation shows a worthwhile improvement. | Planned |
| P2 | Harden operations, privacy/deletion, monitoring, and verify Vercel plus worker deployment. | Planned |
