# CiteTrace deployment guide

This guide prepares the `main` release branch and `dev` preview branch for Vercel and the `citetrace.site` domain. Work on `dev` and review its Preview deployment; merge approved releases into `main` for Production. It does not contain credentials. Keep all keys in the Vercel environment-variable settings; never commit them or paste them into chat.

## Current readiness

- The app has a hosted Cloudflare R2 upload path. Files are uploaded directly from the browser to private R2, then processed one at a time by the app.
- Local uploads continue to use private `.local-storage/` files.
- R2, Vercel, and the custom domain still need to be provisioned and verified. The app is not live yet.
- Ingestion and indexing still run synchronously in a Vercel Function. The route allows up to 300 seconds; durable background jobs remain a future reliability improvement.
- The benchmark panel is removed from the Research screen. Dense, Sparse, and Hybrid (RRF) remain available. Benchmark scripts and reports are kept as development evaluation records.

## 1. Create a private R2 bucket

1. In Cloudflare, open **R2 Object Storage** and create a private bucket for CiteTrace.
2. Create an R2 S3 API token scoped to that bucket with **Object Read & Write** permissions. These S3 credentials are different from the Workers AI API token used for BGE-M3 embeddings.
3. Record the R2 account ID, bucket name, access key ID, and secret access key in a password manager. Do not enable public bucket access.
4. Add this CORS policy to the bucket, adjusting the origins only if the app will use different hostnames. Cloudflare documents origin patterns and browser-upload CORS in its [R2 CORS guide](https://developers.cloudflare.com/r2/buckets/cors/):

```json
[
  {
    "AllowedOrigins": [
      "http://localhost:3000",
      "https://citetrace.site",
      "https://www.citetrace.site"
    ],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

5. Add a lifecycle rule to expire objects under the `pending/` prefix after one day. The app promotes completed uploads to `documents/`; the lifecycle rule removes abandoned uploads if a browser closes before processing finishes. See [R2 object lifecycles](https://developers.cloudflare.com/r2/buckets/object-lifecycles/).
6. When testing Vercel Preview uploads, add that Preview deployment's exact HTTPS origin to `AllowedOrigins`. Avoid `https://*.vercel.app`, which trusts preview hosts across unrelated Vercel accounts.

## 2. Create the Vercel project

1. In Vercel, import the GitHub repository `shagunn12/cite-trace`.
2. Set the **Production Branch** to `main`. Vercel should create Preview deployments for changes pushed to `dev`; do day-to-day development on `dev` and merge reviewed changes to `main` when ready for Production.
3. Keep the framework preset as Next.js and the Node.js runtime. The app uses Node APIs for PDF/DOCX parsing, MongoDB, and R2.
4. Before deploying, check MongoDB Atlas network access. The laptop IP allowlist entry does not authorize Vercel Functions. Use [Vercel Static IPs](https://vercel.com/docs/connectivity/static-ips) or Secure Compute and allow only their displayed egress IPs in Atlas; Vercel documents Static IPs for Pro and Enterprise. If Better Auth's MongoDB index setup runs during a Vercel build, enable Static IP routing for builds too or provision the required indexes before deployment. Do not use `0.0.0.0/0` to work around the allowlist. If that network feature is unavailable, choose a hosting/network setup with a fixed, allowlisted route to Atlas before production.
5. Add the required environment variables below. Set production secrets in the **Production** scope; use separate development values in Preview when practical. Never reuse the local `BETTER_AUTH_SECRET` for production: generate a separate 32-byte value with `openssl rand -base64 32` directly in your terminal and paste it into Vercel's secret field.
6. Deploy a Preview first. Test signup/sign-in, a document upload larger than 4.5 MiB, indexing, Dense/Sparse/Hybrid search, citations, and deletion. Fix any failed checks before promoting a production deployment.
7. Enable Fluid Compute for the project if it is not enabled. The upload/index route sets a 300-second maximum; Vercel plan and runtime limits still apply. Confirm the current [Vercel Function limits](https://vercel.com/docs/functions/limitations). Background jobs should replace synchronous ingestion before larger workloads or higher traffic.

### Required Vercel environment variables

Use `.env.example` as the source of truth for names. Production needs:

| Variable | Production value |
| --- | --- |
| `MONGODB_URI` | MongoDB Atlas connection URI for the CiteTrace database; Atlas must allow the Vercel static egress IPs used by this project. |
| `MONGODB_DATABASE` | `citetrace` unless using another database name. |
| `BETTER_AUTH_SECRET` | A new production-only random secret of at least 32 characters. |
| `BETTER_AUTH_URL` | `https://citetrace.site` after the domain is attached. |
| `NEXT_PUBLIC_APP_URL` | `https://citetrace.site` after the domain is attached. |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID used for Workers AI. |
| `CLOUDFLARE_API_TOKEN` | Workers AI token with permission to call the BGE-M3 embedding model. |
| `CLOUDFLARE_EMBEDDING_MODEL` | `@cf/baai/bge-m3`, unless intentionally changing embedding models and rebuilding the Qdrant collection. |
| `QDRANT_URL` | Reachable HTTPS Qdrant cluster URL. |
| `QDRANT_API_KEY` | Qdrant cluster API key. |
| `QDRANT_COLLECTION` | `citetrace_chunks_bge_m3_v1`, matching the existing collection and embedding dimensions. |
| `GROQ_API_KEY` | Groq API key. |
| `GROQ_MODEL` | `openai/gpt-oss-120b`, unless intentionally changing the answer model. |
| `R2_ACCOUNT_ID` | Cloudflare account ID for the R2 S3 endpoint. |
| `R2_BUCKET` | Private bucket name from step 1. |
| `R2_ACCESS_KEY_ID` | Bucket-scoped R2 S3 access key ID. |
| `R2_SECRET_ACCESS_KEY` | Matching bucket-scoped R2 S3 secret. |

Do not set `BETTER_AUTH_API_KEY`; the optional Better Auth Infrastructure integration was removed. Email verification and password recovery are not configured because no email provider is connected.

## 3. Attach the domain

1. In the Vercel project's **Settings → Domains**, add `citetrace.site` and `www.citetrace.site`.
2. Use the exact DNS records Vercel displays for this project. Add them in GoDaddy's DNS settings; do not guess the target values, because Vercel may show project-specific records.
3. Choose `citetrace.site` as the canonical domain and configure `www.citetrace.site` to redirect to it in Vercel.
4. Wait for Vercel to verify DNS and issue the HTTPS certificate. Then confirm `https://citetrace.site` loads and sign-in remains on that host.
5. Once production domain and variables are set, merge the verified `dev` commit into `main` to deploy it to Production.

## 4. Production verification checklist

- Sign up, sign in, refresh a protected page, and sign out.
- Upload one PDF larger than 4.5 MiB and one small DOCX, Markdown, or TXT file. Confirm each appears in Library and progresses through extraction, cleaning, chunking, saving, and indexing.
- Confirm source files are private in R2 and indexed passages appear only for the owning account.
- Ask one supported question and one question not covered by the documents. Check answer wording and citations against the passages.
- Compare Dense, Sparse, and Hybrid retrieval; confirm a Groq quota/rate-limit error still leaves retrieved evidence inspectable.
- Delete an indexed document and confirm it disappears from the Library and no longer appears in search.
- Verify the production deployment uses `citetrace.site`, HTTPS, the production MongoDB/Qdrant services, and the private R2 bucket.

## Known production follow-up

The synchronous route can process a document for up to five minutes and can be terminated by the hosting platform if that duration is exceeded. Before broad use, move parsing, chunk persistence, and vector indexing into durable background jobs with retryable job state. Add monitoring and email delivery before depending on password recovery or production support workflows.
