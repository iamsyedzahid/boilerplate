import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// Same-origin requests, so no base URL (and no extra public env var) is needed.
export const authClient = createAuthClient({
  plugins: [twoFactorClient()],
});
