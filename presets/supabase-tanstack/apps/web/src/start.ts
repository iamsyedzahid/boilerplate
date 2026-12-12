import { createMiddleware, createStart } from "@tanstack/react-start";
import { publicEnv } from "./lib/env";
import { BASE_SECURITY_HEADERS, contentSecurityPolicy, createNonce } from "./lib/security-headers";

const supabaseOrigin = new URL(publicEnv.supabaseUrl).origin;

/** Security headers for every page and /api response, with a fresh CSP nonce per request. */
const securityHeadersMiddleware = createMiddleware().server(async ({ next }) => {
  const nonce = createNonce();
  const result = await next({ context: { nonce } });
  const headers = result.response.headers;
  for (const [name, value] of Object.entries(BASE_SECURITY_HEADERS)) headers.set(name, value);
  // Vite's dev server injects scripts without the nonce, so the full policy applies to built
  // servers; framing is refused in development too.
  headers.set(
    "Content-Security-Policy",
    import.meta.env.PROD ? contentSecurityPolicy(nonce, supabaseOrigin) : "frame-ancestors 'none'",
  );
  return result;
});

export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeadersMiddleware],
}));

declare module "@tanstack/react-start" {
  interface Register {
    config: Awaited<ReturnType<typeof startInstance.getOptions>>;
  }
}
