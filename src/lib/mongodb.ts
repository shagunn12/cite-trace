import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error("MONGODB_URI is not configured");

const globalForMongo = globalThis as typeof globalThis & { citeTraceMongo?: Promise<MongoClient> };
async function getMongoClient() {
  if (!globalForMongo.citeTraceMongo) {
    const client = new MongoClient(uri!, {
      connectTimeoutMS: 5_000,
      serverSelectionTimeoutMS: 5_000,
      socketTimeoutMS: 5_000,
      waitQueueTimeoutMS: 5_000,
    });
    const connection = client.connect().catch((error: unknown) => {
      if (globalForMongo.citeTraceMongo === connection) {
        globalForMongo.citeTraceMongo = undefined;
      }
      void client.close().catch(() => undefined);
      throw error;
    });
    globalForMongo.citeTraceMongo = connection;
  }

  return globalForMongo.citeTraceMongo;
}

export async function getDatabase() {
  const client = await getMongoClient();
  return client.db(process.env.MONGODB_DATABASE ?? "citetrace");
}
