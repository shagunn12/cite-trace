# CiteTrace — Product Status

**Current stage:** The local RAG flow is implemented, including ingestion, cleaning, hierarchical chunking, Cloudflare BGE-M3 embeddings, Qdrant dense and BM25 sparse indexing, hybrid retrieval with RRF, grounded Groq answers, and the month-grouped Library. The benchmark control is removed from the Research workflow; Dense, Sparse, and Hybrid remain available. The private Tigris bucket is configured and verified with the local credentials, including signed upload, copy, read, and delete operations. Bucket CORS and one-day cleanup for abandoned `pending/` objects are configured. `main` is the Production release branch and `dev` is for development and Preview. Vercel and the custom domain are not yet configured or verified.
**Next milestone:** Create the Vercel project with `main` as Production and `dev` as Preview. Add the required production environment variables, allow Vercel's egress IPs in MongoDB Atlas, verify a Preview deployment, and connect `citetrace.site`. Synchronous ingestion is suitable for the current small V1 scope but should move to durable background jobs before broader use.
**Deployment target:** Vercel at `https://citetrace.site`, after Preview verification.
**Last updated:** 2026-12-19

## Product updates

### 2026-12-18 — Prepare hosted uploads and deployment

- Added direct browser-to-private-R2 uploads for hosted deployments, with short-lived signed upload URLs, owner-scoped pending object keys, object-size validation, promotion to permanent storage, and retry-safe deletion cleanup.
- Kept local development on private local-file storage. Hosted app uploads require all four R2 variables; incomplete R2 configuration fails with an actionable service error.
- Finalize and process each R2 file in its own request so multi-file batches do not all depend on a single function invocation. Set document upload and reindex routes to a 300-second maximum duration.
- Added [the deployment guide](docs/DEPLOYMENT.md) for private bucket setup, CORS, pending-object lifecycle, Vercel environment variables, Preview checks, and GoDaddy DNS.
- `npm run lint` and `npm run build` pass. The build logged failed Better Auth index creation because this runner could not connect to the configured Atlas cluster (`ECONNREFUSED`); live auth/database behavior is not verified.
- Live R2 upload is still pending; no R2 credentials, bucket, Vercel project, or domain connection are configured in this workspace. The Atlas allowlist must also cover Vercel's fixed egress addresses, not only the laptop IP.

### 2026-12-18 — Set release branch roles

- Created the GitHub `main` branch at the same release commit as `dev` (`10cc10b`). Keep `dev` as the development and Preview branch; use `main` for reviewed Production releases.
- Updated [the deployment guide](docs/DEPLOYMENT.md) to match this branch flow. No Vercel project or hosted object-storage resources have been provisioned yet.

### 2026-12-18 — Switch hosted object storage to Tigris

- Replaced the hosted Cloudflare R2 path with Tigris while keeping the AWS S3 SDK and the direct-to-storage upload flow. Local development continues to use private local-file storage.
- The hosted integration expects a private bucket, bucket-scoped credentials, Tigris's S3-compatible endpoint, and a one-day expiration rule for abandoned `pending/` uploads. Cloudflare Workers AI remains the embedding provider and is unrelated to file storage.
- Updated the deployment guide, environment example, API design, database design, system design, PRD, and README. Tigris account setup and bucket provisioning were completed on 2026-12-19; see the next update.

### 2026-12-19 — Provision and verify Tigris storage

- Created the private `citetrace` bucket using the local Tigris credentials.
- Configured browser `PUT` CORS for localhost and the CiteTrace domains, with `Content-Type` allowed and `ETag` exposed.
- Added a one-day lifecycle expiration rule for the `pending/` prefix.
- Verified bucket access and ran a temporary signed upload, metadata check, copy, read, and cleanup cycle. The temporary objects were removed successfully.
- Tigris credentials remain in `.env.local`; no secret values were printed or added to the repository. Vercel and domain setup remain outstanding.

### 2026-12-18 — Keep benchmark tooling out of the product workflow

