import { createHash, randomUUID } from "node:crypto";
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import path from "node:path";

const TIGRIS_REQUIRED_ENV_KEYS = ["TIGRIS_BUCKET", "TIGRIS_ACCESS_KEY_ID", "TIGRIS_SECRET_ACCESS_KEY"] as const;
const DEFAULT_TIGRIS_ENDPOINT = "https://t3.storage.dev";
const MAX_OBJECT_BYTES = 20 * 1024 * 1024;

type TigrisConfig = { bucket: string; accessKeyId: string; secretAccessKey: string; endpoint: string };
let cachedClient: { config: TigrisConfig; client: S3Client } | undefined;

export function objectStorageMode(): "local" | "tigris" {
  const configured = TIGRIS_REQUIRED_ENV_KEYS.map((key) => Boolean(process.env[key]?.trim()));
  if (configured.every(Boolean)) return "tigris";
  if (configured.some(Boolean) || process.env.VERCEL) {
    throw new Error("HOSTED_STORAGE_NOT_CONFIGURED");
  }
  return "local";
}

export function tigrisUploadConfigured() {
  return objectStorageMode() === "tigris";
}

export async function createObjectUploadTarget(ownerId: string, documentId: string, filename: string, contentType: string) {
  const { client, config } = getTigrisClient();
  const ownerPrefix = ownerHash(ownerId);
  const safeFilename = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "document";
  const key = `pending/${ownerPrefix}/${documentId}/${randomUUID()}-${safeFilename}`;
  // The object size is checked with HeadObject before ingestion. Avoid signing
  // Content-Length, which browsers control and cannot set explicitly.
  const command = new PutObjectCommand({ Bucket: config.bucket, Key: key, ContentType: contentType });
  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 3600 });
  return { key, uploadUrl };
}

export function isOwnedPendingObject(ownerId: string, documentId: string, key: string) {
  return key.startsWith(`pending/${ownerHash(ownerId)}/${documentId}/`) && !key.includes("..") && !key.includes("\\");
}

export async function readUploadedObject(key: string, expectedSize: number) {
  const { client, config } = getTigrisClient();
  const head = await client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
  if (head.ContentLength !== expectedSize || expectedSize < 1 || expectedSize > MAX_OBJECT_BYTES) {
    throw new Error("UPLOADED_OBJECT_SIZE_MISMATCH");
  }
  const object = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
  if (!object.Body) throw new Error("UPLOADED_OBJECT_EMPTY");
  const bytes = await object.Body.transformToByteArray();
  if (bytes.byteLength !== expectedSize) throw new Error("UPLOADED_OBJECT_SIZE_MISMATCH");
  return Buffer.from(bytes);
}

export async function promoteUploadedObject(ownerId: string, documentId: string, pendingKey: string) {
  if (!isOwnedPendingObject(ownerId, documentId, pendingKey)) throw new Error("INVALID_STORAGE_KEY");
  const { client, config } = getTigrisClient();
  const permanentKey = pendingKey.replace(/^pending\//, "documents/");
  const copySource = encodeURIComponent(`${config.bucket}/${pendingKey}`).replace(/%2F/g, "/");
  await client.send(new CopyObjectCommand({ Bucket: config.bucket, Key: permanentKey, CopySource: copySource }));
  return permanentKey;
}

export async function deleteStoredObject(key: string) {
  const { client, config } = getTigrisClient();
  await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
}

export async function cleanupPendingObject(key: string) {
  if (!key.startsWith("pending/") || key.includes("..") || key.includes("\\")) return;
  await deleteStoredObject(key);
}

function ownerHash(ownerId: string) {
  return createHash("sha256").update(ownerId).digest("hex").slice(0, 24);
}

function getTigrisClient() {
  const config: TigrisConfig = {
    bucket: process.env.TIGRIS_BUCKET?.trim() ?? "",
    accessKeyId: process.env.TIGRIS_ACCESS_KEY_ID?.trim() ?? "",
    secretAccessKey: process.env.TIGRIS_SECRET_ACCESS_KEY?.trim() ?? "",
    endpoint: process.env.TIGRIS_ENDPOINT?.trim() || DEFAULT_TIGRIS_ENDPOINT,
  };
  if (TIGRIS_REQUIRED_ENV_KEYS.some((key) => !process.env[key]?.trim())) throw new Error("HOSTED_STORAGE_NOT_CONFIGURED");
  if (!cachedClient || Object.keys(config).some((key) => cachedClient?.config[key as keyof TigrisConfig] !== config[key as keyof TigrisConfig])) {
    cachedClient?.client.destroy();
    cachedClient = {
      config,
      client: new S3Client({
        region: "auto",
        endpoint: config.endpoint,
        credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
      }),
    };
  }
  return { client: cachedClient.client, config };
}
