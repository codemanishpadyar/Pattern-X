import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { AnomalyScanner, HeroBackground } from "./HeroArt";
import { Link, useNavigate } from "react-router-dom";
import { Show } from "@clerk/react";
import { ArrowRight, Menu, PlayCircle, X, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/common";

const NAV = [["About", "about"], ["Features", "features"], ["How it works", "how"], ["ML", "ml"], ["Benefits", "benefits"], ["Preview", "preview"], ["FAQ", "faq"], ["Contact", "contact"]];

export const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

export function Navbar() {
  const [open, setOpen] = useState(false);
  const go = (id) => { setOpen(false); scrollTo(id); };
  return (
    <header className="sticky top-0 z-50 border-b border-[#E1F4EF] bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" data-testid="nav-logo" aria-label="PatternX home"><Logo /></Link>
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {NAV.map(([l, id]) => (
            <button key={id} data-testid={`nav-link-${id}`} onClick={() => go(id)} className="rounded-md px-3 py-2 text-sm text-slate-700 transition-colors hover:text-[#087D8C]">{l}</button>
          ))}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <Show when="signed-out">
            <Link to="/sign-in" data-testid="nav-sign-in" className="px-3 py-2 text-sm text-slate-700 hover:text-[#087D8C]">Sign in</Link>
            <Button asChild data-testid="nav-get-started" className="rounded-full bg-[#087D8C] hover:bg-[#066B78]"><Link to="/sign-up">Get started</Link></Button>
          </Show>
          <Show when="signed-in">
            <Button asChild data-testid="nav-dashboard" className="rounded-full bg-[#087D8C] hover:bg-[#066B78]"><Link to="/dashboard">Open dashboard</Link></Button>
          </Show>
        </div>
        <button data-testid="nav-mobile-toggle" className="rounded-md p-2 text-[#203959] lg:hidden" aria-label="Toggle menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <div data-testid="nav-mobile-menu" className="border-t border-[#E1F4EF] bg-[#F1FCFA] px-4 pb-4 lg:hidden">
          {NAV.map(([l, id]) => (
            <button key={id} data-testid={`nav-mobile-link-${id}`} onClick={() => go(id)} className="block w-full py-3 text-left text-sm text-[#203959]">{l}</button>
          ))}
          <div className="mt-2 flex gap-2">
            <Show when="signed-out">
              <Button asChild variant="outline" className="flex-1 border-[#CDEFE6] bg-transparent"><Link to="/sign-in">Sign in</Link></Button>
              <Button asChild className="flex-1 bg-[#087D8C]"><Link to="/sign-up">Get started</Link></Button>
            </Show>
            <Show when="signed-in"><Button asChild className="flex-1 bg-[#087D8C]"><Link to="/dashboard">Open dashboard</Link></Button></Show>
          </div>
        </div>
      )}
    </header>
  );
}

export function Hero() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const words = "Discover the Patterns Hidden in Your Data.".split(" ");
  const up = (d) => (reduce ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.6, delay: d, ease: [0.22, 1, 0.36, 1] } });
  return (
    <section className="px-gradient-bg relative overflow-hidden" data-testid="hero-section">
      <HeroBackground />
      <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 py-16 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:px-8 lg:py-24">
        <div>
          <motion.p initial={reduce ? false : { opacity: 0, letterSpacing: "0.6em" }} animate={{ opacity: 1, letterSpacing: "0.02em" }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
            className="px-gradient-text mb-5 font-display text-2xl font-extrabold sm:text-3xl" data-testid="hero-brand">PatternX</motion.p>
          <motion.p {...up(0)} className="eyebrow inline-flex items-center gap-2 rounded-full border border-[#AAE7D2] bg-white/80 px-3 py-1.5 backdrop-blur" data-testid="hero-tagline">
            <span className="h-1.5 w-1.5 rounded-full bg-[#43BA98]" />
            {"Discover Invisible Patterns".split(" ").map((w, i) => (
              <motion.span key={w} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 + i * 0.12 }}>{w}</motion.span>
            ))}
          </motion.p>
          <h1 data-testid="hero-heading" className="mt-6 text-4xl font-extrabold leading-[1.06] tracking-tight text-[#203959] sm:text-5xl lg:text-[3.6rem]">
            {words.map((w, i) => (
              <motion.span key={i} className={`mr-[0.25em] inline-block ${w === "Hidden" ? "text-[#087D8C]" : ""}`}
                initial={reduce ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, delay: 0.25 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}>{w}</motion.span>
            ))}
          </h1>
          <motion.p {...up(0.85)} data-testid="hero-subtitle" className="mt-6 max-w-xl text-base leading-relaxed text-slate-700 sm:text-lg">
            Transform complex datasets into meaningful insights. Use intelligent anomaly detection to uncover unusual patterns that traditional analysis might overlook.
          </motion.p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <motion.div {...up(1.0)}>
              <Button data-testid="hero-get-started" size="lg" className="px-glow group rounded-full bg-[#087D8C] px-7 hover:bg-[#066B78]" onClick={() => navigate(isSignedInGuess() ? "/dashboard" : "/sign-up")}>
                Get Started <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Button>
            </motion.div>
            <motion.div {...up(1.15)}>
              <Button data-testid="hero-explore-features" size="lg" variant="outline" className="group rounded-full border-[#AAE7D2] bg-white px-7 text-[#203959] transition-all hover:border-[#43BA98] hover:bg-[#DBFAF6]" onClick={() => scrollTo("features")}>
                Explore Features <ChevronDown className="ml-2 h-4 w-4 text-[#087D8C] transition-transform group-hover:translate-y-0.5" />
              </Button>
            </motion.div>
            <motion.div {...up(1.3)}>
              <Button data-testid="hero-explore-demo" size="lg" variant="ghost" className="rounded-full px-4 text-slate-700 hover:bg-transparent hover:text-[#087D8C]" onClick={() => navigate("/demo")}>
                <PlayCircle className="mr-2 h-4 w-4 text-[#087D8C]" /> Live demo
              </Button>
            </motion.div>
          </div>
          <motion.dl {...up(1.45)} className="mt-12 grid max-w-md grid-cols-3 gap-6 border-t border-[#CDEFE6] pt-6 text-sm">
            {[["CSV & XLSX", "Formats"], ["4 models", "Anomaly detection"], ["PDF · CSV", "Reports"]].map(([a, b]) => (
              <div key={b}><dt className="font-mono text-[#203959]">{a}</dt><dd className="text-xs text-slate-500">{b}</dd></div>
            ))}
          </motion.dl>
        </div>
        <motion.div initial={reduce ? false : { opacity: 0, y: 30, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.8, delay: 0.4, ease: [0.22, 1, 0.36, 1] }}>
          <div className={reduce ? "" : "px-float"}><AnomalyScanner /></div>
        </motion.div>
      </div>
    </section>
  );
}

// Clerk exposes the session on window.Clerk once loaded; the dashboard route itself is still protected.
const isSignedInGuess = () => !!window.Clerk?.user;