- Removed the one-PDF retrieval benchmark panel from the Research workspace because it was evaluation tooling, not a user-facing feature. The saved run and metrics remain in `docs/evaluation/runs/` as project records.
- Kept the Dense, Sparse, and Hybrid retrieval choices in Research; Hybrid continues to use RRF.
- Improved Groq request-rejection messages to include the HTTP status and safe provider error code or parameter, so a rejected request can be diagnosed without exposing credentials or document content.

### 2026-12-18 — Correct the benchmark labels and verify PDF page citations

- Manual QA found that the first benchmark report incorrectly marked the Bluetooth/Wi-Fi comparison as missing because its table-shaped anchor did not match the extracted passage text. The labeled evidence was present in the PDF and appeared in manual search.
- Updated that question's evidence anchor to the source wording, then reprocessed the existing PDF in place. Its stale record had all 12 child passages labeled Page 1; it now reports 12 pages, 13 parent contexts, 34 child passages, and **Searchable** status. Search opens the Bluetooth/Wi-Fi passage at the correct **Page 10**.
- Reran the 33-question retrieval-only benchmark. Dense and hybrid each found 33/33 labeled evidence anchors; BM25 found 32/33. Hybrid ranked best overall by MRR@8 and nDCG@8. Its only competitor miss was BM25 on the GPS power-saving question; hybrid found that evidence.
- Saved the run details and downloaded JSON report in [the hybrid retrieval run record](docs/evaluation/runs/2026-12-18-hybrid-retrieval.md) and [benchmark report](docs/evaluation/runs/2026-12-18-hybrid-retrieval-seed-v2.json). This measures retrieval on one PDF, not answer accuracy or citation entailment.
- The local source record is corrected and searchable. Reprocessing was performed directly because an in-app reprocess action is not yet available.

### 2026-12-18 — Add BM25 and RRF retrieval evaluation

- Added Qdrant BM25 sparse indexing beside Cloudflare Workers AI BGE-M3 dense embeddings. Hybrid retrieval is the default and fuses up to 40 candidates per branch using RRF with `k=60`; dense-only and sparse-only modes remain selectable for comparison.
- Added a 33-question labeled IoT PDF benchmark. It compares evidence-anchor ranks and reports Hit@8, MRR@8, and nDCG@8 without making Groq answer-generation calls. The signed-in user can download a JSON run report.
- Added a retrieval-only option in Research to inspect modes without consuming Groq tokens. The benchmark route is authenticated and available only in local development.
- Existing dense-only documents are marked **Needs indexing** and must be reindexed before current search can use them. Manual QA reindexed the benchmark PDF and confirmed it is searchable. Owner-scoped IDF requires Qdrant v1.19+.
- Manual QA and code review passed the hybrid flow. The 33-question result is recorded in the newer run entry above.
- The dataset covers one PDF; add more documents, answerable/unanswerable questions, and cross-document cases before making broad quality claims.

### 2026-12-18 — Keep Groq as the V1 answer model and move to retrieval evaluation

- Retained Groq `openai/gpt-oss-120b` as the V1 answer generator based on the user's experience with the current integration.
- Set the next retrieval milestone to compare dense, sparse, and RRF retrieval on a broader labeled question set.
- The two pending answer checks were attempted from the current development runner, but it could not reach Groq. This network result does not establish provider health; review those cases through the local app when available.

### 2026-12-18 — Run the first live GPS RAG baseline

- Confirmed `IoT_Exam_Notes_SHORT.pdf` in the signed-in Library with **Searchable** status, then submitted all five seed questions through Research.
- All five evidence anchors appeared at rank 1 in the top-eight results. Four answers were generated and passed the expected-answer check; three were fully citation-supported, while one included an unsupported detail about the app retrieving cloud data.
- Groq reported its rate limit or available quota reached on the connectivity question, so that answer remains ungraded and must be retried. Full observations are in [the run record](docs/evaluation/runs/2026-12-18-live-baseline.md).

### 2026-12-18 — Keep generated answers to documented facts

