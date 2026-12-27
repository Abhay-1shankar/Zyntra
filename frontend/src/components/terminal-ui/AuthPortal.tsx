"use client";

import { useEffect, useRef, useState, type FormEvent, type SVGProps } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  HandleSSOCallback,
  useAuth,
  useSignIn,
  useSignUp,
} from "@clerk/nextjs";
import { motion, type Variants } from "motion/react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  UserCircleIcon,
  Mail01Icon,
  LockPasswordIcon,
  ViewIcon,
  ViewOffIcon,
  ArrowLeft01Icon,
} from "@hugeicons/core-free-icons";

type OAuthProviderStrategy = "oauth_google" | "oauth_github" | "oauth_gitlab";

type AuthStep =
  | "credentials"
  | "verify-email-code"
  | "verify-mfa-email"
  | "verify-mfa-totp"
  | "verify-mfa-phone";

export interface AuthPortalProps {
  mode: "sign-in" | "sign-up";
  afterSignInUrl?: string;
  afterSignUpUrl?: string;
}

const GoogleIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" {...props}>
    <path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      fill="currentColor"
    />
    <path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.16v2.84C3.99 20.53 7.7 23 12 23z"
      fill="currentColor"
    />
    <path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.16C1.43 8.55 1 10.22 1 12s.43 3.45 1.16 4.93l3.68-2.84z"
      fill="currentColor"
    />
    <path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.16 7.07l3.68 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="currentColor"
    />
  </svg>
);

const GithubIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" {...props}>
    <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
  </svg>
);

const GitlabIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" {...props}>
    <path d="M23.955 13.587l-1.342-4.135-2.664-8.189c-.135-.423-.73-.423-.867 0L16.418 9.45H7.582L4.918 1.263c-.137-.423-.73-.423-.866 0L1.388 9.452.045 13.587c-.12.37.014.787.318 1.005l11.637 8.448 11.637-8.448c.304-.218.438-.635.318-1.005z" />
  </svg>
);

const containerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.07,
      delayChildren: 0.08,
    },
  },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      type: "spring",
      stiffness: 320,
      damping: 26,
    },
  },
};

