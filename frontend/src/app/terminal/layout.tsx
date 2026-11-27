import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Zyntra Terminal | Live Trading Dashboard",
  description:
    "Real-time multi-asset paper trading terminal — Forex, Crypto, US Equities.",
};

// This layout can later hold the persistent sidebar, header, and tab strip.
// It is implicitly protected because the Clerk middleware blocks unauthenticated
// access to all /terminal/** routes.
export default function TerminalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
