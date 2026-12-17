# CiteTrace

Evidence-based research assistant built around retrieval-augmented generation (RAG).

## Local development

Requirements: Node.js 20.19.0 or newer, npm, and a reachable MongoDB instance. Dense evidence search also requires a Qdrant instance and an OpenAI API key.

```bash
npm install
cp .env.example .env.local
# Set BETTER_AUTH_SECRET to a random value of at least 32 characters.
# Set MONGODB_URI to your running MongoDB instance.
npm run dev
```

Generate a secret with `openssl rand -base64 32`. Set `MONGODB_URI` to your reachable MongoDB instance. For dense search, configure `OPENAI_API_KEY` and `QDRANT_URL` (local Qdrant defaults to `http://127.0.0.1:6333`); the remaining embedding and collection settings have defaults in `.env.example`. Restart the server after changing `.env.local`.

Open [http://localhost:3000](http://localhost:3000) and create an account. Upload PDF, DOCX, Markdown, or TXT files; CiteTrace extracts and cleans the text, builds larger structural parent contexts, then recursively splits child passages for embedding and search. If OpenAI and Qdrant are configured, uploads index the child passages automatically; otherwise use the document's Index action after configuring the services. Evidence search returns matching child passages with their parent context and source locations. Current chunk sizes are provisional and should be selected with a question/evidence evaluation set. Answer generation, citation validation, sparse retrieval, and RRF are the next RAG milestones. Email verification and password recovery are not enabled because email delivery is not configured.

For deployment, set `BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL` to the canonical HTTPS URL of the deployed app. Better Auth derives its trusted origins from those values and also includes Vercel's production/preview host variables. If the app uses additional domains, list them in `BETTER_AUTH_TRUSTED_ORIGINS` as comma-separated origins.

The optional Better Auth Infra dashboard integration uses `BETTER_AUTH_API_KEY`. Keep the project key in `.env.local` and deployment secrets; never commit it. The server installs the `dash` plugin and the browser client installs the Sentinel client plugin.

## Project documents

- [Product requirements](docs/PRD.md)
- [System architecture](docs/SYSTEM_DESIGN_ARCHITECTURE.md)
- [Database design](docs/DATABASE_DESIGN.md)
- [API design](docs/API_DESIGN.md)
- [Product status](PRODUCT_STATUS.md)

## Current technology direction

Next.js with TypeScript and the App Router. The local app integrates Better Auth with MongoDB, stores originals in private local storage, and supports dense embedding and retrieval through OpenAI plus Qdrant. Cloudflare R2 and durable background ingestion remain planned. Keep `.env.local`, credentials, and real user documents out of version control.
