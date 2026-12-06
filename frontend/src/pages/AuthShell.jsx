import { useEffect, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { Show, useAuth, useClerk } from "@clerk/react";
import { ShieldCheck, ScanSearch, Network, Lock, MailCheck, KeyRound } from "lucide-react";
import { Logo } from "@/components/common";
import { Checkbox } from "@/components/ui/checkbox";
import { AnomalyScanner } from "@/components/landing/HeroArt";

/* "Remember me": when unticked, the session ends once the browser is closed.
   Clerk keeps its secure, httpOnly-backed session; we sign out on the next browser start if the
   user chose not to be remembered (a browser-session cookie is cleared when the browser closes). */
const REMEMBER_KEY = "px_remember";
const ALIVE_KEY = "px_session_alive";
// A cookie without an expiry is a browser-session cookie: shared by all tabs, cleared when the browser closes.
const alive = {
  get: () => document.cookie.split("; ").some((c) => c === `${ALIVE_KEY}=1`),
  set: () => { document.cookie = `${ALIVE_KEY}=1; path=/; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`; },
};

export function RememberGuard() {
  const { isLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();
  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) return;
    if (localStorage.getItem(REMEMBER_KEY) === "0" && !alive.get()) {
      signOut({ redirectUrl: "/sign-in" });
      return;
    }
    alive.set();
  }, [isLoaded, isSignedIn, signOut]);
  return null;
}

function RememberMe() {
  const [checked, setChecked] = useState(() => localStorage.getItem(REMEMBER_KEY) !== "0");
  const change = (v) => {
    setChecked(!!v);
    localStorage.setItem(REMEMBER_KEY, v ? "1" : "0");
    alive.set(); // the current browser session is allowed
  };
  return (
    <label className="flex w-full max-w-[400px] cursor-pointer items-center gap-2.5 rounded-xl border border-[#CDEFE6] bg-white/80 px-4 py-3 text-sm text-[#203959]" data-testid="remember-me">
      <Checkbox checked={checked} onCheckedChange={change} data-testid="remember-me-checkbox" aria-label="Remember me on this device" />
      <span>Remember me on this device<span className="block text-[11px] text-slate-500">Untick on shared computers – you'll be signed out when the browser closes.</span></span>
    </label>
  );
}

const COPY = {
  in: { title: "Welcome back.", text: "Sign in to continue discovering the patterns hidden in your data." },
  up: { title: "Start finding what the averages hide.", text: "Create your free PatternX workspace – upload a dataset and train your first anomaly model in minutes." },
};

export default function AuthShell({ children }) {
  const { pathname } = useLocation();
  const reduce = useReducedMotion();
  const mode = pathname.startsWith("/sign-up") ? "up" : "in";
  // Signing in/up from this browser session is always allowed by the "remember me" guard.
  useEffect(() => { alive.set(); }, []);
  const c = COPY[mode];
  return (
    <>
      {/* Already signed in? Go straight to the dashboard. */}
      <Show when="signed-in"><Navigate to="/dashboard" replace /></Show>
      <div className="grid min-h-screen bg-[#F1FCFA] lg:grid-cols-[1.05fr_1fr]">
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#203959] p-12 text-white lg:flex">
          <div className="px-aurora pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-[#087D8C]/50 blur-3xl" />
          <div className="px-aurora pointer-events-none absolute -bottom-32 right-0 h-96 w-96 rounded-full bg-[#43BA98]/25 blur-3xl" style={{ animationDelay: "-7s" }} />
          <Link to="/" data-testid="auth-home-link" className="relative w-fit rounded-xl bg-white/95 px-3 py-2"><Logo /></Link>
          <div className="relative grid gap-10 xl:grid-cols-[1fr_340px] xl:items-center">
            <motion.div initial={reduce ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
              <h2 className="text-3xl font-bold leading-tight text-white xl:text-4xl">{c.title}</h2>
              <p className="mt-4 max-w-md text-[#DBFAF6]/90">{c.text}</p>
              <ul className="mt-8 space-y-4 text-sm text-[#DBFAF6]">
                {[[ScanSearch, "Four unsupervised anomaly-detection models"], [Network, "Pattern discovery with clear explanations"], [ShieldCheck, "Your data is private to your account"]].map(([I, t], i) => (
                  <motion.li key={t} className="flex gap-3" initial={reduce ? false : { opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.1 }}>
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10"><I className="h-4 w-4 text-[#43BA98]" /></span>{t}
                  </motion.li>
                ))}
              </ul>
            </motion.div>
            <div className="hidden scale-90 xl:block"><AnomalyScanner /></div>
          </div>
          <div className="relative flex flex-wrap gap-4 text-xs text-[#AAE7D2]">
            <span className="flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" />Passwords hashed &amp; never stored by PatternX</span>
            <span className="flex items-center gap-1.5"><MailCheck className="h-3.5 w-3.5" />Email verification</span>
            <span className="flex items-center gap-1.5"><KeyRound className="h-3.5 w-3.5" />Forgot-password reset</span>
          </div>
        </aside>
        <main className="relative flex flex-col items-center justify-center gap-5 px-4 py-10">
          <div className="grid-bg pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)]" />
          <Link to="/" className="relative lg:hidden" data-testid="auth-home-link-mobile"><Logo /></Link>
          <motion.div className="relative" initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>{children}</motion.div>
          {mode === "in" && <div className="relative w-full max-w-[400px]"><RememberMe /></div>}
        </main>
      </div>
    </>
  );
}
