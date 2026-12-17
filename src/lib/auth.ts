import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { dash, sentinel } from "@better-auth/infra";
import { betterAuth } from "better-auth";
import { MongoClient } from "mongodb";

const mongoUri = process.env.MONGODB_URI;
const mongoDatabase = process.env.MONGODB_DATABASE ?? "citetrace";
const authSecret = process.env.BETTER_AUTH_SECRET;
const appBaseUrl = process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

function getTrustedOrigins() {
  const configuredOrigins = [
    process.env.BETTER_AUTH_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
    ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS?.split(",") ?? []),
  ];
  const origins = new Set(["http://localhost:3000", "http://127.0.0.1:3000"]);

  for (const candidate of configuredOrigins) {
    const value = candidate?.trim();
    if (!value) continue;

    try {
      const url = new URL(value.includes("://") ? value : `https://${value}`);
      origins.add(url.origin);
    } catch {
      // Ignore malformed optional origin entries; valid configured origins remain trusted.
    }
  }

  return [...origins];
}

export const authConfigurationReady = Boolean(
  mongoUri && authSecret && authSecret.length >= 32,
);

const mongoClient = new MongoClient(mongoUri ?? "mongodb://127.0.0.1:27017", {
  connectTimeoutMS: 5_000,
  serverSelectionTimeoutMS: 5_000,
  socketTimeoutMS: 5_000,
  waitQueueTimeoutMS: 5_000,
});
const database = mongoClient.db(mongoDatabase);

export const auth = betterAuth({
  appName: "CiteTrace",
  baseURL: appBaseUrl,
  secret: authSecret ?? "local-development-secret-set-better-auth-secret",
  database: mongodbAdapter(database),
  plugins: process.env.BETTER_AUTH_API_KEY ? [
    dash({ apiKey: process.env.BETTER_AUTH_API_KEY }),
    sentinel({
      apiKey: process.env.BETTER_AUTH_API_KEY,
      security: {
        credentialStuffing: {
          enabled: true,
          thresholds: { challenge: 3, block: 5 },
        },
      },
    }),
  ] : [],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    requireEmailVerification: false,
  },
  trustedOrigins: getTrustedOrigins(),
});
