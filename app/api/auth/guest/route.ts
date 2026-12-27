import { clientIp, guestLogin, rateLimit } from "@/lib/auth";
import { route } from "@/lib/http";

/** One-click trial account, so anyone can try the live app without signing up. */
export const POST = route(async (req) => {
  await rateLimit(`guest:${clientIp(req)}`, 30, 3600);
  await guestLogin();
});
