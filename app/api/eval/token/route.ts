import { clientIp, createEvalToken, evalProfileInput, rateLimit } from "@/lib/auth";
import { body, route } from "@/lib/http";

/** Contract endpoint for automated tests: creates a fresh user and returns their bearer token. */
export const POST = route(async (req) => {
  await rateLimit(`eval:${clientIp(req)}`, 1000, 3600);
  return { token: await createEvalToken(await body(req, evalProfileInput)) };
});
