"use client";
import { useState, type FormEvent } from "react";
import { api } from "./api";
import { ProfileFields, readProfile } from "./ProfileFields";

export function AuthScreen({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(url: string, data?: object) {
    setBusy(true);
    setError("");
    try {
      await api(url, "POST", data);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const account = { email: f.get("email"), password: f.get("password") };
    void run(`/api/auth/${mode}`, mode === "login" ? account : { ...account, ...readProfile(e.currentTarget) });
  }

  return (
    <main className="auth">
      <section className="pitch">
        <p className="logo">twiggy</p>
        <h1>Tell Genie what you feel like eating.</h1>
        <p>“Something spicy under ₹300 in 30 minutes, no peanuts.” Genie finds it, shows you the cart, and orders only when you say yes.</p>
        <button className="primary" disabled={busy} onClick={() => run("/api/auth/guest")}>Try it as a guest</button>
        <p className="hint">The guest profile is vegetarian with a peanut allergy, in Bengaluru. You can change it.</p>
      </section>
      <form className="card" onSubmit={submit}>
        <h2>{mode === "login" ? "Log in" : "Create your account"}</h2>
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Password<input name="password" type="password" required minLength={mode === "signup" ? 8 : 1} autoComplete={mode === "login" ? "current-password" : "new-password"} /></label>
        {mode === "signup" && <ProfileFields />}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{mode === "login" ? "Log in" : "Create account"}</button>
        <button type="button" className="link" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); }}>
          {mode === "login" ? "New here? Create an account" : "Have an account? Log in"}
        </button>
      </form>
    </main>
  );
}
