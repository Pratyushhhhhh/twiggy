import type { Metadata, Viewport } from "next";
import { Baloo_2, Mukta } from "next/font/google";
import "./globals.css";

// Both families are drawn for Latin and Devanagari together, so Hindi and English replies match.
const display = Baloo_2({ subsets: ["latin", "devanagari"], variable: "--font-display" });
const text = Mukta({ subsets: ["latin", "devanagari"], weight: ["400", "500", "600", "700"], variable: "--font-text" });

export const metadata: Metadata = {
  title: "Twiggy Genie",
  description: "Order food by chatting. Your diet, allergies and budget are always respected.",
};
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffc629" }, { media: "(prefers-color-scheme: dark)", color: "#54112a" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`}>
      <body>{children}</body>
    </html>
  );
}
