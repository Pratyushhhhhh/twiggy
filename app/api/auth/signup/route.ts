import { clientIp, rateLimit, signup, signupInput } from "@/lib/auth";
import { body, route } from "@/lib/http";

export const POST = route(async (req) => {
  await rateLimit(`signup:${clientIp(req)}`, 30, 3600);
  await signup(await body(req, signupInput));
});
