import { readFile } from "node:fs/promises";
import path from "node:path";
import { connection } from "next/server";
import { MongoError, type Document as MongoDocument } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import { getServerSession } from "@/lib/server-session";
import { compareQdrantModes, currentIndexStatus, EMBEDDING_MODEL, QDRANT_COLLECTION, SPARSE_ENCODER, VectorConfigError, VectorServiceError, vectorServicesConfigured } from "@/lib/vector-index";

interface BenchmarkDocument extends MongoDocument {
  _id: string;
  ownerId: string;
  originalName: string;
  status: string;
  indexStatus: string;
  embeddingModel?: string;
  vectorCollection?: string;
  sparseEncoder?: string;
}

interface EvaluationQuestion {
  id: string;
  sourceFile: string;
  sourcePage: number;
  question: string;
  expectedAnswer: string;
  evidenceAnchor: string;
  category: string;
}

export async function POST(request: Request) {
  await connection();
  if (process.env.NODE_ENV === "production") return Response.json({ error: { code: "EVALUATION_LOCAL_ONLY", message: "The retrieval benchmark is available in local development only." } }, { status: 404 });

  let session;
  try { session = await getServerSession(); }
  catch { return Response.json({ error: { code: "AUTH_UNAVAILABLE", message: "Authentication is unavailable." } }, { status: 503 }); }
  if (!session) return Response.json({ error: { code: "UNAUTHORIZED", message: "Sign in to run the retrieval benchmark." } }, { status: 401 });

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 4 * 1024) return Response.json({ error: { code: "REQUEST_TOO_LARGE", message: "Benchmark requests must be 4 KiB or smaller." } }, { status: 413 });
  let input: unknown;
  try { input = JSON.parse(await readBodyWithLimit(request, 4 * 1024)); }
  catch (error) {
    if (error instanceof Error && error.message === "BODY_TOO_LARGE") return Response.json({ error: { code: "REQUEST_TOO_LARGE", message: "Benchmark requests must be 4 KiB or smaller." } }, { status: 413 });
    return Response.json({ error: { code: "INVALID_JSON", message: "Send a valid JSON request." } }, { status: 400 });
  }
  if (!input || typeof input !== "object" || Array.isArray(input) || typeof (input as { documentId?: unknown }).documentId !== "string") {
    return Response.json({ error: { code: "INVALID_REQUEST", message: "Choose the indexed benchmark document." } }, { status: 400 });
  }
  const documentId = (input as { documentId: string }).documentId;
  if (documentId.length < 1 || documentId.length > 100) return Response.json({ error: { code: "INVALID_DOCUMENT_ID", message: "The selected document ID is invalid." } }, { status: 400 });
  if (!vectorServicesConfigured()) return Response.json({ error: { code: "VECTOR_SERVICES_NOT_CONFIGURED", message: "The benchmark needs Cloudflare Workers AI and Qdrant configured in .env.local." } }, { status: 503 });

  try {
    const db = await getDatabase();
    const document = await db.collection<BenchmarkDocument>("documents").findOne({ _id: documentId, ownerId: session.user.id });
    if (!document || document.originalName !== "IoT_Exam_Notes_SHORT.pdf" || document.status !== "READY") {
      return Response.json({ error: { code: "BENCHMARK_SOURCE_UNAVAILABLE", message: "The selected source must be your ready IoT_Exam_Notes_SHORT.pdf document." } }, { status: 404 });
    }
    if (currentIndexStatus(document) !== "READY") {
      return Response.json({ error: { code: "BENCHMARK_SOURCE_NEEDS_INDEXING", message: "Reindex this document before running the benchmark. It needs the current dense and BM25 vectors." } }, { status: 409 });
    }

    const seedPath = path.join(process.cwd(), "docs", "evaluation", "seed-v2.jsonl");
    const seedText = await readFile(seedPath, "utf8");
    const questions = seedText.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line) as EvaluationQuestion);
    if (!questions.length || questions.length > 50 || questions.some((question) => question.sourceFile !== document.originalName || !question.evidenceAnchor)) {
      return Response.json({ error: { code: "INVALID_BENCHMARK_DATA", message: "The local benchmark dataset is missing or has invalid labels." } }, { status: 500 });
    }

    const comparisons = await compareQdrantModes({
      ownerId: session.user.id,
      documentIds: [document._id],
      questions: questions.map((question) => question.question),
      limit: 8,
    });
    const modes = ["dense", "sparse", "hybrid"] as const;
    const perQuestion = questions.map((question, questionIndex) => {
      const comparison = comparisons[questionIndex];
      const ranks = Object.fromEntries(modes.map((mode) => {
        const hits = comparison[mode];
        const anchor = normalizeEvidenceText(question.evidenceAnchor);
        const hitIndex = hits.findIndex((hit) => normalizeEvidenceText(hit.text).includes(anchor));
        return [mode, hitIndex < 0 ? null : hitIndex + 1];
      })) as Record<(typeof modes)[number], number | null>;
      return { id: question.id, category: question.category, question: question.question, evidenceAnchor: question.evidenceAnchor, bestRank: ranks };
    });

    const summary = Object.fromEntries(modes.map((mode) => {
      const ranks = perQuestion.map((question) => question.bestRank[mode]);
      const reciprocalRank = ranks.reduce<number>((total, rank) => total + (rank ? 1 / rank : 0), 0) / ranks.length;
      const ndcg = ranks.reduce<number>((total, rank) => total + (rank ? 1 / Math.log2(rank + 1) : 0), 0) / ranks.length;
      return [mode, {
        hitAt8: ranks.filter((rank) => rank !== null).length,
        total: ranks.length,
        hitRateAt8: Number((ranks.filter((rank) => rank !== null).length / ranks.length).toFixed(4)),
        mrrAt8: Number(reciprocalRank.toFixed(4)),
        ndcgAt8: Number(ndcg.toFixed(4)),
      }];
    }));

    return Response.json({ data: {
      dataset: "seed-v2",
      generatedAt: new Date().toISOString(),
      sourceFile: document.originalName,
      documentId: document._id,
      embeddingModel: EMBEDDING_MODEL,
      sparseEncoder: SPARSE_ENCODER,
      vectorCollection: QDRANT_COLLECTION,
      topK: 8,
      rrfRankConstant: 60,
      summary,
      questions: perQuestion,
    } });
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "UnknownError";
    const errorCode = error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : undefined;
    console.error("[api/v1/evaluations/retrieval] Benchmark failed", { errorName, errorCode });
    if (error instanceof VectorServiceError) return Response.json({ error: { code: "VECTOR_SERVICE_ERROR", message: error.message } }, { status: 503 });
    if (error instanceof VectorConfigError) return Response.json({ error: { code: "VECTOR_CONFIGURATION_ERROR", message: error.message } }, { status: 503 });
    if (error instanceof MongoError) return Response.json({ error: { code: "MONGODB_UNAVAILABLE", message: "CiteTrace couldn’t reach MongoDB. Check the database connection and try again." } }, { status: 503 });
    return Response.json({ error: { code: "EVALUATION_UNAVAILABLE", message: "The retrieval benchmark could not finish. Check the local server logs and try again." } }, { status: 503 });
  }
}

function normalizeEvidenceText(value: string) {
  return value.toLocaleLowerCase().replace(/\s+/g, " ").trim();
}

async function readBodyWithLimit(request: Request, maxBytes: number): Promise<string> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error("BODY_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
