import { z } from "zod";

// Next.js inlines NEXT_PUBLIC_* at build time only when referenced literally,
// so each variable is read by name rather than from process.env as a whole.
const clientSchema = z.object({
  NEXT_PUBLIC_APP_NAME: z.string().min(1),
});

export const clientEnv = clientSchema.parse({
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
});
