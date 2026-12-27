"use client";
import { useEffect, useRef, useState } from "react";
import { api, rupees, type Cart, type Order } from "./api";
import { DishArt, Scooter } from "./DishArt";
import { Icon } from "./Icon";

const STAGES = { PLACED: "Order placed", ACCEPTED: "Restaurant accepted", PREPARING: "Cooking", OUT_FOR_DELIVERY: "On the way", DELIVERED: "Delivered" } as const;
const HEADLINES: Record<Order["status"], string> = {
  PLACED: "Waiting for the restaurant", ACCEPTED: "They’ve got your order", PREPARING: "Your food is cooking", OUT_FOR_DELIVERY: "Your food is on the way", DELIVERED: "Delivered. Enjoy!", CANCELLED: "Order cancelled",
};

function OrderTracker({ order, onChange }: { order: Order; onChange: (o: Order) => void }) {
  const [error, setError] = useState("");
  const labels = Object.values(STAGES);
  const at = Object.keys(STAGES).indexOf(order.status);
  return (
    <section className="tracker" aria-label="Live order">
      <h2 aria-live="polite">{HEADLINES[order.status]}</h2>
      <p>{order.restaurant_name} · {order.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
      {at >= 0 && (
        <>
          <div className="road"><div className="rider" style={{ transform: `translateX(${at * 25}%)` }}><Scooter /></div></div>
          <ol>{labels.map((label, i) => <li key={label} className={i <= at ? "reached" : ""} aria-current={i === at ? "step" : undefined}><span>{label}</span></li>)}</ol>
        </>
      )}
      {order.can_cancel && <button className="link" onClick={() => api<Order>(`/api/orders/${order.order_id}`, "DELETE").then(onChange, (e) => setError(e.message))}>Cancel order</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

type Props = { cart: Cart | null; order: Order | null; open: boolean; busy: boolean; onClose: () => void; onCart: (c: Cart) => void; onOrder: (o: Order) => void; onCheckout: () => void };

export function CartPanel({ cart, order, open, busy, onClose, onCart, onOrder, onCheckout }: Props) {
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const act = <T,>(p: Promise<T>, then: (v: T) => void) => { setError(""); p.then(then, (e) => setError(e.message)); };
  const setQuantity = (i: Cart["items"][number], quantity: number) =>
    act(api<Cart>("/api/cart", "PATCH", { dish_id: i.dish_id, quantity, added_by: i.added_by ?? undefined }), onCart);
  const share = () => act(api<{ code: string }>("/api/group", "POST"), ({ code }) => {
    const url = `${location.origin}/group/${code}`;
    setLink(url);
    void navigator.clipboard?.writeText(url).then(() => setCopied(true), () => {});
  });

  return (
    <aside className={`side ${open ? "open" : ""}`} aria-label="Cart and order">
      <button ref={closeButton} className="round close" aria-label="Close cart" onClick={onClose}><Icon name="close" /></button>
      {order && <OrderTracker order={order} onChange={onOrder} />}
      <section className="cart">
        <h2>Your cart</h2>
        {!cart?.items.length ? (
          <div className="empty"><svg width="120" height="120" viewBox="0 0 100 100" aria-hidden="true"><circle cx="53" cy="55" r="42" fill="#3a0a1c" opacity=".12" /><circle cx="50" cy="50" r="42" fill="#cfd5db" /><circle cx="50" cy="50" r="35" fill="#eef1f3" /><path d="M24 34a32 32 0 0 1 20-15" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" /></svg><p>An empty plate. Tell Genie what to put on it.</p></div>
        ) : (
          <>
            <p className="meta"><b>{cart.restaurant!.name}</b><span><Icon name="clock" size={16} /> {cart.eta_minutes} min</span></p>
            <ul className="items">
              {cart.items.map((i) => (
                <li key={`${i.dish_id}${i.added_by}`}>
                  <DishArt name={i.name} />
                  <div>
                    <p><span className={`mark ${i.veg_type}`} role="img" aria-label={i.veg_type === "nonveg" ? "Non-vegetarian" : i.veg_type === "egg" ? "Contains egg" : "Vegetarian"} />{i.name}{i.added_by && <small> for {i.added_by}</small>}</p>
                    <div className="stepper">
                      <button aria-label={`One less ${i.name}`} onClick={() => setQuantity(i, i.quantity - 1)}><Icon name="minus" size={16} /></button>
                      <span aria-live="polite">{i.quantity}</span>
                      <button aria-label={`One more ${i.name}`} onClick={() => setQuantity(i, i.quantity + 1)}><Icon name="plus" size={16} /></button>
                    </div>
                  </div>
                  <b>{rupees(i.line_total)}</b>
                </li>
              ))}
            </ul>
            <p className="total"><span>To pay<small>Delivery is free</small></span><b>{rupees(cart.total)}</b></p>
            <button className="primary big" disabled={busy} onClick={onCheckout}>Review and order</button>
            {link
              ? <label>{copied ? "Link copied. Send it to your friends" : "Send this link to your friends"}<input readOnly value={link} onFocus={(e) => e.target.select()} /><small>Open for 3 hours</small></label>
              : <button className="secondary big" onClick={share}><Icon name="users" /> Order with friends</button>}
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
    </aside>
  );
}
