import { z } from "zod";
import { currentUser } from "@/lib/auth";
import { searchRestaurants } from "@/lib/commerce";
import { route } from "@/lib/http";

const flag = z.enum(["true", "false"]).transform((v) => v === "true").optional();
const number = z.coerce.number().min(0).optional();
const filters = z.object({
  query: z.string().max(100).optional(), cuisine: z.string().max(40).optional(), veg_only: flag, include_closed: flag,
  min_price: number, max_price: number, min_rating: number, max_eta_minutes: number, min_spice: number, max_spice: number,
  sort_by: z.enum(["rating", "price", "eta"]).optional(), limit: z.coerce.number().int().min(1).max(20).optional(),
});

export const GET = route(async (req) =>
  searchRestaurants(await currentUser(req), filters.parse(Object.fromEntries(new URL(req.url).searchParams))));
