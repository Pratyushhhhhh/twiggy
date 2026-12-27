import { z } from "zod";
import { currentUser } from "@/lib/auth";
import { listOrders, placeOrder } from "@/lib/commerce";
import { body, route } from "@/lib/http";

export const GET = route(async (req) => ({ orders: await listOrders(await currentUser(req)) }));
export const POST = route(async (req) => placeOrder(await currentUser(req), (await body(req, z.object({ confirmation_id: z.string().max(100) }))).confirmation_id));
