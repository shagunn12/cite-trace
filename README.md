# CiteTrace

Evidence-based research assistant built around retrieval-augmented generation (RAG).

## Local development

Requirements: Node.js 20.19.0 or newer, npm, a reachable MongoDB instance, and a Qdrant instance. Dense evidence search also requires a Cloudflare account with Workers AI access and an API token.

```bash
npm install
cp .env.example .env.local
# Set BETTER_AUTH_SECRET to a random value of at least 32 characters.
# Set MONGODB_URI to your running MongoDB instance.
npm run dev
```

Generate a secret with `openssl rand -base64 32`. Set `MONGODB_URI` to your reachable MongoDB instance. For dense search, configure `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and `QDRANT_URL` (local Qdrant defaults to `http://127.0.0.1:6333`). The embedding model defaults to Cloudflare Workers AI's `@cf/baai/bge-m3`; its 1,024-dimensional vectors use the separate `citetrace_chunks_bge_m3_v1` Qdrant collection. Restart the server after changing `.env.local`.

Open [http://localhost:3000](http://localhost:3000) and create an account. Upload PDF, DOCX, Markdown, or TXT files; CiteTrace extracts and cleans the text, builds larger structural parent contexts, then recursively splits child passages for embedding and search. If Cloudflare Workers AI and Qdrant are configured, uploads index the child passages automatically; otherwise use the document's Index action after configuring the services. The Research page retrieves up to eight owner-scoped passages, asks Groq GPT-OSS 120B to answer from those passages and their parent context, and links citations to source passages. The Library page groups your documents by month and supports filename search, preview, indexing/retry, and deletion. Add `GROQ_API_KEY` to `.env.local` to enable answer generation; if Groq is unavailable or unconfigured, retrieved passages are still returned. Citations are checked against returned passage ranks, but answer quality still needs evaluation against a representative question set. Chunk sizes are provisional, and sparse retrieval plus RRF are not implemented yet. See [the evaluation guide](docs/evaluation/README.md) for the initial manual baseline. Free-tier quotas vary and do not guarantee a fixed usage period. Email verification and password recovery are not enabled because email delivery is not configured.

For deployment, set `BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL` to the canonical HTTPS URL of the deployed app. Better Auth derives its trusted origins from those values and also includes Vercel's production/preview host variables. If the app uses additional domains, list them in `BETTER_AUTH_TRUSTED_ORIGINS` as comma-separated origins.

Authentication uses Better Auth email/password with MongoDB-backed sessions. The optional Better Auth Infrastructure integration is not enabled, so local sign-in does not require an Infrastructure API key.

## Project documents

- [Product requirements](docs/PRD.md)
- [System architecture](docs/SYSTEM_DESIGN_ARCHITECTURE.md)
- [Database design](docs/DATABASE_DESIGN.md)
- [API design](docs/API_DESIGN.md)
- [Product status](PRODUCT_STATUS.md)

## Current technology direction

Next.js with TypeScript and the App Router. The local app integrates Better Auth with MongoDB, stores originals in private local storage, and supports dense embedding and retrieval through Cloudflare Workers AI BGE-M3 plus Qdrant. Groq GPT-OSS 120B generates evidence-grounded answers with links to retrieved passages. Cloudflare R2 and durable background ingestion remain planned. Keep `.env.local`, credentials, and real user documents out of version control.
