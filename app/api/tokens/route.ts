import { currentUser, issueToken, rateLimit } from "@/lib/auth";
import { route } from "@/lib/http";

/** A personal bearer token for connecting Cursor or any other MCP client. */
export const POST = route(async (req) => {
  const user = await currentUser(req);
  await rateLimit(`token:${user.id}`, 20, 3600);
  return { token: await issueToken(user.id, "mcp") };
});
