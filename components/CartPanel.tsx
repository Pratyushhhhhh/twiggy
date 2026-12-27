"use client";
import { useState } from "react";
import { api, rupees, type Cart, type Order } from "./api";

const STAGES = { PLACED: "Placed", ACCEPTED: "Accepted", PREPARING: "Preparing", OUT_FOR_DELIVERY: "On the way", DELIVERED: "Delivered" } as const;

function OrderTracker({ order, onChange }: { order: Order; onChange: (o: Order) => void }) {
  const [error, setError] = useState("");
  const at = Object.keys(STAGES).indexOf(order.status);
  return (
    <section className="order" aria-live="polite">
      <h2>{order.status === "CANCELLED" ? "Order cancelled" : order.status === "DELIVERED" ? "Order delivered" : `Arriving from ${order.restaurant_name}`}</h2>
      {order.status !== "CANCELLED" && (
        <ol>{Object.values(STAGES).map((label, i) => <li key={label} className={i <= at ? "reached" : ""} aria-current={i === at ? "step" : undefined}>{label}</li>)}</ol>
      )}
      <p className="hint">{order.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")} · {rupees(order.total)}</p>
      {order.can_cancel && <button className="link" onClick={() => api<Order>(`/api/orders/${order.order_id}`, "DELETE").then(onChange, (e) => setError(e.message))}>Cancel order</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

export function CartPanel({ cart, order, onCart, onOrder }: { cart: Cart | null; order: Order | null; onCart: (c: Cart) => void; onOrder: (o: Order) => void }) {
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const act = <T,>(p: Promise<T>, then: (v: T) => void) => { setError(""); p.then(then, (e) => setError(e.message)); };
  const setQuantity = (i: Cart["items"][number], quantity: number) =>
    act(api<Cart>("/api/cart", "PATCH", { dish_id: i.dish_id, quantity, added_by: i.added_by ?? undefined }), onCart);

  return (
    <aside className="side" aria-label="Cart and order">
      {order && <OrderTracker order={order} onChange={onOrder} />}
      <section>
        <h2>Your cart</h2>
        {!cart?.items.length ? <p className="hint">Nothing here yet. Ask Genie for something.</p> : (
          <>
            <p className="hint">{cart.restaurant!.name} · about {cart.eta_minutes} min</p>
            <ul className="items">
              {cart.items.map((i) => (
                <li key={`${i.dish_id}${i.added_by}`}>
                  <div><span className={`mark ${i.veg_type}`} role="img" aria-label={i.veg_type} />{i.name}{i.added_by && <small> for {i.added_by}</small>}</div>
                  <div className="qty">
                    <button aria-label={`One less ${i.name}`} onClick={() => setQuantity(i, i.quantity - 1)}>−</button>
                    <span>{i.quantity}</span>
                    <button aria-label={`One more ${i.name}`} onClick={() => setQuantity(i, i.quantity + 1)}>+</button>
                    <b>{rupees(i.line_total)}</b>
                  </div>
                </li>
              ))}
            </ul>
            <p className="total"><span>Total, free delivery</span><b>{rupees(cart.total)}</b></p>
            {link
              ? <label>Group link, open for 3 hours<input readOnly value={link} onFocus={(e) => e.target.select()} /></label>
              : <button className="secondary" onClick={() => act(api<{ code: string }>("/api/group", "POST"), ({ code }) => { const url = `${location.origin}/group/${code}`; setLink(url); void navigator.clipboard?.writeText(url).catch(() => {}); })}>Order with friends</button>}
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
    </aside>
  );
}
