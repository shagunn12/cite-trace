import { cache } from "react";
import { headers } from "next/headers";
import { auth, authConfigurationReady } from "@/lib/auth";

export const getServerSession = cache(async function getServerSession() {
  if (!authConfigurationReady) return null;
  // Let the MongoDB driver's connection/socket timeouts govern this lookup.
  // A shorter Promise.race made slow but valid session checks look like sign-outs.
  return auth.api.getSession({ headers: await headers() });
});
