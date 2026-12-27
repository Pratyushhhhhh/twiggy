"use client";
import { useState, type FormEvent } from "react";
import { api } from "./api";
import { Thali } from "./DishArt";
import { ProfileFields, readProfile } from "./ProfileFields";

export function AuthScreen({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"guest" | "form" | null>(null);

  async function run(kind: "guest" | "form", url: string, data?: object) {
    setBusy(kind);
    setError("");
    try {
      await api(url, "POST", data);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const account = { email: f.get("email"), password: f.get("password") };
    void run("form", `/api/auth/${mode}`, mode === "login" ? account : { ...account, ...readProfile(e.currentTarget) });
  }

  return (
    <main className="auth">
      <section className="pitch">
        <p className="logo">twiggy</p>
        <div className="pitch-text">
          <h1>Say what you’re craving. Genie orders it.</h1>
          <p>Tell it your budget, your time, your allergies. It finds the dish, shows you the bill, and orders only when you say yes.</p>
          <button className="primary big" disabled={busy !== null} onClick={() => run("guest", "/api/auth/guest")}>{busy === "guest" ? "Setting the table…" : "Try it as a guest"}</button>
          <p className="hint">Guests start as vegetarian with a peanut allergy, in Bengaluru. You can change that any time.</p>
        </div>
        <Thali />
      </section>
      <section className="entry">
        <form onSubmit={submit}>
          <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
          <label>Email<input name="email" type="email" required autoComplete="email" /></label>
          <label>Password<input name="password" type="password" required minLength={mode === "signup" ? 8 : 1} autoComplete={mode === "login" ? "current-password" : "new-password"} />{mode === "signup" && <small>At least 8 characters</small>}</label>
          {mode === "signup" && <ProfileFields />}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary big" disabled={busy !== null}>{busy === "form" ? "One moment…" : mode === "login" ? "Log in" : "Create account"}</button>
          <button type="button" className="link" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); }}>
            {mode === "login" ? "New here? Create an account" : "Have an account? Log in"}
          </button>
        </form>
      </section>
    </main>
  );
}
