import { z } from "zod";
import { chat, latestChat, startNewChat } from "@/lib/agent/genie";
import { currentUser, rateLimit } from "@/lib/auth";
import { body, route, sse } from "@/lib/http";

export const maxDuration = 120;

const input = z.object({ message: z.string().trim().min(1).max(1000), conversation_id: z.uuid().optional() });

export const GET = route(async (req) => latestChat(await currentUser(req)));
/** "New chat": a clean conversation and an empty cart. Placed orders are not touched. */
export const DELETE = route(async (req) => startNewChat(await currentUser(req)));
export const POST = route(async (req) => {
  const user = await currentUser(req);
  const { message, conversation_id } = await body(req, input);
  await rateLimit(`chat:${user.id}`, 60, 3600);
  return sse((send) => chat(user, message, conversation_id, send));
});
