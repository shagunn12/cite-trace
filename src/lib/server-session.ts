import { cache } from "react";
import { headers } from "next/headers";
import { auth, authConfigurationReady } from "@/lib/auth";

const SESSION_LOOKUP_TIMEOUT_MS = 7_000;

export const getServerSession = cache(async function getServerSession() {
  if (!authConfigurationReady) return null;

  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const lookup = (async () => auth.api.getSession({ headers: await headers() }))();
    return await Promise.race([
      lookup,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Session lookup timed out")), SESSION_LOOKUP_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
});
