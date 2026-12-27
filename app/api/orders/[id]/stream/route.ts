import { currentUser } from "@/lib/auth";
import { trackOrder } from "@/lib/commerce";
import { route, sse } from "@/lib/http";

export const maxDuration = 300;

/** Pushes the order each time its status changes. EventSource reconnects by itself if the host cuts the stream. */
export const GET = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await currentUser(req);
  let order = await trackOrder(user, (await params).id); // 404 before the stream starts
  return sse(async (send, signal) => {
    send(order);
    const stopAt = Date.now() + 280_000;
    while (!signal.aborted && Date.now() < stopAt && order.status !== "DELIVERED" && order.status !== "CANCELLED") {
      await new Promise((r) => setTimeout(r, 3000));
      const next = await trackOrder(user, order.order_id);
      if (next.status !== order.status) send(next);
      order = next;
    }
  });
});
