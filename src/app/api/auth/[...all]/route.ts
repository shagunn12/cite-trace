import { toNextJsHandler } from "better-auth/next-js";
import { auth, authConfigurationReady } from "@/lib/auth";

const handler = toNextJsHandler(auth);

function unavailable() {
  return Response.json(
    { message: "Authentication is not configured. Set MongoDB and Better Auth environment values." },
    { status: 503 },
  );
}

export const GET = (request: Request) =>
  authConfigurationReady ? handler.GET(request) : unavailable();

export const POST = (request: Request) =>
  authConfigurationReady ? handler.POST(request) : unavailable();
