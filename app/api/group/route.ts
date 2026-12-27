import { currentUser } from "@/lib/auth";
import { shareCart } from "@/lib/commerce";
import { route } from "@/lib/http";

export const POST = route(async (req) => ({ code: await shareCart(await currentUser(req)) }));