export function AuthPortal({
  mode,
  afterSignInUrl = "/terminal",
  afterSignUpUrl = "/terminal",
}: AuthPortalProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { isLoaded: isAuthLoaded, isSignedIn } = useAuth();
  const { signIn, errors: signInErrors, fetchStatus: signInFetchStatus } = useSignIn();
  const { signUp, errors: signUpErrors, fetchStatus: signUpFetchStatus } = useSignUp();

  const isSignUp = mode === "sign-up";
  const targetRedirectUrl = isSignUp ? afterSignUpUrl : afterSignInUrl;
  const isSsoCallback = pathname?.endsWith("/sso-callback") ?? false;

  const [step, setStep] = useState<AuthStep>("credentials");
  const [showPassword, setShowPassword] = useState(false);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const isSubmitting = isSignUp
    ? signUpFetchStatus === "fetching"
    : signInFetchStatus === "fetching";

  const hasRedirectedRef = useRef(false);

  // Redirect authenticated sessions directly into the terminal via full navigation
  // so Clerk session cookies are sent cleanly without hanging on RSC soft-navigation fetches.
  useEffect(() => {
    if (!isSsoCallback && isAuthLoaded && isSignedIn && !hasRedirectedRef.current) {
      hasRedirectedRef.current = true;
      window.location.replace("/terminal");
    }
  }, [isAuthLoaded, isSignedIn, isSsoCallback]);

  const navigateWithDecorate = (decorateUrl: (url: string) => string) => {
    const destination = decorateUrl(targetRedirectUrl);
    if (destination.startsWith("http")) {
      window.location.href = destination;
    } else {
      router.push(destination);
    }
  };

  if (isSsoCallback) {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center gap-4 bg-[#09090B] px-6 font-sans text-[#F4F4F5]">
        <div className="flex items-center gap-2.5">
          <span className="h-2.5 w-2.5 bg-[#FCD535]" />
          <span className="font-mono text-xs uppercase tracking-[0.2em] text-[#A1A1AA]">
            Completing SSO Handshake...
          </span>
        </div>
        <HandleSSOCallback
          navigateToApp={({ decorateUrl }) => navigateWithDecorate(decorateUrl)}
          navigateToSignIn={() => router.replace("/sign-in")}
          navigateToSignUp={() => router.replace("/sign-up")}
        />
      </div>
    );
  }

  if (isAuthLoaded && isSignedIn) {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center gap-3 bg-[#09090B] px-6 font-sans text-[#F4F4F5]">
        <div className="flex items-center gap-2.5">
          <span className="h-2.5 w-2.5 bg-[#FCD535] animate-pulse" />
          <span className="font-mono text-xs uppercase tracking-[0.2em] text-[#A1A1AA]">
            Redirecting to Terminal...
          </span>
        </div>
      </div>
    );
  }

  const handleOAuth = async (strategy: OAuthProviderStrategy) => {
    setLocalError(null);
    const callbackUrl = isSignUp
      ? "/sign-up/sso-callback"
      : "/sign-in/sso-callback";

    if (isSignUp) {
      const { error } = await signUp.sso({
        strategy,
        redirectUrl: afterSignUpUrl,
        redirectCallbackUrl: callbackUrl,
      });
      if (error) {
        setLocalError(error.longMessage || error.message);
      }
    } else {
      const { error } = await signIn.sso({
        strategy,
        redirectUrl: afterSignInUrl,
        redirectCallbackUrl: callbackUrl,
      });
      if (error) {
        setLocalError(error.longMessage || error.message);
      }
    }
  };

  const handleCredentialsSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLocalError(null);

    if (!email.trim() || !password) {
      setLocalError("Please enter both your email address and password.");
      return;
    }

    if (isSignUp) {
      const { error } = await signUp.password({
        emailAddress: email.trim(),
        password,
        ...(username.trim() ? { username: username.trim() } : {}),
      });

      if (error) {
        setLocalError(error.longMessage || error.message);
        return;
      }

      if (signUp.status === "complete") {
        const { error: finalizeError } = await signUp.finalize({
          navigate: ({ decorateUrl }) => navigateWithDecorate(decorateUrl),
        });
        if (finalizeError) {
          setLocalError(finalizeError.longMessage || finalizeError.message);
        }
        return;
      }

      if (signUp.status === "missing_requirements") {
        if (signUp.unverifiedFields.includes("email_address")) {
          const { error: sendError } = await signUp.verifications.sendEmailCode();
          if (sendError) {
            setLocalError(sendError.longMessage || sendError.message);
            return;
          }
          setStep("verify-email-code");
          return;
        }

        if (signUp.missingFields.length > 0) {
          setLocalError(
            `Additional required fields: ${signUp.missingFields.join(", ")}`
          );
          return;
        }
      }

      setLocalError("Unable to complete registration. Please verify your inputs.");
      return;
    }

    // Sign-in password flow
    const { error } = await signIn.password({
      identifier: email.trim(),
      password,
    });

    if (error) {
      setLocalError(error.longMessage || error.message);
      return;
    }

    if (signIn.status === "complete") {
      const { error: finalizeError } = await signIn.finalize({
        navigate: ({ decorateUrl }) => navigateWithDecorate(decorateUrl),
      });
      if (finalizeError) {
        setLocalError(finalizeError.longMessage || finalizeError.message);
      }
      return;
    }

    if (
      signIn.status === "needs_second_factor" ||
      signIn.status === "needs_client_trust"
    ) {
      const supportsEmailCode = signIn.supportedSecondFactors.some(
        (factor) => factor.strategy === "email_code"
      );
      const supportsTotp = signIn.supportedSecondFactors.some(
        (factor) => factor.strategy === "totp"
      );
      const supportsPhoneCode = signIn.supportedSecondFactors.some(
        (factor) => factor.strategy === "phone_code"
      );

      if (supportsEmailCode) {
        const { error: sendError } = await signIn.mfa.sendEmailCode();
        if (sendError) {
          setLocalError(sendError.longMessage || sendError.message);
          return;
        }
        setStep("verify-mfa-email");
        return;
      }

      if (supportsTotp) {
        setStep("verify-mfa-totp");
        return;
      }

      if (supportsPhoneCode) {
        const { error: sendError } = await signIn.mfa.sendPhoneCode();
        if (sendError) {
          setLocalError(sendError.longMessage || sendError.message);
          return;
        }
        setStep("verify-mfa-phone");
        return;
      }
    }

    setLocalError(`Sign-in requires additional step: ${signIn.status}`);
  };

  const handleVerificationSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLocalError(null);

    const code = verificationCode.trim();
    if (!code) {
      setLocalError("Enter the verification code to continue.");
      return;
    }

    if (step === "verify-email-code") {
      const { error } = await signUp.verifications.verifyEmailCode({ code });
      if (error) {
        setLocalError(error.longMessage || error.message);
        return;
      }
      if (signUp.status === "complete") {
        const { error: finalizeError } = await signUp.finalize({
          navigate: ({ decorateUrl }) => navigateWithDecorate(decorateUrl),
        });
        if (finalizeError) {
          setLocalError(finalizeError.longMessage || finalizeError.message);
        }
      } else {
        setLocalError(`Verification incomplete (status: ${signUp.status}).`);
      }
      return;
    }

    const mfaResult =
      step === "verify-mfa-email"
        ? await signIn.mfa.verifyEmailCode({ code })
        : step === "verify-mfa-totp"
        ? await signIn.mfa.verifyTOTP({ code })
        : await signIn.mfa.verifyPhoneCode({ code });

    if (mfaResult.error) {
      setLocalError(mfaResult.error.longMessage || mfaResult.error.message);
      return;
    }

    if (signIn.status === "complete") {
      const { error: finalizeError } = await signIn.finalize({
        navigate: ({ decorateUrl }) => navigateWithDecorate(decorateUrl),
      });
      if (finalizeError) {
        setLocalError(finalizeError.longMessage || finalizeError.message);
      }
    }
  };

  const hookErrorMessage = isSignUp
    ? signUpErrors.global?.[0]?.longMessage ||
      signUpErrors.global?.[0]?.message ||
      signUpErrors.fields.emailAddress?.message ||
      signUpErrors.fields.password?.message ||
      signUpErrors.fields.username?.message ||
      signUpErrors.fields.code?.message ||
      null
    : signInErrors.global?.[0]?.longMessage ||
      signInErrors.global?.[0]?.message ||
      signInErrors.fields.identifier?.message ||
      signInErrors.fields.password?.message ||
      signInErrors.fields.code?.message ||
      null;

  const displayError = localError || hookErrorMessage;

  return (
    <div className="flex min-h-screen w-full flex-col lg:flex-row bg-[#09090B] font-sans text-[#F4F4F5] antialiased selection:bg-[#FCD535]/25 selection:text-white">
      {/* Left Institutional Panel */}
      <div className="relative flex w-full flex-col justify-between overflow-hidden border-b border-[#222226] bg-[#111113] min-h-[34vh] lg:min-h-screen lg:w-1/2 lg:border-b-0 lg:border-r">
        {/* Precision Institutional Grid & Radial Glow */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(252,213,53,0.12),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(14,203,129,0.08),transparent_55%)]" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:36px_36px]" />

        {/* Top Header */}
        <div className="relative z-10 flex items-center justify-between p-8 sm:p-10">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="h-3 w-3 bg-[#FCD535]" />
            <span className="font-sans text-lg font-bold tracking-tight text-white">
              ZYNTRA
            </span>
            <span className="border border-[#222226] bg-[#09090B] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-[#A1A1AA]">
              TERMINAL
            </span>
          </Link>

          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-medium text-[#A1A1AA] transition-colors hover:text-white"
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" />
            Back
          </Link>
        </div>

        {/* Bottom Content */}
        <div className="relative z-10 p-8 pb-12 sm:p-10 lg:pb-16">
          <div className="mb-5 inline-flex items-center gap-2 border border-[#222226] bg-[#09090B]/90 px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-[#0ECB81]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#0ECB81]" />
            L2 WebSocket Gateway Active
          </div>
          <h1 className="mb-4 text-3xl font-semibold leading-[1.12] tracking-tight text-white sm:text-5xl">
            Institutional execution.
            <br />
            Zero capital risk.
          </h1>
          <p className="max-w-lg text-sm leading-relaxed text-[#A1A1AA] sm:text-base">
            Access live Crypto, Forex, Gold, and S&amp;P 500 simulated markets with
            atomic margin checks, real-time unrealized PnL, and persistent ledger settlement.
          </p>

          <div className="mt-8 grid max-w-md grid-cols-3 gap-4 border-t border-[#222226] pt-6 font-mono">
            <div>
              <p className="text-base font-semibold text-white tabular-nums">$10K</p>
              <p className="text-[11px] text-[#71717A]">Demo Balance</p>
            </div>
            <div>
              <p className="text-base font-semibold text-[#FCD535] tabular-nums">500x</p>
              <p className="text-[11px] text-[#71717A]">Max Leverage</p>
            </div>
            <div>
              <p className="text-base font-semibold text-[#0ECB81] tabular-nums">&lt;12ms</p>
              <p className="text-[11px] text-[#71717A]">Tick Stream</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="flex w-full flex-col items-center justify-center bg-[#09090B] p-6 sm:p-12 lg:w-1/2">
        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate="visible"
          className="w-full max-w-md"
        >
          <motion.div variants={itemVariants} className="mb-7">
            <p className="font-mono text-[11px] uppercase tracking-widest text-[#FCD535]">
              {isSignUp ? "New Desk Account" : "Authenticated Session"}
            </p>
            <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-white">
              {step !== "credentials"
                ? "Verify your session"
                : isSignUp
                ? "Create your Zyntra account"
                : "Sign in to Zyntra Terminal"}
            </h2>
          </motion.div>

          {displayError && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              role="alert"
              className="mb-6 rounded-lg border border-[#F6465D]/40 bg-[#F6465D]/10 px-4 py-3 font-mono text-xs text-[#F6465D]"
            >
              {displayError}
            </motion.div>
          )}

          {step !== "credentials" ? (
            <form onSubmit={handleVerificationSubmit} className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="verification-code"
                  className="text-sm font-medium text-[#E4E4E7]"
                >
                  {step === "verify-mfa-totp"
                    ? "Authenticator 6-digit code"
                    : "Email verification code"}
                </label>
                <input
                  id="verification-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value)}
                  placeholder="000000"
                  className="w-full rounded-lg border border-[#222226] bg-[#111113] px-4 py-3.5 font-mono text-sm tracking-[0.25em] text-white placeholder:text-[#52525B] focus:border-[#FCD535] focus:outline-none"
                />
                <p className="text-xs text-[#71717A]">
                  {step === "verify-mfa-totp"
                    ? "Enter the 6-digit code from your authenticator app."
                    : `We sent a one-time code to ${email}.`}
                </p>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full rounded-lg bg-[#FCD535] py-3.5 text-sm font-semibold text-[#09090B] transition-all hover:bg-[#E5BE2B] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? "Verifying..." : "Verify & Enter Terminal"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setStep("credentials");
                  setVerificationCode("");
                  setLocalError(null);
                }}
                className="text-center font-mono text-xs text-[#A1A1AA] transition-colors hover:text-white"
              >
                Back to credentials
              </button>
            </form>
          ) : (
            <>
              {/* Social Auth */}
              <motion.div variants={itemVariants} className="mb-7">
                <p className="mb-3.5 text-center text-xs font-medium uppercase tracking-wider text-[#A1A1AA] font-mono">
                  {isSignUp ? "Register with" : "Continue with"}
                </p>
                <div className="grid grid-cols-3 gap-3">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleOAuth("oauth_google")}
                    className="flex items-center justify-center gap-2 rounded-lg border border-[#222226] bg-[#111113] py-3 text-sm font-medium text-white transition-colors hover:border-[#3F3F46] hover:bg-[#18181B] focus:outline-none focus:ring-2 focus:ring-[#FCD535]/40 disabled:opacity-60"
                  >
                    <GoogleIcon className="size-4" />
                    Google
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleOAuth("oauth_github")}
                    className="flex items-center justify-center gap-2 rounded-lg border border-[#222226] bg-[#111113] py-3 text-sm font-medium text-white transition-colors hover:border-[#3F3F46] hover:bg-[#18181B] focus:outline-none focus:ring-2 focus:ring-[#FCD535]/40 disabled:opacity-60"
                  >
                    <GithubIcon className="size-4" />
                    GitHub
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleOAuth("oauth_gitlab")}
                    className="flex items-center justify-center gap-2 rounded-lg border border-[#222226] bg-[#111113] py-3 text-sm font-medium text-white transition-colors hover:border-[#3F3F46] hover:bg-[#18181B] focus:outline-none focus:ring-2 focus:ring-[#FCD535]/40 disabled:opacity-60"
                  >
                    <GitlabIcon className="size-4" />
                    GitLab
                  </button>
                </div>
              </motion.div>

              {/* Divider */}
              <motion.div
                variants={itemVariants}
                className="relative mb-7 flex items-center"
              >
                <div className="grow border-t border-[#222226]" />
                <span className="px-4 font-mono text-xs uppercase text-[#71717A]">
                  Or
                </span>
                <div className="grow border-t border-[#222226]" />
              </motion.div>

              {/* Credentials Form */}
              <form
                onSubmit={handleCredentialsSubmit}
                className="flex flex-col gap-4"
              >
                {isSignUp && (
                  <motion.div
                    variants={itemVariants}
                    className="flex flex-col gap-2"
                  >
                    <label
                      htmlFor="username"
                      className="text-sm font-medium text-[#E4E4E7]"
                    >
                      Trader Handle
                    </label>
                    <div className="relative">
                      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-[#71717A]">
                        <HugeiconsIcon icon={UserCircleIcon} className="size-5" />
                      </div>
                      <input
                        id="username"
                        type="text"
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="desk_trader"
                        className="w-full rounded-lg border border-[#222226] bg-[#111113] py-3.5 pl-11 pr-4 font-mono text-sm text-white placeholder:text-[#52525B] focus:border-[#FCD535] focus:bg-[#161619] focus:outline-none"
                      />
                    </div>
                  </motion.div>
                )}

                <motion.div
                  variants={itemVariants}
                  className="flex flex-col gap-2"
                >
                  <label
                    htmlFor="email"
                    className="text-sm font-medium text-[#E4E4E7]"
                  >
                    Email
                  </label>
                  <div className="relative">
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-[#71717A]">
                      <HugeiconsIcon icon={Mail01Icon} className="size-5" />
                    </div>
                    <input
                      id="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="trader@zyntra.io"
                      className="w-full rounded-lg border border-[#222226] bg-[#111113] py-3.5 pl-11 pr-4 font-mono text-sm text-white placeholder:text-[#52525B] focus:border-[#FCD535] focus:bg-[#161619] focus:outline-none"
                    />
                  </div>
                </motion.div>

                <motion.div
                  variants={itemVariants}
                  className="flex flex-col gap-2"
                >
                  <label
                    htmlFor="password"
                    className="text-sm font-medium text-[#E4E4E7]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-[#71717A]">
                      <HugeiconsIcon
                        icon={LockPasswordIcon}
                        className="size-5"
                      />
                    </div>
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={isSignUp ? "new-password" : "current-password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full rounded-lg border border-[#222226] bg-[#111113] py-3.5 pl-11 pr-11 font-mono text-sm text-white placeholder:text-[#52525B] focus:border-[#FCD535] focus:bg-[#161619] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 flex items-center pr-4 text-[#71717A] transition-colors hover:text-[#E4E4E7]"
                      aria-label="Toggle password visibility"
                    >
                      <HugeiconsIcon
                        icon={showPassword ? ViewIcon : ViewOffIcon}
                        className="size-5"
                      />
                    </button>
                  </div>
                  {isSignUp && (
                    <p className="mt-0.5 font-mono text-[11px] text-[#71717A]">
                      Minimum length is 8 characters.
                    </p>
                  )}
                </motion.div>

                {/* Clerk Smart CAPTCHA mount point for custom sign-up flows */}
                {isSignUp && <div id="clerk-captcha" className="mt-1" />}

                <motion.div variants={itemVariants} className="mt-2">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full rounded-lg bg-[#FCD535] py-3.5 text-sm font-semibold text-[#09090B] transition-all hover:bg-[#E5BE2B] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSubmitting
                      ? isSignUp
                        ? "Provisioning Account..."
                        : "Authenticating..."
                      : isSignUp
                      ? "Create Desk Account"
                      : "Enter Terminal"}
                  </button>
                </motion.div>
              </form>

              <motion.div
                variants={itemVariants}
                className="mt-5 text-xs leading-relaxed text-[#71717A]"
              >
                By continuing, you acknowledge Zyntra operates simulated paper
                liquidity under{" "}
                <Link href="/#features" className="underline hover:text-white">
                  Platform Terms
                </Link>
                .
              </motion.div>

              <motion.div
                variants={itemVariants}
                className="mt-8 text-center text-sm text-[#A1A1AA]"
              >
                {isSignUp ? (
                  <>
                    Already have a desk account?{" "}
                    <Link
                      href="/sign-in"
                      prefetch={false}
                      className="font-semibold text-[#FCD535] hover:underline"
                    >
                      Sign In
                    </Link>
                  </>
                ) : (
                  <>
                    New to Zyntra?{" "}
                    <Link
                      href="/sign-up"
                      prefetch={false}
                      className="font-semibold text-[#FCD535] hover:underline"
                    >
                      Create Account
                    </Link>
                  </>
                )}
              </motion.div>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}

export default AuthPortal;
