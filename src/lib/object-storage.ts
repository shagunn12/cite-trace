import { createHash, randomUUID } from "node:crypto";
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import path from "node:path";

const R2_ENV_KEYS = ["R2_ACCOUNT_ID", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"] as const;
const MAX_OBJECT_BYTES = 20 * 1024 * 1024;

type R2Config = { accountId: string; bucket: string; accessKeyId: string; secretAccessKey: string };
let cachedClient: { config: R2Config; client: S3Client } | undefined;

export function objectStorageMode(): "local" | "r2" {
  const configured = R2_ENV_KEYS.map((key) => Boolean(process.env[key]?.trim()));
  if (configured.every(Boolean)) return "r2";
  if (configured.some(Boolean) || process.env.VERCEL) {
    throw new Error("HOSTED_STORAGE_NOT_CONFIGURED");
  }
  return "local";
}

export function r2UploadConfigured() {
  return objectStorageMode() === "r2";
}

export async function createR2UploadTarget(ownerId: string, documentId: string, filename: string, contentType: string) {
  const { client, config } = getR2Client();
  const ownerPrefix = ownerHash(ownerId);
  const safeFilename = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "document";
  const key = `pending/${ownerPrefix}/${documentId}/${randomUUID()}-${safeFilename}`;
  // The object size is checked with HeadObject before ingestion. Avoid signing
  // Content-Length, which browsers control and cannot set explicitly.
  const command = new PutObjectCommand({ Bucket: config.bucket, Key: key, ContentType: contentType });
  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 3600 });
  return { key, uploadUrl };
}

export function isOwnedPendingR2Object(ownerId: string, documentId: string, key: string) {
  return key.startsWith(`pending/${ownerHash(ownerId)}/${documentId}/`) && !key.includes("..") && !key.includes("\\");
}

export async function readR2Upload(key: string, expectedSize: number) {
  const { client, config } = getR2Client();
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

export async function promoteR2Upload(ownerId: string, documentId: string, pendingKey: string) {
  if (!isOwnedPendingR2Object(ownerId, documentId, pendingKey)) throw new Error("INVALID_STORAGE_KEY");
  const { client, config } = getR2Client();
  const permanentKey = pendingKey.replace(/^pending\//, "documents/");
  const copySource = encodeURIComponent(`${config.bucket}/${pendingKey}`).replace(/%2F/g, "/");
  await client.send(new CopyObjectCommand({ Bucket: config.bucket, Key: permanentKey, CopySource: copySource }));
  return permanentKey;
}

export async function deleteR2Object(key: string) {
  const { client, config } = getR2Client();
  await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
}

export async function cleanupPendingR2Upload(key: string) {
  if (!key.startsWith("pending/") || key.includes("..") || key.includes("\\")) return;
  await deleteR2Object(key);
}

function ownerHash(ownerId: string) {
  return createHash("sha256").update(ownerId).digest("hex").slice(0, 24);
}

function getR2Client() {
  const config: R2Config = {
    accountId: process.env.R2_ACCOUNT_ID?.trim() ?? "",
    bucket: process.env.R2_BUCKET?.trim() ?? "",
    accessKeyId: process.env.R2_ACCESS_KEY_ID?.trim() ?? "",
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY?.trim() ?? "",
  };
  if (R2_ENV_KEYS.some((key) => !process.env[key]?.trim())) throw new Error("HOSTED_STORAGE_NOT_CONFIGURED");
  if (!cachedClient || R2_ENV_KEYS.some((key) => cachedClient?.config[configKey(key)] !== configValue(config, key))) {
    cachedClient?.client.destroy();
    cachedClient = {
      config,
      client: new S3Client({
        region: "auto",
        endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
      }),
    };
  }
  return { client: cachedClient.client, config };
}

const CONFIG_KEYS: Record<typeof R2_ENV_KEYS[number], keyof R2Config> = {
  R2_ACCOUNT_ID: "accountId",
  R2_BUCKET: "bucket",
  R2_ACCESS_KEY_ID: "accessKeyId",
  R2_SECRET_ACCESS_KEY: "secretAccessKey",
};

function configKey(key: typeof R2_ENV_KEYS[number]): keyof R2Config {
  return CONFIG_KEYS[key];
}

function configValue(config: R2Config, key: typeof R2_ENV_KEYS[number]) {
  return config[configKey(key)];
}
