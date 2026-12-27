import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Twiggy Genie",
  description: "Order food by chatting. Your diet, allergies and budget are always respected.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#17352b" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
