"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, readEvents, rupees, type Cart, type Me, type Order } from "./api";
import { CartPanel } from "./CartPanel";
import { ConnectDialog, OrdersDialog, ProfileDialog } from "./Dialogs";
import { Icon } from "./Icon";
import { describe, Message, type Entry, type Option } from "./Message";
import { useVoice } from "./useVoice";
import { Welcome } from "./Welcome";

const STATUS_TEXT: Record<string, string> = {
  ACCEPTED: "has accepted your order.", PREPARING: "is cooking your food.", OUT_FOR_DELIVERY: "has handed your food to the rider. It is on the way.", DELIVERED: "has delivered your order. Enjoy!",
};

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
const toOptions = (result: any): Option[] => result.restaurants.flatMap((r: any) => r.matching_dishes.slice(0, 2).map((d: any) => ({ ...d, restaurant: r.name })));

export function GenieApp({ me, onProfileChange, onLogout }: { me: Me; onProfileChange: () => void; onLogout: () => void }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [conversation, setConversation] = useState<string>();
  const [cart, setCart] = useState<Cart | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [hasOrders, setHasOrders] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [dialog, setDialog] = useState<"profile" | "connect" | "orders" | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const closeCart = useCallback(() => setCartOpen(false), []);
  const bottom = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const sending = useRef(false); // a ref, because voice callbacks hold an old copy of `busy`
  const voice = useVoice(setInput, (text) => { setSpeakReplies(true); void ask(text, true); });

  const refresh = useCallback(async () => {
    const [c, o] = await Promise.all([api<Cart>("/api/cart"), api<{ orders: Order[] }>("/api/orders")]);
    setCart(c);
    setHasOrders(o.orders.length > 0);
    const latest = o.orders[0];
    setOrder((shown) => (latest && (latest.order_id === shown?.order_id || !["DELIVERED", "CANCELLED"].includes(latest.status)) ? latest : shown));
  }, []);

  useEffect(() => {
    void refresh().catch(() => {});
    void api<{ conversation_id: string | null; messages: Entry[] }>("/api/chat").then((r) => {
      setConversation(r.conversation_id ?? undefined);
      setEntries((now) => (now.length ? now : r.messages));
    }, () => {});
  }, [refresh]);
  // Order updates alone do not replace the welcome screen; the tracker already shows them.
  const fresh = !entries.some((e) => e.role !== "status");
  // Keep the latest question at the top, so a long answer is read from its start.
  useEffect(() => {
    if (fresh) return;
    const questions = log.current!.querySelectorAll("article.user");
    if (entries.at(-1)!.role === "status") void bottom.current?.scrollIntoView({ block: "end" });
    else void questions[questions.length - 1]?.scrollIntoView({ block: "start" });
  }, [entries, fresh]);

  // Friends add dishes to a shared cart from other devices.
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden && !busy) void api<Cart>("/api/cart").then(setCart, () => {}); }, 8000);
    return () => clearInterval(timer);
  }, [busy]);

  // Live tracking: the server pushes each status change and it also appears in the chat.
  const orderId = order?.order_id;
  const finished = order?.status === "DELIVERED" || order?.status === "CANCELLED";
  useEffect(() => {
    if (!orderId || finished) return;
    const source = new EventSource(`/api/orders/${orderId}/stream`);
    let last = "";
    source.onmessage = (e) => {
      const next = JSON.parse(e.data) as Order;
      if (!next.order_id) return;
      setOrder(next);
      if (last && last !== next.status && STATUS_TEXT[next.status]) {
        setEntries((all) => [...all, { role: "status", text: `${next.restaurant_name} ${STATUS_TEXT[next.status]}` }]);
      }
      last = next.status;
    };
    return () => source.close();
  }, [orderId, finished]);

  async function ask(text: string, aloud = speakReplies) {
    if (!text.trim() || sending.current) return;
    sending.current = true;
    setBusy(true);
    setCartOpen(false);
    setInput("");
    setEntries((all) => [...all, { role: "user", text }, { role: "assistant", text: "", tools: [] }]);
    const update = (change: (e: Entry) => Entry) => setEntries((all) => {
      const i = all.findLastIndex((e) => e.role === "assistant");
      return all.map((e, n) => (n === i ? change(e) : e));
    });
    let reply = "";
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: text, conversation_id: conversation }) });
      if (!res.ok) throw new Error((await res.json()).error.message);
      for await (const e of readEvents(res)) {
        if (e.type === "text") { reply += e.delta; update((m) => ({ ...m, text: m.text + e.delta })); }
        if (e.type === "tool_start") update((m) => ({ ...m, tools: [...(m.tools ?? []), { id: e.id, name: e.name, args: e.args }] }));
        if (e.type === "tool_end") {
          update((m) => ({
            ...m, tools: m.tools?.map((t) => (t.id === e.id ? { ...t, ok: e.ok, note: describe(e.name, e.ok, e.result) } : t)),
            preview: e.name === "preview_order" && e.ok ? e.result : m.preview,
            options: e.name === "search_restaurants" && e.ok && e.result.restaurants.length ? toOptions(e.result) : m.options,
            confirmAgain: e.result.error?.code === "CONFIRM_AGAIN" ? e.result.error.total : m.confirmAgain,
          }));
          if (["add_to_cart", "update_cart_item"].includes(e.name) && e.ok) setCart(e.result);
          if (["place_order", "cancel_order"].includes(e.name) && e.ok) { setOrder(e.result); void refresh(); }
        }
        if (e.type === "done") setConversation(e.conversation_id);
        if (e.type === "error") throw new Error(e.message);
      }
      if (aloud) voice.speak(reply);
    } catch (e) {
      update((m) => ({ ...m, text: `${m.text}${m.text ? "\n" : ""}${(e as Error).message}` }));
    } finally {
      sending.current = false;
      setBusy(false);
      void refresh().catch(() => {});
    }
  }

  async function newChat() {
    setBusy(true);
    setEntries([]); // clear at once, so a slow network never makes the button look stuck
    setInput("");
    setCart(null);
    try {
      const { conversation_id } = await api<{ conversation_id: string }>("/api/chat", "DELETE");
      setConversation(conversation_id);
      await refresh();
    } catch (e) {
      setEntries((all) => [...all, { role: "status", text: (e as Error).message }]);
    } finally {
      setBusy(false);
    }
  }
  const count = cart?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;
  const logout = () => void api("/api/auth/logout", "POST").then(onLogout);

  return (
    <div className={`app ${fresh ? "fresh" : ""}`}>
      <header className="top">
        <p className="logo">twiggy</p>
        <nav aria-label="Main">
          {!fresh && <button onClick={newChat} disabled={busy}><Icon name="chat" /><span>New chat</span></button>}
          <button onClick={() => setDialog("orders")}><Icon name="receipt" /><span>Orders</span></button>
          <button onClick={() => setDialog("connect")}><Icon name="plug" /><span>Connect AI</span></button>
          <button onClick={() => setDialog("profile")}><Icon name="user" /><span>{me.name}</span></button>
        </nav>
      </header>
      <main className="chat">
        <div ref={log} className="log" role="log" aria-live="polite" aria-busy={busy}>
          {fresh
            ? <Welcome me={me} hasOrders={hasOrders} onAsk={ask} />
            : entries.map((e, i) => <Message key={i} entry={e} thinking={busy && i === entries.length - 1} live={!busy && i === entries.length - 1} onAsk={ask} />)}
          <div ref={bottom} />
        </div>
        {(count > 0 || (order && !finished)) && (
          <button className="cart-bar" onClick={() => setCartOpen(true)}>
            <Icon name="bag" />{count > 0 ? <><span>{count} {count === 1 ? "item" : "items"} · {rupees(cart!.total)}</span><b>View cart</b></> : <><span>{order!.restaurant_name}</span><b>Track order</b></>}
          </button>
        )}
        <form className="composer" onSubmit={(e: FormEvent) => { e.preventDefault(); void ask(input); }}>
          <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={1000} aria-label="Message Genie" placeholder={voice.listening ? "Listening…" : "Kuch spicy, under 300…"} enterKeyHint="send" />
          {voice.supported && <button type="button" className={`round ${voice.listening ? "live" : ""}`} aria-label={voice.listening ? "Stop listening" : "Speak your order"} aria-pressed={voice.listening} onClick={voice.listen} disabled={busy}><Icon name={voice.listening ? "stop" : "mic"} /></button>}
          <button className="round send" aria-label="Send" disabled={busy || !input.trim()}><Icon name="send" /></button>
        </form>
        {speakReplies && <button className="link" onClick={() => { setSpeakReplies(false); speechSynthesis.cancel(); }}>Stop reading replies aloud</button>}
      </main>
      {cartOpen && <div className="scrim" onClick={closeCart} />}
      <CartPanel cart={cart} order={order} open={cartOpen} busy={busy} onClose={closeCart} onCart={setCart} onOrder={setOrder} onCheckout={() => ask("Show me the bill for my cart")} />
      {dialog === "profile" && <ProfileDialog me={me} onClose={() => setDialog(null)} onSaved={onProfileChange} onLogout={logout} />}
      {dialog === "connect" && <ConnectDialog onClose={() => setDialog(null)} />}
      {dialog === "orders" && <OrdersDialog onClose={() => setDialog(null)} onAsk={ask} />}
    </div>
  );
}
