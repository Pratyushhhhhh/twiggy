"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, rupees, type Me, type Order } from "./api";
import { DishArt } from "./DishArt";
import { Icon } from "./Icon";
import { ProfileFields, readProfile } from "./ProfileFields";

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  const close = () => { ref.current?.close(); onClose(); };
  return (
    <dialog ref={ref} onClose={onClose} onCancel={onClose} onClick={(e) => { if (e.target === ref.current) close(); }} aria-label={title}>
      <div className="sheet">
        <header><h2>{title}</h2><button type="button" className="round" aria-label="Close" onClick={close}><Icon name="close" /></button></header>
        {children}
      </div>
    </dialog>
  );
}

export function ProfileDialog({ me, onClose, onSaved, onLogout }: { me: Me; onClose: () => void; onSaved: () => void; onLogout: () => void }) {
  const [error, setError] = useState("");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      await api("/api/me", "PUT", readProfile(e.currentTarget));
      onSaved();
      onClose();
    } catch (err) { setError((err as Error).message); }
  }
  return (
    <Dialog title="Your profile" onClose={onClose}>
      <form onSubmit={save}>
        <ProfileFields me={me} />
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions"><button className="primary big">Save profile</button><button type="button" className="secondary big" onClick={onLogout}>Log out</button></div>
      </form>
    </Dialog>
  );
}

export function ConnectDialog({ onClose }: { onClose: () => void }) {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const url = `${location.origin}/mcp`;
  const config = JSON.stringify({ mcpServers: { twiggy: { command: "npx", args: ["-y", "mcp-remote", url, "--header", "Authorization:${TWIGGY_AUTH}"], env: { TWIGGY_AUTH: `Bearer ${token}` } } } }, null, 2);
  return (
    <Dialog title="Use Twiggy in your AI assistant" onClose={onClose}>
      <p>Twiggy works in Cursor and any other MCP client. The server address is <code>{url}</code>.</p>
      {token ? (
        <>
          <p>Paste this into your assistant’s MCP settings file and restart it. The token gives access to your Twiggy account, so keep it private. It is shown only once.</p>
          <pre tabIndex={0}>{config}</pre>
          <button className="primary big" onClick={() => void navigator.clipboard.writeText(config).then(() => setCopied(true), () => setError("Could not copy. Select the text above instead."))}>{copied ? "Copied" : "Copy setup"}</button>
        </>
      ) : <button className="primary big" onClick={() => api<{ token: string }>("/api/tokens", "POST").then((r) => setToken(r.token), (e) => setError(e.message))}>Create my token</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </Dialog>
  );
}

/** Past orders. "Order again" goes through Genie, so today's prices, diet and opening times are checked again. */
export function OrdersDialog({ onClose, onAsk }: { onClose: () => void; onAsk: (text: string) => void }) {
  const [orders, setOrders] = useState<Order[]>();
  const [error, setError] = useState("");
  useEffect(() => { api<{ orders: Order[] }>("/api/orders").then((r) => setOrders(r.orders), (e) => setError(e.message)); }, []);
  return (
    <Dialog title="Your orders" onClose={onClose}>
      {error && <p className="error" role="alert">{error}</p>}
      {!orders && !error && <p className="hint" aria-busy="true">Loading your orders…</p>}
      {orders?.length === 0 && <p>No orders yet. Your first one will show up here.</p>}
      <ul className="history">
        {orders?.map((o) => (
          <li key={o.order_id}>
            <DishArt name={o.items[0].name} size={64} />
            <div>
              <h3>{o.restaurant_name}</h3>
              <p>{o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
              <p className="hint">{rupees(o.total)} · {o.status.toLowerCase().replace(/_/g, " ")} · {new Date(o.placed_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</p>
            </div>
            <button className="secondary" onClick={() => { onClose(); onAsk(`Order again from ${o.restaurant_name}: ${o.items.map((i) => `${i.quantity} ${i.name}`).join(", ")}`); }}>Order again</button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
