"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Sun, Moon } from "lucide-react";

const emptySubscribe = () => () => {};

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  if (!mounted) {
    return (
      <div className="w-7 h-7 rounded-sm bg-[#1C1C1F] border border-[#222226] animate-pulse" />
    );
  }

  const isDark = theme === "dark";

  return (
    <button
      id="theme-toggle-btn"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label="Toggle visual theme"
      className="flex items-center justify-center w-7 h-7 rounded-sm bg-[#1C1C1F] hover:bg-[#28282D] text-[#71717A] hover:text-[#F4F4F5] border border-[#222226] transition-colors cursor-pointer"
    >
      {isDark ? (
        <Sun className="w-3.5 h-3.5 text-[#F4F4F5]" />
      ) : (
        <Moon className="w-3.5 h-3.5 text-[#A1A1AA]" />
      )}
    </button>
  );
}
