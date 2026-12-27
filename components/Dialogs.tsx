"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, type Me } from "./api";
import { ProfileFields, readProfile } from "./ProfileFields";

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <header><h2>{title}</h2><button type="button" className="link" onClick={() => ref.current?.close()}>Close</button></header>
      {children}
    </dialog>
  );
}

export function ProfileDialog({ me, onClose, onSaved }: { me: Me; onClose: () => void; onSaved: () => void }) {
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
        <button className="primary">Save profile</button>
      </form>
    </Dialog>
  );
}

export function ConnectDialog({ onClose }: { onClose: () => void }) {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const url = `${location.origin}/mcp`;
  const config = JSON.stringify({ mcpServers: { twiggy: { command: "npx", args: ["-y", "mcp-remote", url, "--header", "Authorization:${TWIGGY_AUTH}"], env: { TWIGGY_AUTH: `Bearer ${token}` } } } }, null, 2);
  return (
    <Dialog title="Use Twiggy in your AI assistant" onClose={onClose}>
      <p>Twiggy works in Cursor and any other MCP client. The server address is <code>{url}</code>.</p>
      {token ? (
        <>
          <p>Paste this into your assistant’s MCP settings file and restart it. The token gives access to your Twiggy account, so keep it private. It is shown only once.</p>
          <pre tabIndex={0}>{config}</pre>
          <button className="primary" onClick={() => void navigator.clipboard.writeText(config)}>Copy setup</button>
        </>
      ) : <button className="primary" onClick={() => api<{ token: string }>("/api/tokens", "POST").then((r) => setToken(r.token), (e) => setError(e.message))}>Create my token</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </Dialog>
  );
}
