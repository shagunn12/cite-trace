# CiteTrace

Evidence-based research assistant built around retrieval-augmented generation (RAG).

## Local development

Requirements: Node.js 20.19.0 or newer, npm, and a MongoDB instance. The MongoDB Node.js driver 7.x requires Node.js 20.19.0 or newer.

```bash
npm install
cp .env.example .env.local
# Set BETTER_AUTH_SECRET to a random value of at least 32 characters.
# Set MONGODB_URI to your running MongoDB instance.
npm run dev
```

Generate a secret with `openssl rand -base64 32`. Then open [http://localhost:3000](http://localhost:3000) and create an account. Authentication uses Better Auth with MongoDB. The sign-in and sign-out flows are implemented; document ingestion and RAG query flows are not implemented yet. Email verification and password recovery are not enabled because email delivery is not configured.

For deployment, set `BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL` to the canonical HTTPS URL of the deployed app. Better Auth derives its trusted origins from those values and also includes Vercel's production/preview host variables. If the app uses additional domains, list them in `BETTER_AUTH_TRUSTED_ORIGINS` as comma-separated origins.

The optional Better Auth Infra dashboard integration uses `BETTER_AUTH_API_KEY`. Keep the project key in `.env.local` and deployment secrets; never commit it. The server installs the `dash` plugin and the browser client installs the Sentinel client plugin.

## Project documents

- [Product requirements](docs/PRD.md)
- [System architecture](docs/SYSTEM_DESIGN_ARCHITECTURE.md)
- [Database design](docs/DATABASE_DESIGN.md)
- [API design](docs/API_DESIGN.md)
- [Product status](PRODUCT_STATUS.md)

## Current technology direction

Next.js with TypeScript and the App Router. The local app now integrates Better Auth with MongoDB. Qdrant and Cloudflare R2 remain planned. Keep `.env.local`, credentials, and real user documents out of version control.
