"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { motion, AnimatePresence, type Variants } from "motion/react";
import {
  FaChevronDown,
  FaArrowRight,
  FaArrowDown,
  FaBars,
  FaXmark,
} from "react-icons/fa6";

export interface LandingHeroNavItem {
  label: string;
  href: string;
  hasDropdown?: boolean;
}

export interface LandingHeroStat {
  value: string;
  label: string;
}

export interface LandingHeroProps {
  logo?: ReactNode;
  logoText?: string;
  navItems?: LandingHeroNavItem[];
  signInText?: string;
  signInHref?: string;
  tagline?: string;
  titleLine1?: string;
  titleLine2?: string;
  description?: string;
  primaryCtaText?: string;
  primaryCtaHref?: string;
  secondaryCtaText?: string;
  secondaryCtaHref?: string;
  stats?: LandingHeroStat[];
  scrollText?: string;
  scrollHref?: string;
}

const container: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      delayChildren: 0.1,
      staggerChildren: 0.09,
    },
  },
};

const item: Variants = {
  hidden: { opacity: 0, y: 18, filter: "blur(8px)" },
  visible: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { type: "spring", duration: 0.6, bounce: 0 },
  },
};

function ZyntraMark() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="inline-block h-3 w-3 bg-[#FCD535]" />
      <span className="font-sans text-lg font-bold tracking-tight text-white">
        ZYNTRA
      </span>
      <span className="border border-[#222226] bg-[#111113] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-[#A1A1AA]">
        ENGINE
      </span>
    </span>
  );
}