- Moved fact-only rules into a system message: use explicit source facts, avoid inferred mechanisms or relationships, and prefer one short sentence using the source wording.
- Instructed the model to say when the supplied passages do not specify a requested detail and to cite support for each factual claim.
- Added server-side validation that rejects a sufficient answer with no citations. Citation presence still cannot guarantee entailment.
- Live verification of this prompt change is pending because Groq quota was reached during the baseline run.

### 2026-12-18 — Group uploaded documents in the Library

- Added an authenticated Library page that groups the signed-in user's documents by upload month and supports filename filtering.
- Kept document preview, indexing/retry, and deletion actions available from each Library row; each resource lookup is owner-scoped.
- Streamed request-time MongoDB content behind a Library skeleton and added an explicit session check before the owner-scoped query.
- The Library route and its live MongoDB behavior still need end-to-end verification.

### 2026-12-18 — Prepare the first RAG evaluation baseline

- Added a five-question seed set grounded in the GPS passage excerpt used during manual QA, with stable text anchors instead of version-specific chunk IDs.
- Added a manual protocol to record top-eight retrieval hits separately from answer correctness and citation support.
- The source file/version must be confirmed in the local Library before scoring; no baseline results have been recorded yet.

### 2026-12-18 — Grounded answers with source links

- Connected dense retrieval to Groq `openai/gpt-oss-120b` using server-side credentials and structured JSON output.
- Prompted the model to use only retrieved passages, treat document contents as untrusted input, and cite factual claims with retrieved passage ranks.
- The server rejects citations that do not map to retrieved results; the UI renders valid citations as links to the source passages.
- When no passages match, CiteTrace returns an insufficient-evidence response without a model call. If Groq is unavailable or not configured, search still returns the evidence with a clear generation notice.
- Code is implemented; live Groq behavior and answer quality have not been verified in this change. Citation rank checks do not verify whether a cited passage logically supports each claim.

### 2026-12-18 — Keep the generated answer visible

- Changed Groq output to include a structured `citationRanks` array instead of relying on inline `[1]` markers in the answer text.
- A concise answer is kept visible even if Groq omits source ranks; the UI labels that case and points users to the evidence.
- Collapsed the full retrieved-passage list by default so it does not overwhelm the answer. Citation links open the cited document passage directly.
- Manual QA with the satellite-count question still needs to be rerun.

### 2026-12-18 — Keep core authentication; remove Better Auth Infrastructure

- Kept Better Auth email/password authentication and MongoDB-backed sessions for account and document access.
- Removed the optional Dash and Sentinel integrations because their Infrastructure API key was rejected and these services are not required for RAG.
- Removed the Sentinel browser client, the unused Infrastructure dependency, and its environment setup instructions.

### 2026-12-17 — Dense embeddings and evidence retrieval foundation

- Added server-side OpenAI embeddings with configurable model/dimensions and a Qdrant dense collection with stable point IDs and owner/document payload filters.
- Changed chunking to structure-aware parent context units with recursively split child passages; child vectors drive retrieval, and the matching parent can be inspected as wider context. The starting size settings are provisional character targets pending question-based evaluation.
- Uploads attempt indexing when the services are configured; otherwise documents remain `PENDING`. Added authenticated index/retry action and visible indexing states.
- Added authenticated dense search that returns ranked source passages and page/heading metadata. The UI links each result to its document passage and does not show similarity as confidence.
- Document deletion now removes Qdrant points for indexed documents. Search only includes owner-owned documents whose index state is `READY`.
- Replaced the sample generated answer page with a clear notice: answer generation, citation validation, sparse retrieval, and RRF are still future work.
- Added local environment placeholders for OpenAI and Qdrant. End-to-end verification is blocked until MongoDB, Qdrant, and an embedding API key are available.

### 2026-12-17 — Document deletion and upload progress state

- Added owner-scoped, retryable document deletion for local originals and extracted chunk records; documents in `DELETING` are hidden from the workspace while cleanup runs.
- Added inline delete confirmation in the document list and preview.
- Added an accessible indeterminate progress bar and per-file skeleton rows during upload and synchronous extraction. It communicates work without inventing a percent complete.
- Deletion removes Qdrant points for indexed documents before deleting their chunk records.

