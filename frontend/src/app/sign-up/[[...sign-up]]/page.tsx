import { Suspense } from "react";
import { AuthPortal } from "@/components/terminal-ui/AuthPortal";

export const dynamic = "force-dynamic";

export default function SignUpPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#09090B]" />}>
      <AuthPortal
        mode="sign-up"
        afterSignInUrl="/terminal"
        afterSignUpUrl="/terminal"
      />
    </Suspense>
  );
}
