import { z } from "zod";
import { rateLimit } from "@/lib/auth";
import { addToCart, cartOwner, getMenu, viewCart } from "@/lib/commerce";
import { TwiggyError } from "@/lib/errors";
import { body, route } from "@/lib/http";

type Ctx = { params: Promise<{ code: string }> };
// Names are restricted to letters because the host's agent reads them.
const input = z.object({ name: z.string().trim().regex(/^[\p{L}\p{M} .'-]{1,20}$/u, "Use letters only, up to 20"), dish_id: z.string().max(20), quantity: z.number().int().min(1).max(10).default(1) });

async function groupMenu(code: string) {
  const owner = await cartOwner(code);
  const cart = await viewCart(owner);
  if (!cart.restaurant) throw new TwiggyError("GROUP_NOT_FOUND", "The host emptied this cart. Ask them to start again.", {}, 404);
  return { owner, cart, menu: await getMenu(owner, cart.restaurant.restaurant_id) };
}
/** Guests see the host's first name and which dishes are allowed, not the host's address, allergens or email. */
async function guestView(code: string) {
  const { owner, cart, menu } = await groupMenu(code);
  return {
    host: owner.name.split(" ")[0], restaurant: menu.restaurant.name, total: cart.total,
    items: cart.items.map(({ dish_id, name, quantity, line_total, added_by }) => ({ dish_id, name, quantity, line_total, added_by })),
    dishes: menu.dishes.filter((d) => d.safe_for_user).map(({ dish_id, name, price, veg_type, spice_level, rating }) => ({ dish_id, name, price, veg_type, spice_level, rating })),
  };
}

export const GET = route<Ctx>(async (_req, { params }) => guestView((await params).code));
export const POST = route<Ctx>(async (req, { params }) => {
  const { code } = await params;
  const { name, dish_id, quantity } = await body(req, input);
  await rateLimit(`group:${code}`, 200, 3600);
  const { owner, menu } = await groupMenu(code);
  const wanted = menu.dishes.find((d) => d.dish_id === dish_id && d.safe_for_user);
  if (!wanted) throw new TwiggyError("NOT_AVAILABLE", "That dish is not available in this group order.", {}, 422);
  await addToCart(owner, { dish_id, quantity, added_by: name });
  return guestView(code);
});