### 2026-12-17 — Preserve PDF page locations and chunk word boundaries

- Replaced form-feed inference with `pdf-parse`'s per-page render callback, retaining actual page text and page number, including blank pages.
- PDF text items on the same visual line now receive spaces based on measured item positions; line transitions remain line breaks, reducing accidental joins such as `notesPage`.
- Chunk fallback boundaries now extend to a word boundary, and overlap starts align to word beginnings. Chunker version advanced to `boundary-aligned-3200-480-v3`.
- Existing uploaded records retain their prior chunks; reupload is needed to see corrected extraction/chunking until a reprocess action is added.

### 2026-12-17 — Inspectable text cleaning and chunk processing

- Added a versioned cleaning step after extraction: Unicode NFKC normalization, newline/space normalization, control-character removal, and conservative line-wrap hyphen repair. Uploaded originals are untouched.
- PDF extraction now retains original page numbering, including blank pages in source counts. Chunk boundaries prefer paragraph/line/sentence boundaries and retain Markdown heading paths.
- Persisted character/page/chunk processing metrics and surfaced them in the owner-scoped preview before embedding.
- `npm run lint` and `npm run build` pass; MongoDB Atlas access remains unavailable in the build environment, so persisted records need local verification.

### 2026-12-17 — Batch document upload and parser startup fix

- Fixed PDF parser package initialization by importing its library entry point rather than its self-test entry point, which was returning a Next.js HTML error instead of API JSON.
- Upload picker accepts multiple files; endpoint processes up to 10 files (20 MiB each, 100 MiB per batch), returns per-file results, and refreshes the workspace while preserving the summary.
- Client safely handles non-JSON server responses and displays an HTTP status plus recovery hint instead of a JSON parsing exception.
- `npm run lint` and `npm run build` pass. Atlas SRV lookup still fails in this build environment, so actual authenticated database persistence must be checked from the user's local dev server.

### 2026-12-17 — Local document ingestion and chunk preview

- Added authenticated multipart upload/list endpoints for PDF, DOCX, Markdown, and UTF-8 TXT, with a 20 MiB server-enforced file limit and private `.local-storage/` originals.
- Added PDF text extraction, DOCX extraction, conservative Unicode/whitespace cleanup, 800-token-equivalent character chunks with overlap, PDF page references, and Markdown heading paths.
- Replaced the workspace sample library with owner-scoped MongoDB documents and added a chunk preview page before embedding/indexing. Scanned PDFs report missing selectable text; OCR is deferred.
- Added optional Better Auth Infra plugin registration only when `BETTER_AUTH_API_KEY` is configured, preventing an unconfigured Dash plugin from blocking local workspace requests; added password visibility toggle.
- `npm run lint` and `npm run build` pass. The build environment could not resolve the configured MongoDB Atlas SRV hostname, so live authenticated persistence and upload behavior still need verification.
- Qdrant, embeddings, asynchronous durable ingestion jobs, deletion/retry handling, and R2 storage are not implemented.

### 2026-12-17 — Better Auth Sentinel protection registered

- Registered Better Auth Infra's `sentinel()` server plugin with credential-stuffing challenges after 3 failed attempts and blocks after 5; the `sentinelClient` remains enabled in the browser.
- Kept the `dash()` server plugin for the Infra dashboard.
- Added `BETTER_AUTH_API_KEY` to the environment template and documented that the generated Infra key belongs in local/deployment secrets.
- `npm run lint` and `npm run build` pass. Build output warns that `BETTER_AUTH_API_KEY` is missing, so Sentinel checks can fail open and Infra connectivity is not verified.
- The Better Auth dashboard project is still in onboarding. Connection verification requires a publicly reachable app URL; no deployment URL or temporary tunnel is configured yet. The generated key has not been added to `.env.local`.

### 2026-12-16 — Better Auth and MongoDB sign-in flow implemented

