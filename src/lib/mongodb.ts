import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error("MONGODB_URI is not configured");

const globalForMongo = globalThis as typeof globalThis & { citeTraceMongo?: Promise<MongoClient> };
export const mongoClient = globalForMongo.citeTraceMongo ??= new MongoClient(uri).connect();
export async function getDatabase() {
  const client = await mongoClient;
  return client.db(process.env.MONGODB_DATABASE ?? "citetrace");
}