export function LandingHero({
  logo,
  logoText,
  navItems = [
    { label: "Architecture", href: "#features" },
    { label: "Terminal", href: "/terminal" },
    { label: "Portfolio", href: "/portfolio" },
    { label: "Create Account", href: "/sign-up" },
  ],
  signInText = "Sign in",
  signInHref = "/sign-in",
  tagline = "MULTI-ASSET PAPER EXECUTION • REAL-TIME L2 STREAMING",
  titleLine1 = "Institutional Execution.",
  titleLine2 = "Zero Capital Risk.",
  description = "Trade Crypto, Forex, Gold, and US Equities on a sub-millisecond WebSocket market engine backed by atomic margin accounting and PostgreSQL position settlement.",
  primaryCtaText = "Launch Terminal",
  primaryCtaHref = "/terminal",
  secondaryCtaText = "Open Demo Account",
  secondaryCtaHref = "/sign-up",
  stats = [
    { value: "< 12ms", label: "Binance L2 Proxy Latency" },
    { value: "5 Markets", label: "Crypto, FX, Metals & Indices" },
    { value: "$10,000", label: "Instant Demo Balance (1:500)" },
  ],
  scrollText = "Explore Engine Architecture",
  scrollHref = "#features",
}: LandingHeroProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <section className="relative min-h-screen w-full overflow-hidden border-b border-[#222226] bg-[#09090B] font-sans text-[#F4F4F5]">
      {/* Institutional Dark Architectural Backdrop */}
      <div className="pointer-events-none absolute inset-0 z-0">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_75%_50%_at_50%_-10%,rgba(252,213,53,0.12),transparent_65%),radial-gradient(ellipse_55%_45%_at_85%_80%,rgba(14,203,129,0.08),transparent_60%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_85%_75%_at_50%_40%,black_40%,transparent_100%)]" />
      </div>

      {/* Top Navigation */}
      <motion.header
        initial={{ opacity: 0, y: -12, filter: "blur(6px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ type: "spring", duration: 0.55, bounce: 0 }}
        className="absolute top-0 left-0 z-30 w-full"
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-6 sm:px-10 md:px-16 lg:px-20">
          <Link href="/" className="flex items-center gap-2.5">
            {logo || <ZyntraMark />}
            {logoText && (
              <span className="font-sans text-lg font-semibold tracking-tight text-white">
                {logoText}
              </span>
            )}
          </Link>

          <nav className="hidden items-center gap-8 md:flex">
            {navItems.map((navItem) => (
              <Link
                key={navItem.label}
                href={navItem.href}
                prefetch={
                  navItem.href.startsWith("/sign-in") || navItem.href.startsWith("/sign-up")
                    ? false
                    : undefined
                }
                className="group flex items-center gap-1.5 text-sm font-medium text-[#A1A1AA] transition-colors duration-200 hover:text-white"
              >
                <span>{navItem.label}</span>
                {navItem.hasDropdown && (
                  <FaChevronDown className="h-3 w-3 text-[#71717A] transition-transform duration-200 group-hover:translate-y-0.5" />
                )}
              </Link>
            ))}
          </nav>

          <div className="hidden md:block">
            <Link
              href={signInHref}
              prefetch={false}
              className="rounded-lg border border-[#222226] bg-[#111113] px-5 py-2 text-sm font-medium text-[#F4F4F5] transition-all duration-200 hover:border-[#FCD535]/60 hover:bg-[#18181B]"
            >
              {signInText}
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex items-center justify-center rounded-lg border border-[#222226] bg-[#111113] p-2 text-[#F4F4F5] transition-colors hover:bg-[#18181B] md:hidden"
            aria-label="Toggle navigation menu"
          >
            <FaBars className="h-5 w-5" />
          </button>
        </div>
      </motion.header>

      {/* Mobile Drawer */}
      <AnimatePresence initial={false}>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -12, filter: "blur(8px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -8, filter: "blur(6px)" }}
            transition={{ type: "spring", duration: 0.3, bounce: 0 }}
            className="fixed inset-0 z-50 flex flex-col bg-[#09090B]/98 p-6 backdrop-blur-md md:hidden"
          >
            <div className="flex items-center justify-between">
              <Link href="/" onClick={() => setMobileMenuOpen(false)}>
                {logo || <ZyntraMark />}
              </Link>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center rounded-lg border border-[#222226] bg-[#111113] p-2 text-[#F4F4F5]"
                aria-label="Close menu"
              >
                <FaXmark className="h-5 w-5" />
              </button>
            </div>

            <nav className="mt-12 flex flex-col gap-5">
              {navItems.map((navItem) => (
                <Link
                  key={navItem.label}
                  href={navItem.href}
                  prefetch={
                    navItem.href.startsWith("/sign-in") || navItem.href.startsWith("/sign-up")
                      ? false
                      : undefined
                  }
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between border-b border-[#222226] pb-3.5 text-lg font-medium text-[#F4F4F5] transition-colors hover:text-[#FCD535]"
                >
                  <span>{navItem.label}</span>
                </Link>
              ))}
            </nav>

            <div className="mt-auto flex flex-col gap-3">
              <Link
                href={signInHref}
                prefetch={false}
                onClick={() => setMobileMenuOpen(false)}
                className="flex w-full items-center justify-center rounded-lg border border-[#222226] bg-[#111113] py-3 text-base font-medium text-[#F4F4F5]"
              >
                {signInText}
              </Link>
              <Link
                href={primaryCtaHref}
                onClick={() => setMobileMenuOpen(false)}
                className="flex w-full items-center justify-center rounded-lg bg-[#FCD535] py-3 text-base font-semibold text-[#09090B]"
              >
                {primaryCtaText}
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Hero Content */}
      <div className="relative z-10 mx-auto flex min-h-screen max-w-7xl flex-col justify-between px-6 pt-32 pb-12 sm:px-10 md:px-16 md:pt-40 lg:px-20 lg:pt-44">
        <motion.div
          variants={container}
          initial="hidden"
          animate="visible"
          className="flex flex-1 flex-col justify-center"
        >
          <div className="max-w-4xl">
            {tagline && (
              <motion.div
                variants={item}
                className="mb-6 inline-flex items-center gap-2.5 rounded-md border border-[#222226] bg-[#111113] px-3.5 py-1.5 font-mono text-xs tracking-wider text-[#A1A1AA]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#0ECB81]" />
                <span>{tagline}</span>
              </motion.div>
            )}

            <motion.h1
              variants={item}
              className="mb-6 text-4xl font-semibold leading-[1.08] tracking-tight text-white sm:text-5xl md:text-6xl lg:text-7xl"
            >
              {titleLine1 && <span className="block">{titleLine1}</span>}
              {titleLine2 && (
                <span className="block text-[#A1A1AA]">{titleLine2}</span>
              )}
            </motion.h1>

            {description && (
              <motion.p
                variants={item}
                className="mb-4 max-w-2xl text-base leading-relaxed text-[#A1A1AA] sm:text-lg"
              >
                {description}
              </motion.p>
            )}

            <motion.div
              variants={item}
              className="mt-8 flex flex-wrap items-center gap-4 sm:gap-6"
            >
              {primaryCtaText && (
                <Link
                  href={primaryCtaHref}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#FCD535] px-7 py-3.5 text-sm font-semibold text-[#09090B] shadow-[0_0_24px_rgba(252,213,53,0.18)] transition-all duration-200 hover:bg-[#E5BE2B] sm:text-base"
                >
                  <span>{primaryCtaText}</span>
                  <FaArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
              {secondaryCtaText && (
                <Link
                  href={secondaryCtaHref}
                  prefetch={
                    secondaryCtaHref.startsWith("/sign-in") ||
                    secondaryCtaHref.startsWith("/sign-up")
                      ? false
                      : undefined
                  }
                  className="group inline-flex items-center gap-2 rounded-lg border border-[#222226] bg-[#111113] px-6 py-3.5 text-sm font-medium text-[#F4F4F5] transition-colors duration-200 hover:border-[#3F3F46] hover:bg-[#18181B] sm:text-base"
                >
                  <span>{secondaryCtaText}</span>
                  <FaArrowRight className="h-3.5 w-3.5 text-[#A1A1AA] transition-transform duration-200 group-hover:translate-x-1 group-hover:text-white" />
                </Link>
              )}
            </motion.div>
          </div>
        </motion.div>

        {/* Bottom Telemetry & Scroll Anchor */}
        <motion.div
          variants={container}
          initial="hidden"
          animate="visible"
          className="mt-12 border-t border-[#222226] pt-8 sm:mt-16"
        >
          <div className="flex flex-col justify-between gap-8 md:flex-row md:items-center">
            {stats.length > 0 && (
              <div className="flex flex-col divide-y divide-[#222226] md:flex-row md:items-center md:divide-x md:divide-y-0">
                {stats.map((stat) => (
                  <motion.div
                    variants={item}
                    key={stat.label}
                    className="flex flex-col gap-1 py-4 first:pt-0 last:pb-0 md:px-7 md:py-0 md:first:pl-0 md:last:pr-0"
                  >
                    <span className="font-mono text-2xl font-semibold tracking-tight text-white tabular-nums sm:text-3xl">
                      {stat.value}
                    </span>
                    <span className="text-xs text-[#71717A] sm:text-sm">
                      {stat.label}
                    </span>
                  </motion.div>
                ))}
              </div>
            )}

            {scrollText && (
              <motion.a
                variants={item}
                href={scrollHref}
                className="flex items-center gap-2 self-start font-mono text-xs font-medium uppercase tracking-wider text-[#A1A1AA] transition-colors hover:text-[#FCD535] md:self-auto"
              >
                <span>{scrollText}</span>
                <FaArrowDown className="h-3.5 w-3.5" />
              </motion.a>
            )}
          </div>
        </motion.div>
      </div>
    </section>
  );
}

export default LandingHero;
