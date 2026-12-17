import { headers } from "next/headers";
import { auth, authConfigurationReady } from "@/lib/auth";

export async function getServerSession() {
  if (!authConfigurationReady) return null;
  return auth.api.getSession({ headers: await headers() });
}