- Added Better Auth email/password signup and sign-in, protected workspace routes, session-aware account display, and sign-out.
- Added `.env.example` and local setup instructions. The sign-in screen explains when environment configuration or MongoDB availability is missing.
- MongoDB connection and real account creation have not been verified because no local MongoDB service or project environment values are configured.
- Email verification and password recovery are not enabled; they require an email delivery provider.
- `npm run lint` and `npm run build` pass. Live signup, sign-in, and logout remain unverified until MongoDB is configured.

### 2026-12-16 — Stitch design applied to local interface

- Retrieved the CiteTrace Stitch project screens and applied the research workspace, answer/evidence, document detail, and sign-in visual direction to the Next.js app.
- Replaced the placeholder “C” badge with the layered document-and-CiteTrace mark from Stitch, shared across app navigation and sign-in.
- Removed Institutional SSO and ORCID options from the sign-in design at the user's request; the screen now shows email/password only.
- Added shared navigation, responsive styling, citation/evidence presentation, document status rows, and a root redirect to the research workspace. Example papers and answer content are explicitly labeled as sample UI; controls are presentation-only.
- `npm run lint` and `npm run build` passed. The local browser showed the workspace, answer/evidence, document, and sign-in routes. Authentication, uploads, document parsing, persistence, and live RAG behavior remain unimplemented.

### 2026-12-16 — Local Next.js foundation scaffolded

- Added the Next.js 16 App Router application with TypeScript, ESLint, npm scripts, a CiteTrace starter screen, and local setup instructions.
- Kept the root documentation and `docs/` directory; no authentication, database connection, R2 bucket, upload flow, worker, or RAG behavior is implemented yet.
- `npm install` completed with zero reported vulnerabilities. Initial lint/build checks found a navigation lint issue and a build-time Google Fonts network dependency; both were corrected before final verification.

### 2026-12-16 — Initial product and technical design drafts prepared

- Drafted the CiteTrace product requirements, system architecture, MongoDB/Qdrant database design, and HTTP API design.
- Recorded V1 direction: multi-user document research assistant for PDF, DOCX, Markdown, and text files; questions over one or multiple documents; Better Auth; MongoDB for application records; Qdrant for dense/sparse retrieval with RRF; local development first and Vercel as the hosting target.
- Set initial infrastructure candidates: local private file storage behind an adapter, Cloudflare R2 for hosted object storage, and MongoDB-backed durable jobs claimed by a separate worker. These are design defaults, not provisioned services.
- User selected Cloudflare R2 for hosted object storage; local development will use the same storage interface with private local storage. No R2 bucket or credentials have been configured.
- Added the user-supplied embedding and generator model/cost estimates to the PRD as initial assumptions. Current model availability and pricing still need verification before implementation.
- Image and video ingestion remain future scope. Size limits and quality targets remain undecided.
- These documents are design drafts only. No application features, database collections, Qdrant indexes, storage buckets, or API endpoints have been implemented or verified.

## Completion overview

