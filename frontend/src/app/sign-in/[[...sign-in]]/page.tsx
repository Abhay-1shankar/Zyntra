import { Suspense } from "react";
import { AuthPortal } from "@/components/terminal-ui/AuthPortal";

export const dynamic = "force-dynamic";

export default function SignInPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#09090B]" />}>
      <AuthPortal
        mode="sign-in"
        afterSignInUrl="/terminal"
        afterSignUpUrl="/terminal"
      />
    </Suspense>
  );
}
