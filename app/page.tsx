"use client";
import { useCallback, useEffect, useState } from "react";
import { AuthScreen } from "@/components/AuthScreen";
import { GenieApp } from "@/components/GenieApp";
import { api, type Me } from "@/components/api";

export default function Home() {
  const [me, setMe] = useState<Me | null>();
  const load = useCallback(() => void api<Me>("/api/me").then(setMe, () => setMe(null)), []);
  useEffect(load, [load]);

  if (me === undefined) return <main className="loading" aria-busy="true"><p className="logo">twiggy</p></main>;
  return me ? <GenieApp me={me} onProfileChange={load} onLogout={() => setMe(null)} /> : <AuthScreen onDone={load} />;
}
