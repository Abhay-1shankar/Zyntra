import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Zyntra Terminal | Live Trading Dashboard",
  description:
    "Real-time multi-asset paper trading terminal — Forex, Crypto, US Equities.",
};

// Layout wrapper for /terminal trading dashboard routes (protected by src/proxy.ts).
export default function TerminalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
