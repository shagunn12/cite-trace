# CiteTrace

Evidence-based research assistant built around retrieval-augmented generation (RAG).

## Local development

Requirements: Node.js 20.19.0 or newer, npm, a reachable MongoDB instance, and a Qdrant instance. Dense and hybrid retrieval also require a Cloudflare account with Workers AI access and an API token; sparse BM25 retrieval needs Qdrant only.

```bash
npm install
cp .env.example .env.local
# Set BETTER_AUTH_SECRET to a random value of at least 32 characters.
# Set MONGODB_URI to your running MongoDB instance.
npm run dev
```

Generate a secret with `openssl rand -base64 32`. Set `MONGODB_URI` to your reachable MongoDB instance. For dense or hybrid search, configure `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and `QDRANT_URL` (local Qdrant defaults to `http://127.0.0.1:6333`). Sparse BM25 search needs `QDRANT_URL`. The embedding model defaults to Cloudflare Workers AI's `@cf/baai/bge-m3`; its 1,024-dimensional vectors and Qdrant `qdrant/bm25` sparse vectors use the `citetrace_chunks_bge_m3_v1` collection. Qdrant must support BM25 inference, and version 1.19 or newer is required for owner-scoped IDF corpus filters. Restart the server after changing `.env.local`.

Open [http://localhost:3000](http://localhost:3000) and create an account. Upload PDF, DOCX, Markdown, or TXT files; CiteTrace extracts and cleans the text, builds larger structural parent contexts, then recursively splits child passages for embedding and search. If Cloudflare Workers AI and Qdrant are configured, uploads index both dense BGE-M3 and sparse BM25 representations automatically; otherwise use the document's Index action after configuring the services. Existing dense-only documents show **Needs indexing** until reindexed with BM25 vectors. Research defaults to dense+sparse retrieval fused with Reciprocal Rank Fusion (RRF), and also lets you compare dense-only or sparse-only search. It retrieves up to eight owner-scoped passages, asks Groq GPT-OSS 120B to answer from those passages and their parent context, and links citations to source passages. Use **Retrieval only** to skip Groq while comparing rankings. The Library page groups your documents by month and supports filename search, preview, indexing/retry, and deletion. Add `GROQ_API_KEY` to `.env.local` to enable answer generation; if Groq is unavailable or unconfigured, retrieved passages are still returned. A local-only benchmark compares dense, sparse, and hybrid retrieval on a labeled 33-question IoT PDF set without answer-generation calls; see [the evaluation guide](docs/evaluation/README.md). Citation ranks are checked against returned passages, but answer quality and citation support still need human review. Chunk sizes are provisional. Free-tier quotas vary and do not guarantee a fixed usage period. Email verification and password recovery are not enabled because email delivery is not configured.

For deployment, set `BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL` to the canonical HTTPS URL of the deployed app. Better Auth derives its trusted origins from those values and also includes Vercel's production/preview host variables. If the app uses additional domains, list them in `BETTER_AUTH_TRUSTED_ORIGINS` as comma-separated origins.

Authentication uses Better Auth email/password with MongoDB-backed sessions. The optional Better Auth Infrastructure integration is not enabled, so local sign-in does not require an Infrastructure API key.

## Project documents

- [Product requirements](docs/PRD.md)
- [System architecture](docs/SYSTEM_DESIGN_ARCHITECTURE.md)
- [Database design](docs/DATABASE_DESIGN.md)
- [API design](docs/API_DESIGN.md)
- [Product status](PRODUCT_STATUS.md)

## Current technology direction

Next.js with TypeScript and the App Router. The local app integrates Better Auth with MongoDB, stores originals in private local storage, and uses Cloudflare Workers AI BGE-M3 plus Qdrant BM25 for dense, sparse, and RRF hybrid retrieval. Groq GPT-OSS 120B generates evidence-grounded answers with links to retrieved passages. Cloudflare R2 and durable background ingestion remain planned. Keep `.env.local`, credentials, and real user documents out of version control.
