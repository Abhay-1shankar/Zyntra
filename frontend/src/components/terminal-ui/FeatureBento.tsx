"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  Zap,
  ShieldCheck,
  Database,
  MousePointer2,
  GitMerge,
  Activity,
  ArrowUpRight,
} from "lucide-react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Shield01Icon, LockKeyIcon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

export interface FeatureBentoProps {
  className?: string;
}

const DESK_INSTRUMENTS = [
  { symbol: "BTCUSD", bid: "96,420.50", ask: "96,421.20", delta: "+2.48%", positive: true },
  { symbol: "XAUUSD", bid: "2,684.20", ask: "2,684.55", delta: "+0.42%", positive: true },
  { symbol: "EURUSD", bid: "1.05420", ask: "1.05432", delta: "-0.18%", positive: false },
  { symbol: "US500", bid: "5,980.10", ask: "5,980.60", delta: "+0.65%", positive: true },
];

const bentoCardClass = cn(
  "group relative flex flex-col justify-between overflow-hidden rounded-xl border border-[#222226] bg-[#111113] p-5 lg:p-7 transition-colors duration-300 antialiased hover:border-[#2E2E35]",
  "shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04),0_8px_24px_-12px_rgba(0,0,0,0.8)]"
);

export function FeatureBento({ className }: FeatureBentoProps) {
  const [hoveredCard, setHoveredCard] = useState<number | null>(null);

  return (
    <section
      id="features"
      className={cn(
        "flex w-full flex-col items-center justify-center bg-[#09090B] px-6 py-20 font-sans antialiased sm:px-10 md:px-16 lg:px-20",
        className
      )}
    >
      <div className="mb-10 flex w-full max-w-6xl flex-col gap-3">
        <span className="font-mono text-xs uppercase tracking-widest text-[#FCD535]">
          Core Engine Architecture
        </span>
        <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
          Built for institutional precision.
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-[#A1A1AA] sm:text-base">
          Every tick, margin check, and position close flows through a deterministic
          execution pipeline linking Zustand client state, FastAPI WebSockets, and Neon PostgreSQL.
        </p>
      </div>

      <div className="flex w-full max-w-6xl flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Top Left Card: Atomic Execution Pipeline */}
          <div
            className={cn(
              bentoCardClass,
              "flex min-h-[340px] flex-col md:col-span-2"
            )}
            onMouseEnter={() => setHoveredCard(1)}
            onMouseLeave={() => setHoveredCard(null)}
          >
            {/* Interactive Pipeline Mockup */}
            <div className="relative mb-8 flex flex-1 items-start justify-center overflow-visible">
              <motion.div
                className="relative z-20 flex w-full max-w-sm -translate-y-4 flex-col rounded-b-xl border border-t-0 border-[#222226] bg-[#09090B]/95 p-4 shadow-sm"
                initial={{ marginBottom: 0 }}
                animate={
                  hoveredCard === 1
                    ? { marginBottom: -40 }
                    : { marginBottom: 0 }
                }
                transition={{
                  duration: 0.35,
                  delay: hoveredCard === 1 ? 1.15 : 0,
                  ease: "easeInOut",
                }}
              >
                {/* Node 1: L2 Stream */}
                <div className="relative z-10 flex items-center gap-3 rounded-lg border border-[#222226] bg-[#111113] p-3">
                  <div className="flex size-8 items-center justify-center rounded-md bg-[#FCD535]/15 text-[#FCD535]">
                    <Zap className="size-4" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-white">
                      L2 Market Feed
                    </span>
                    <span className="font-mono text-[11px] text-[#A1A1AA] tabular-nums">
                      BTCUSD Bid 96,420.50 • Ask 96,421.20
                    </span>
                  </div>
                </div>

                {/* Connector 1 */}
                <div className="relative z-0 mx-auto h-5 w-px">
                  <div className="absolute inset-0 w-full bg-[#222226]" />
                  <motion.div
                    className="absolute top-0 w-full bg-[#FCD535]"
                    initial={{ height: "0%" }}
                    animate={
                      hoveredCard === 1 ? { height: "100%" } : { height: "0%" }
                    }
                    transition={{
                      duration: 0.25,
                      delay: hoveredCard === 1 ? 0.1 : 0,
                      ease: "linear",
                    }}
                  />
                </div>

                {/* Node 2: Risk Engine */}
                <motion.div
                  className="relative z-10 flex items-center gap-3 rounded-lg border border-[#222226] bg-[#111113] p-3"
                  initial={{ opacity: 0.6, scale: 0.98 }}
                  animate={
                    hoveredCard === 1
                      ? { opacity: 1, scale: 1 }
                      : { opacity: 0.6, scale: 0.98 }
                  }
                  transition={{
                    duration: 0.35,
                    delay: hoveredCard === 1 ? 0.35 : 0,
                  }}
                >
                  <div className="flex size-8 items-center justify-center rounded-md bg-sky-500/15 text-sky-400">
                    <ShieldCheck className="size-4" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-white">
                      Margin &amp; Risk Gate
                    </span>
                    <span className="font-mono text-[11px] text-[#A1A1AA] tabular-nums">
                      Free Margin Verified • SL/TP Validated
                    </span>
                  </div>
                </motion.div>

                {/* Connector 2 */}
                <div className="relative z-0 mx-auto h-5 w-px">
                  <div className="absolute inset-0 w-full bg-[#222226]" />
                  <motion.div
                    className="absolute top-0 w-full bg-[#0ECB81]"
                    initial={{ height: "0%" }}
                    animate={
                      hoveredCard === 1 ? { height: "100%" } : { height: "0%" }
                    }
                    transition={{
                      duration: 0.25,
                      delay: hoveredCard === 1 ? 0.65 : 0,
                      ease: "linear",
                    }}
                  />
                </div>

                {/* Node 3: PostgreSQL Commit */}
                <motion.div
                  className="relative z-10 flex items-center gap-3 rounded-lg border border-[#222226] bg-[#111113] p-3"
                  initial={{ opacity: 0.6, scale: 0.98 }}
                  animate={
                    hoveredCard === 1
                      ? { opacity: 1, scale: 1 }
                      : { opacity: 0.6, scale: 0.98 }
                  }
                  transition={{
                    duration: 0.35,
                    delay: hoveredCard === 1 ? 0.9 : 0,
                  }}
                >
                  <div className="flex size-8 items-center justify-center rounded-md bg-[#0ECB81]/15 text-[#0ECB81]">
                    <Database className="size-4" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-white">
                      Atomic Settlement
                    </span>
                    <span className="font-mono text-[11px] text-[#A1A1AA] tabular-nums">
                      Position Committed • Balance Locked
                    </span>
                  </div>
                </motion.div>

                {/* Sliding Bonus Panel */}
                <motion.div
                  className="overflow-hidden rounded-md bg-[#0ECB81]/10 ring-1 ring-[#0ECB81]/30"
                  initial={{ height: 0, opacity: 0, marginTop: 0 }}
                  animate={
                    hoveredCard === 1
                      ? { height: 34, opacity: 1, marginTop: 8 }
                      : { height: 0, opacity: 0, marginTop: 0 }
                  }
                  transition={{
                    duration: 0.35,
                    delay: hoveredCard === 1 ? 1.15 : 0,
                    ease: "easeInOut",
                  }}
                >
                  <div className="flex h-full w-full items-center justify-between px-3">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0ECB81]">
                      Order Filled
                    </span>
                    <span className="rounded border border-[#0ECB81]/30 bg-[#0ECB81]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0ECB81] tabular-nums">
                      &lt;12ms RTT
                    </span>
                  </div>
                </motion.div>
              </motion.div>
            </div>

            <div className="relative z-10 flex flex-col gap-2">
              <h3 className="flex items-center gap-2 text-xl font-semibold text-white sm:text-2xl">
                <span>Atomic execution pipeline</span>
                <GitMerge className="size-5 text-[#FCD535]" />
              </h3>
              <p className="max-w-lg text-sm leading-relaxed text-[#A1A1AA] sm:text-base">
                Optimistic Zustand order tickets paired with server-side margin
                locking, SL/TP bounds checking, and instant PostgreSQL persistence.
              </p>
            </div>
          </div>

          {/* Top Right Card: Security & Auth Integrity */}
          <div
            className={cn(
              bentoCardClass,
              "min-h-[340px] flex-col justify-between md:col-span-1"
            )}
            onMouseEnter={() => setHoveredCard(2)}
            onMouseLeave={() => setHoveredCard(null)}
          >
            <div className="relative z-10 flex flex-col gap-2">
              <h3 className="text-xl font-semibold text-white sm:text-2xl">
                Session &amp; ledger integrity
              </h3>
              <p className="text-sm leading-relaxed text-[#A1A1AA]">
                RS256 JWT verification via Clerk and isolated per-trader accounts
                protecting every execution and position close.
              </p>
            </div>

            <div className="relative mt-4 flex w-full flex-1 items-center justify-center overflow-hidden">
              <svg width="0" height="0" className="absolute">
                <defs>
                  <linearGradient
                    id="zyntra-shield-grad"
                    x1="0%"
                    y1="0%"
                    x2="0%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#FCD535" stopOpacity="0.65" />
                    <stop offset="100%" stopColor="#FCD535" stopOpacity="0.95" />
                  </linearGradient>
                </defs>
              </svg>

              {/* Background Grid Pattern */}
              <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff10_1px,transparent_1px),linear-gradient(to_bottom,#ffffff10_1px,transparent_1px)] bg-[size:24px_24px] [mask-image:radial-gradient(ellipse_60%_60%_at_center,white_30%,transparent_100%)]" />

              {/* Cross Lines */}
              <div className="absolute top-1/2 right-0 left-0 h-px -translate-y-1/2 bg-[#FCD535]/20 [mask-image:linear-gradient(to_right,transparent,white_50%,transparent)]" />
              <div className="absolute top-0 bottom-0 left-1/2 w-px -translate-x-1/2 bg-[#FCD535]/20 [mask-image:linear-gradient(to_bottom,transparent,white_50%,transparent)]" />

              {/* Animated Beams */}
              <div className="absolute top-1/2 right-0 left-0 h-px -translate-y-1/2 overflow-hidden [mask-image:linear-gradient(to_right,transparent,white_50%,transparent)]">
                <motion.div
                  className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-[#FCD535] to-transparent"
                  initial={{ left: "-50%" }}
                  animate={hoveredCard === 2 ? { left: "100%" } : { left: "-50%" }}
                  transition={{
                    duration: 1.8,
                    ease: "linear",
                    repeat: hoveredCard === 2 ? Infinity : 0,
                  }}
                />
              </div>

              <div className="absolute top-0 bottom-0 left-1/2 w-px -translate-x-1/2 overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,white_50%,transparent)]">
                <motion.div
                  className="absolute inset-x-0 h-1/2 bg-gradient-to-b from-transparent via-[#FCD535] to-transparent"
                  initial={{ top: "-50%" }}
                  animate={hoveredCard === 2 ? { top: "100%" } : { top: "-50%" }}
                  transition={{
                    duration: 2.0,
                    ease: "linear",
                    repeat: hoveredCard === 2 ? Infinity : 0,
                    delay: 0.2,
                  }}
                />
              </div>

              {/* Shield & Lock */}
              <div className="relative z-10 flex scale-[0.78] items-center justify-center">
                <div className="text-[#A1A1AA] drop-shadow-[0_12px_24px_rgba(252,213,53,0.18)]">
                  <HugeiconsIcon
                    icon={Shield01Icon}
                    size={170}
                    fill="url(#zyntra-shield-grad)"
                    stroke="currentColor"
                    strokeWidth={1}
                  />
                </div>
                <div className="absolute top-[47%] -translate-y-1/2 text-[#09090B]">
                  <HugeiconsIcon
                    icon={LockKeyIcon}
                    size={48}
                    strokeWidth={2.5}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Card: Multi-Asset Market Desk */}
          <div
            className={cn(
              bentoCardClass,
              "min-h-[290px] flex-col items-stretch gap-8 p-0! md:col-span-3 md:flex-row"
            )}
            onMouseEnter={() => setHoveredCard(3)}
            onMouseLeave={() => setHoveredCard(null)}
          >
            <div className="relative z-10 flex flex-1 flex-col items-start justify-center gap-3 p-6 md:p-8">
              <h3 className="flex items-center gap-2 text-xl font-semibold text-white sm:text-2xl">
                <span>Multi-asset market desk</span>
                <Activity className="size-5 text-[#0ECB81]" />
              </h3>
              <p className="max-w-lg text-sm leading-relaxed text-[#A1A1AA] sm:text-base">
                Monitor Crypto, Forex, Gold Spot, and S&amp;P 500 CFDs in one docked
                workspace with TradingView Lightweight Charts and live floating PnL.
              </p>
              <Link
                href="/terminal"
                className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#FCD535] px-5 py-2.5 text-sm font-semibold text-[#09090B] transition-all hover:bg-[#E5BE2B] active:scale-[0.98]"
              >
                <span>Open Live Terminal</span>
                <ArrowUpRight className="size-4" />
              </Link>
            </div>

            <div className="relative flex min-h-[260px] w-full flex-1 items-end justify-end overflow-hidden pt-4 md:pt-8">
              <div className="relative flex w-full flex-col pl-6 md:pl-0">
                {/* Asset Class Chips */}
                <div className="relative z-20 mb-3 flex flex-wrap gap-2 pr-6">
                  {["CRYPTO", "FOREX", "COMMODITIES", "INDICES"].map((tag) => (
                    <span
                      key={tag}
                      className="rounded border border-[#222226] bg-[#09090B] px-2.5 py-1 font-mono text-[10px] font-semibold tracking-wider text-[#A1A1AA]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>

                {/* Live Watchlist Desk Preview */}
                <div className="relative flex min-h-[215px] w-full flex-col gap-2.5 overflow-hidden rounded-tl-xl border-t border-l border-[#222226] bg-[#09090B] p-4 pt-5">
                  <div className="grid grid-cols-4 border-b border-[#222226] pb-2 font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                    <span>Symbol</span>
                    <span className="text-right">Bid</span>
                    <span className="text-right">Ask</span>
                    <span className="text-right">24h</span>
                  </div>

                  {DESK_INSTRUMENTS.map((row) => (
                    <div
                      key={row.symbol}
                      className="grid grid-cols-4 items-center rounded border border-[#222226]/70 bg-[#111113] px-3 py-2 font-mono text-xs tabular-nums"
                    >
                      <span className="font-semibold text-white">
                        {row.symbol}
                      </span>
                      <span className="text-right text-[#F6465D]">{row.bid}</span>
                      <span className="text-right text-[#0ECB81]">{row.ask}</span>
                      <span
                        className={cn(
                          "text-right font-semibold",
                          row.positive ? "text-[#0ECB81]" : "text-[#F6465D]"
                        )}
                      >
                        {row.delta}
                      </span>
                    </div>
                  ))}

                  {/* Floating Telemetry Cursors */}
                  <motion.div
                    className="pointer-events-none absolute top-14 left-[28%] z-20 flex flex-col items-start drop-shadow-md"
                    initial={{ x: 0, y: 0 }}
                    animate={
                      hoveredCard === 3 ? { x: 26, y: 10 } : { x: 0, y: 0 }
                    }
                    transition={{ duration: 0.65, ease: "easeOut" }}
                  >
                    <MousePointer2 className="size-4 -rotate-12 fill-[#0ECB81] text-[#0ECB81]" />
                    <div className="mt-1 ml-2 rounded rounded-tl-none bg-[#0ECB81] px-2 py-0.5 font-mono text-[10px] font-bold text-[#09090B]">
                      +$1,240.50 PnL
                    </div>
                  </motion.div>

                  <motion.div
                    className="pointer-events-none absolute right-[16%] bottom-8 z-20 flex flex-col items-start drop-shadow-md"
                    initial={{ x: 0, y: 0 }}
                    animate={
                      hoveredCard === 3 ? { x: -20, y: -12 } : { x: 0, y: 0 }
                    }
                    transition={{ duration: 0.65, ease: "easeOut" }}
                  >
                    <MousePointer2 className="size-4 -rotate-12 fill-[#FCD535] text-[#FCD535]" />
                    <div className="mt-1 ml-2 rounded rounded-tl-none bg-[#FCD535] px-2 py-0.5 font-mono text-[10px] font-bold text-[#09090B]">
                      L2 Streaming
                    </div>
                  </motion.div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default FeatureBento;
