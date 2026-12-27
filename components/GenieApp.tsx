"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, readEvents, rupees, type Cart, type Me, type Order } from "./api";
import { CartPanel } from "./CartPanel";
import { ConnectDialog, ProfileDialog } from "./Dialogs";
import { useVoice } from "./useVoice";

type Tool = { id: string; name: string; args: unknown; ok?: boolean; note?: string };
type Preview = { items: Cart["items"]; total: number; eta_minutes: number; delivery_address: string; warnings: string[]; restaurant: { name: string } };
type Entry = { role: "user" | "assistant" | "status"; text: string; tools?: Tool[]; preview?: Preview };

const TOOL_LABELS: Record<string, string> = {
  get_profile: "Checked your profile", search_restaurants: "Searched restaurants", get_menu: "Read the menu", add_to_cart: "Added to cart",
  update_cart_item: "Updated the cart", view_cart: "Checked the cart", preview_order: "Prepared a preview", place_order: "Placed the order",
  track_order: "Checked the order", cancel_order: "Cancelled the order", get_usual: "Looked up your usual",
};
const STATUS_TEXT: Record<string, string> = {
  ACCEPTED: "has accepted your order.", PREPARING: "is cooking your food.", OUT_FOR_DELIVERY: "has handed your food to the rider. It is on the way.", DELIVERED: "has delivered your order. Enjoy!",
};

function suggestions(hasOrders: boolean): string[] {
  const hour = Number(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }));
  const byTime = hour < 11 ? ["Idli or dosa for breakfast", "Kuch halka nashta chahiye"] : hour < 16 ? ["A light lunch under 300", "Jaldi se thali mangwa do"]
    : hour < 19 ? ["An evening chaat snack", "Kuch chatpata khana hai"] : ["Something spicy for dinner", "Dinner under 350 without dairy"];
  return [...(hasOrders ? ["Order my usual"] : []), ...byTime, "A dessert under 150"];
}

/** One short line for the trace: what came back, in words. */
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
function describe(name: string, ok: boolean, r: any): string {
  if (!ok) return r.error?.message ?? "Failed";
  if (name === "search_restaurants") {
    const hidden = r.excluded_for_safety.allergen + r.excluded_for_safety.diet;
    return `${r.total_matches} dishes match${hidden ? `, ${hidden} hidden for your diet or allergies` : ""}`;
  }
  if (name === "get_menu") return r.restaurant.name;
  if (r.total !== undefined) return `Total ${rupees(r.total)}`;
  return "";
}

export function GenieApp({ me, onProfileChange, onLogout }: { me: Me; onProfileChange: () => void; onLogout: () => void }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [conversation, setConversation] = useState<string>();
  const [cart, setCart] = useState<Cart | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [hasOrders, setHasOrders] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [dialog, setDialog] = useState<"profile" | "connect" | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const voice = useVoice((text) => { setSpeakReplies(true); void ask(text, true); });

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
  useEffect(() => { void bottom.current?.scrollIntoView({ block: "end" }); }, [entries]);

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
    if (!text.trim() || busy) return;
    setBusy(true);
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
      setBusy(false);
      void refresh().catch(() => {});
    }
  }

  const newChat = () => { setEntries([]); setConversation(undefined); };
  const lastPreview = entries.findLastIndex((e) => e.preview);
  const awaitingYes = !busy && lastPreview === entries.length - 1 && lastPreview >= 0 && Boolean(cart?.items.length);

  return (
    <div className="app">
      <header className="top">
        <p className="logo">twiggy</p>
        <nav>
          <button className="link" onClick={newChat} disabled={busy}>New chat</button>
          <button className="link" onClick={() => setDialog("connect")}>Connect AI</button>
          <button className="link" onClick={() => setDialog("profile")}>{me.name}</button>
          <button className="link" onClick={() => void api("/api/auth/logout", "POST").then(onLogout)}>Log out</button>
        </nav>
      </header>
      <main className="chat">
        <div className="log" role="log" aria-live="polite" aria-busy={busy}>
          {!entries.length && (
            <div className="welcome">
              <h1>What are you hungry for, {me.name.split(" ")[0]}?</h1>
              <p>Delivering to {me.address}. Genie keeps to your {me.diet === "nonveg" ? "" : `${me.diet} `}diet{me.allergens.length ? ` and avoids ${me.allergens.join(", ").replace(/_/g, " ")}` : ""}.</p>
              <div className="chips">{suggestions(hasOrders).map((s) => <button key={s} onClick={() => ask(s)}>{s}</button>)}</div>
            </div>
          )}
          {entries.map((e, i) => (
            <article key={i} className={e.role}>
              {e.tools?.map((t) => (
                <details key={t.id} className={`tool ${t.ok === undefined ? "running" : t.ok ? "ok" : "stopped"}`}>
                  <summary>{t.ok === false ? `Stopped: ${t.name.replace(/_/g, " ")}` : t.ok ? TOOL_LABELS[t.name] ?? t.name : "Working…"}{t.note && <span> · {t.note}</span>}</summary>
                  <code>{t.name} {JSON.stringify(t.args)}</code>
                </details>
              ))}
              {e.text ? <p>{e.text}</p> : e.role === "assistant" && busy && i === entries.length - 1 && <p className="thinking">Thinking…</p>}
              {e.preview && (
                <div className="preview">
                  <h3>{e.preview.restaurant.name}</h3>
                  <ul>{e.preview.items.map((it) => <li key={`${it.dish_id}${it.added_by}`}><span>{it.quantity} × {it.name}</span><span>{rupees(it.line_total)}</span></li>)}</ul>
                  <p className="total"><span>Total</span><b>{rupees(e.preview.total)}</b></p>
                  <p className="hint">About {e.preview.eta_minutes} min to {e.preview.delivery_address}</p>
                  {e.preview.warnings.map((w) => <p key={w} className="warn">{w}</p>)}
                  {awaitingYes && i === lastPreview && <button className="primary" onClick={() => ask("Yes, place the order")}>Yes, place the order</button>}
                </div>
              )}
            </article>
          ))}
          <div ref={bottom} />
        </div>
        <form className="composer" onSubmit={(e: FormEvent) => { e.preventDefault(); void ask(input); }}>
          <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={1000} aria-label="Message Genie" placeholder={voice.listening ? "Listening…" : "Ask in English, Hindi or Hinglish"} />
          {voice.supported && <button type="button" className={`secondary ${voice.listening ? "live" : ""}`} aria-pressed={voice.listening} onClick={voice.listen} disabled={busy}>{voice.listening ? "Stop" : "Speak"}</button>}
          <button className="primary" disabled={busy || !input.trim()}>Send</button>
        </form>
        {speakReplies && <button className="link" onClick={() => { setSpeakReplies(false); speechSynthesis.cancel(); }}>Stop reading replies aloud</button>}
      </main>
      <CartPanel cart={cart} order={order} onCart={setCart} onOrder={setOrder} />
      {dialog === "profile" && <ProfileDialog me={me} onClose={() => setDialog(null)} onSaved={onProfileChange} />}
      {dialog === "connect" && <ConnectDialog onClose={() => setDialog(null)} />}
    </div>
  );
}
