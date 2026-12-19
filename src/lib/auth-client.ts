import { createAuthClient } from "better-auth/react";

// Use the current origin so production and preview auth requests stay same-origin.
export const authClient = createAuthClient();
