import { SignUp } from "@clerk/nextjs";
import { Suspense } from "react";
import Link from "next/link";

export default function SignUpPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 bg-[#0B0B0C] text-[#F4F4F5] px-4 select-none font-sans">
      {/* Brand Header */}
      <Link href="/" className="flex items-center gap-2 mb-2 group">
        <div className="w-3 h-3 bg-[#FCD535] rounded-none shrink-0" />
        <span className="font-serif font-bold text-2xl tracking-tight text-[#FFFFFF]">ZYNTRA</span>
        <span className="text-[10px] uppercase font-mono font-bold tracking-widest px-2 py-0.5 rounded-none bg-[#1C1C1F] text-[#71717A] border border-[#222226]">
          TERMINAL
        </span>
      </Link>

      <Suspense fallback={null}>
        <SignUp
          fallbackRedirectUrl="/terminal"
          appearance={{
            variables: {
              colorPrimary: "#FCD535",
              colorBackground: "#121214",
              borderRadius: "0px",
            },
            elements: {
              rootBox: "w-full max-w-md",
              card: "bg-[#121214] border border-[#222226] rounded-none shadow-2xl p-8",
              headerTitle: "text-[#FFFFFF] font-serif font-bold text-xl tracking-tight",
              headerSubtitle: "text-[#71717A] text-xs font-sans",
              socialButtonsBlockButton:
                "border border-[#222226] bg-[#1C1C1F] hover:bg-[#28282D] text-[#F4F4F5] rounded-none transition-colors py-2.5 text-xs font-sans",
              dividerLine: "bg-[#222226]",
              dividerText: "text-[#71717A] text-xs font-mono",
              formFieldLabel: "text-[#71717A] text-xs font-sans font-medium",
              formFieldInput:
                "bg-[#0B0B0C] border border-[#222226] text-[#F4F4F5] rounded-none focus:border-[#FCD535] transition-colors text-xs font-mono py-2 px-3",
              formButtonPrimary:
                "bg-[#FCD535] hover:bg-[#E5C12E] text-black font-bold rounded-none transition-colors py-2.5 tracking-wider text-xs uppercase font-sans",
              footerAction: "text-[#71717A] text-xs font-sans",
              footerActionLink: "text-[#FCD535] hover:underline font-medium",
              identityPreviewText: "text-[#F4F4F5] font-mono",
              identityPreviewEditButton: "text-[#FCD535]",
            },
          }}
        />
      </Suspense>
    </div>
  );
}
