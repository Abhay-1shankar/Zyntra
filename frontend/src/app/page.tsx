import Link from "next/link";
import { LandingHero } from "@/components/terminal-ui/LandingHero";
import { FeatureBento } from "@/components/terminal-ui/FeatureBento";

export default function HomePage() {
  return (
    <main className="flex min-h-screen w-full flex-col bg-[#09090B] text-[#F4F4F5] font-sans antialiased">
      <LandingHero />
      <FeatureBento />

      <footer className="border-t border-[#222226] bg-[#09090B] px-6 py-8 sm:px-10 md:px-16 lg:px-20">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 bg-[#FCD535]" />
            <span className="font-sans text-sm font-bold tracking-tight text-white">
              ZYNTRA
            </span>
            <span className="font-mono text-[11px] text-[#71717A]">
              MULTI-ASSET PAPER TRADING ENGINE
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-6 font-mono text-xs text-[#A1A1AA]">
            <Link href="/terminal" className="transition-colors hover:text-white">
              Terminal
            </Link>
            <Link href="/portfolio" className="transition-colors hover:text-white">
              Portfolio
            </Link>
            <Link href="/sign-in" prefetch={false} className="transition-colors hover:text-white">
              Sign in
            </Link>
            <Link href="/sign-up" prefetch={false} className="transition-colors hover:text-[#FCD535]">
              Create Account
            </Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
