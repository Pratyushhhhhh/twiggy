import { z } from "zod";
import { currentUser } from "@/lib/auth";
import { addToCart, setCartQuantity, viewCart } from "@/lib/commerce";
import { body, route } from "@/lib/http";

const added = z.object({ dish_id: z.string().max(20), quantity: z.number().int().min(1).max(50).default(1), replace_cart: z.boolean().optional() });
const changed = z.object({ dish_id: z.string().max(20), quantity: z.number().int().min(0).max(50), added_by: z.string().max(40).optional() });

export const GET = route(async (req) => viewCart(await currentUser(req)));
export const POST = route(async (req) => addToCart(await currentUser(req), await body(req, added)));
export const PATCH = route(async (req) => setCartQuantity(await currentUser(req), await body(req, changed)));
