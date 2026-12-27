"use client";
import { useEffect, useRef, useState } from "react";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Speech in and out with the browser's own engine, so no audio passes through our server. */
export function useVoice(onPartial: (text: string) => void, onHeard: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recognition = useRef<any>(null);
  useEffect(() => setSupported("SpeechRecognition" in window || "webkitSpeechRecognition" in window), []);

  function listen() {
    if (listening) return recognition.current?.stop();
    speechSynthesis?.cancel();
    const Engine = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    const r = (recognition.current = new Engine());
    r.lang = "en-IN"; // Indian English also handles Hinglish well
    r.interimResults = true;
    // Phones report a growing guess ("order", "order me", ...). Show it, but send only once, at the end.
    let heard = "";
    r.onresult = (e: any) => {
      heard = e.results[e.results.length - 1][0].transcript;
      onPartial(heard);
    };
    r.onend = () => {
      setListening(false);
      const text = heard.trim();
      heard = "";
      if (text) onHeard(text);
    };
    r.start();
    setListening(true);
  }
  function speak(text: string) {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(text.replace(/₹\s?/g, "rupees "));
    u.lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }
  return { supported, listening, listen, speak };
}