| Deliverable | Status | Notes |
| --- | --- | --- |
| Product requirements | Draft | [PRD.md](PRD.md); review and open decisions remain. |
| System design architecture | Draft | [SYSTEM_DESIGN_ARCHITECTURE.md](SYSTEM_DESIGN_ARCHITECTURE.md); providers and deployment details remain to be settled. |
| Database design | Draft | [DATABASE_DESIGN.md](DATABASE_DESIGN.md); no schema or indexes provisioned. |
| API design | Draft with local endpoints | [API_DESIGN.md](API_DESIGN.md) separates the current synchronous local API from the proposed hosted contracts. |
| Local application foundation | Implemented in code; end-to-end verification pending | Next.js workspace, grounded answer/evidence, document detail, month-grouped Library with filtering, and email/password authentication UI. |
| Authentication | Implemented; DB verification pending | Better Auth email/password, protected routes, session display, and sign-out. Requires configured MongoDB. |
| RAG ingestion and hybrid retrieval | Implemented; local flow manually verified | Parsing, cleaning, parent-child chunking, Cloudflare Workers AI embeddings, Qdrant dense + BM25 indexing/retry, owner-scoped dense/sparse/hybrid search, and RRF. The benchmark PDF was reprocessed and is searchable with corrected page 10 citation metadata. |
| Grounded answer generation and citation rank validation | Implemented; prompt update needs live verification | Groq answers from retrieved evidence; system instructions forbid unstated inferences, and the server rejects sufficient answers without citations. Citation rank checks do not prove entailment; the update needs a live rerun. |
| Sparse retrieval and RRF | Implemented; benchmarked on one PDF | Qdrant BM25 plus dense retrieval with RRF and selectable baselines. Dense and hybrid scored 33/33 Hit@8; BM25 scored 32/33. See the run record for ranking metrics and limits. |
| Manual RAG evaluation seed | Initial five-question run recorded | All five evidence anchors hit rank 1; answer/citation review remains separate. See [the run record](docs/evaluation/runs/2026-12-18-live-baseline.md). |
| Automated retrieval benchmark | Implemented and run locally | Authenticated local route compares 33 question anchors across dense, sparse, and hybrid modes without Groq. On the corrected, reindexed PDF, dense and hybrid each scored 33/33 Hit@8; BM25 scored 32/33. Detailed metrics and the JSON output are saved under `docs/evaluation/runs/`. |
| Hosted object storage | Implemented and verified locally | The private `citetrace` bucket, CORS, and one-day `pending/` expiration are configured. Signed upload, copy, read, and delete passed; production credentials still need to be added to Vercel. |
| Hosted deployment | Prepared; external setup pending | See [deployment guide](docs/DEPLOYMENT.md). Vercel project is not linked, no Preview has been deployed, and `citetrace.site` is not connected. |

## Backlog

| Priority | Work item | Status |
| --- | --- | --- |
| P0 | Review PRD scope and settle signup, collections, file limits, OCR, and query-history behavior. | Planned; open product decisions remain |
| P0 | Provision the private Tigris bucket, bucket-scoped credentials, CORS, and pending-object expiration rule. | Bucket, local credentials, CORS, and expiration are configured and verified; add production credentials in Vercel. |
| P0 | Create the Vercel project with `main` as Production and `dev` as Preview, add production environment variables, verify Preview, and attach `citetrace.site`. | Pending external account setup; follow [deployment guide](docs/DEPLOYMENT.md) |
| P1 | Move ingestion/indexing to durable background jobs with retries and observable job state. | Planned; current implementation is synchronous with a 300-second route maximum |
| P0 | Define local environment and Next.js application foundation. | Complete |
| P1 | Verify Better Auth sessions and owner-scoped document operations against configured MongoDB. | Implementation complete; live database verification pending |
| P1 | Verify authenticated upload, indexing, search, deletion, and Library interactions against live services. | Pending end-to-end verification |
| P1 | Run the five-question manual evaluation seed; record retrieval hit@8, answer correctness, and citation support. | Initial run recorded: 5/5 retrieval hits; four answers passed. Re-run tracker data flow after the fact-only prompt update and retry the fifth answer after Groq quota resets. See the run record. |
| P1 | Tune dense retrieval and parent/child chunk sizes using the baseline. | Keep provisional settings for now; recheck answers after the prompt update and complete the quota-blocked answer before tuning. |
| P1 | Reindex `IoT_Exam_Notes_SHORT.pdf` with BM25 vectors, then compare dense, sparse, and hybrid results. | Complete for the evaluation copy; reprocessed with correct 12-page metadata and confirmed Searchable |
| P1 | Run the 33-question retrieval benchmark and save its downloaded JSON report. | Complete for one PDF; report and run record saved under `docs/evaluation/runs/` |
| P1 | Review grounded answer faithfulness, citation support, and abstention behavior using representative supported and unsupported questions. | Pending live review; Groq remains the selected answer model |
| P2 | Add reranking if evaluation shows a worthwhile improvement. | Planned |
| P2 | Harden operations, privacy/deletion, monitoring, and verify Vercel plus worker deployment. | Planned |
