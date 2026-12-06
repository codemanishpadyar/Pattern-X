import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Show } from "@clerk/react";
import { ArrowRight, Menu, PlayCircle, X, ChevronDown } from "lucide-react";
import { ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, ZAxis, AreaChart, Area, Tooltip } from "recharts";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/common";

const NAV = [["About", "about"], ["Features", "features"], ["How it works", "how"], ["ML", "ml"], ["Benefits", "benefits"], ["Preview", "preview"], ["FAQ", "faq"], ["Contact", "contact"]];

export const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

export function Navbar() {
  const [open, setOpen] = useState(false);
  const go = (id) => { setOpen(false); scrollTo(id); };
  return (
    <header className="sticky top-0 z-50 border-b border-[#16223b] bg-[#050b14]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" data-testid="nav-logo" aria-label="PatternX home"><Logo /></Link>
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {NAV.map(([l, id]) => (
            <button key={id} data-testid={`nav-link-${id}`} onClick={() => go(id)} className="rounded-md px-3 py-2 text-sm text-slate-300 transition-colors hover:text-white">{l}</button>
          ))}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <Show when="signed-out">
            <Link to="/sign-in" data-testid="nav-sign-in" className="px-3 py-2 text-sm text-slate-300 hover:text-white">Sign in</Link>
            <Button asChild data-testid="nav-get-started" className="rounded-full bg-blue-600 hover:bg-blue-700"><Link to="/sign-up">Get started</Link></Button>
          </Show>
          <Show when="signed-in">
            <Button asChild data-testid="nav-dashboard" className="rounded-full bg-blue-600 hover:bg-blue-700"><Link to="/dashboard">Open dashboard</Link></Button>
          </Show>
        </div>
        <button data-testid="nav-mobile-toggle" className="rounded-md p-2 text-slate-200 lg:hidden" aria-label="Toggle menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <div data-testid="nav-mobile-menu" className="border-t border-[#16223b] bg-[#050b14] px-4 pb-4 lg:hidden">
          {NAV.map(([l, id]) => (
            <button key={id} data-testid={`nav-mobile-link-${id}`} onClick={() => go(id)} className="block w-full py-3 text-left text-sm text-slate-200">{l}</button>
          ))}
          <div className="mt-2 flex gap-2">
            <Show when="signed-out">
              <Button asChild variant="outline" className="flex-1 border-[#1e2f52] bg-transparent"><Link to="/sign-in">Sign in</Link></Button>
              <Button asChild className="flex-1 bg-blue-600"><Link to="/sign-up">Get started</Link></Button>
            </Show>
            <Show when="signed-in"><Button asChild className="flex-1 bg-blue-600"><Link to="/dashboard">Open dashboard</Link></Button></Show>
          </div>
        </div>
      )}
    </header>
  );
}

// Illustrative points for the hero artwork only – real analysis lives in the dashboard and demo.
const pts = Array.from({ length: 70 }, (_, i) => {
  const a = (i * 137.5) % 360, r = 8 + ((i * 7) % 18);
  return { x: 50 + r * Math.cos((a * Math.PI) / 180), y: 50 + r * Math.sin((a * Math.PI) / 180) * 0.8, z: 40 };
});
const outliers = [{ x: 12, y: 86, z: 90 }, { x: 91, y: 18, z: 90 }, { x: 88, y: 82, z: 90 }];
const wave = Array.from({ length: 24 }, (_, i) => ({ t: i, v: 40 + Math.round(18 * Math.sin(i / 2.4) + (i === 17 ? 38 : 0)) }));

function HeroPreview() {
  return (
    <div className="relative fade-up" style={{ animationDelay: "0.15s" }} aria-label="Illustration of an analytics dashboard" role="img">
      <div className="absolute -inset-6 rounded-3xl bg-blue-600/10 blur-3xl" />
      <div className="relative rounded-2xl border border-[#1e2f52] bg-[#0a1324]/90 p-5 shadow-2xl backdrop-blur-xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-widest text-slate-500">Isolation Forest</p>
            <p className="font-display text-sm font-semibold text-white">Anomaly map</p>
          </div>
          <span className="flex items-center gap-2 rounded-full border border-rose-500/40 bg-rose-950/60 px-3 py-1 text-xs text-rose-300">
            <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-60" /><span className="relative h-2 w-2 rounded-full bg-rose-400" /></span>
            3 Anomalies Detected
          </span>
        </div>
        <div className="h-52">
          <ResponsiveContainer>
            <ScatterChart margin={{ top: 5, right: 5, bottom: 0, left: -30 }}>
              <XAxis type="number" dataKey="x" domain={[0, 100]} tick={false} axisLine={{ stroke: "#1e2f52" }} />
              <YAxis type="number" dataKey="y" domain={[0, 100]} tick={false} axisLine={{ stroke: "#1e2f52" }} />
              <ZAxis dataKey="z" range={[30, 120]} />
              <Scatter data={pts} fill="#38bdf8" fillOpacity={0.75} />
              <Scatter data={outliers} fill="#f43f5e" />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-3">
          {[["Score", "0.94", "text-rose-300"], ["Clusters", "4", "text-indigo-300"], ["Quality", "97.2", "text-emerald-300"]].map(([l, v, c]) => (
            <div key={l} className="rounded-lg border border-[#16223b] bg-[#050b14]/70 p-3">
              <p className="text-[10px] uppercase tracking-widest text-slate-500">{l}</p>
              <p className={`font-mono text-lg ${c}`}>{v}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 h-16">
          <ResponsiveContainer>
            <AreaChart data={wave} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
              <defs><linearGradient id="hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2563eb" stopOpacity={0.5} /><stop offset="100%" stopColor="#2563eb" stopOpacity={0} /></linearGradient></defs>
              <Tooltip content={() => null} />
              <Area dataKey="v" stroke="#38bdf8" fill="url(#hg)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="absolute -bottom-5 -left-4 hidden rounded-xl border border-[#1e2f52] bg-[#0f1c35] px-4 py-3 shadow-xl sm:block">
        <p className="text-[10px] uppercase tracking-widest text-amber-300">Requires Investigation</p>
        <p className="text-xs text-slate-300">Amount is 9.3× the usual spread</p>
      </div>
    </div>
  );
}

export function Hero() {
  const navigate = useNavigate();
  return (
    <section className="relative overflow-hidden">
      <div className="grid-bg absolute inset-0" />
      <img src="https://images.unsplash.com/photo-1644088379091-d574269d422f?crop=entropy&cs=srgb&fm=jpg&q=70&w=1600" alt="" aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover opacity-[0.12]" />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#050b14]/60 to-[#050b14]" />
      <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 py-20 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:px-8 lg:py-28">
        <div className="fade-up">
          <p className="eyebrow">PatternX · Discover invisible patterns</p>
          <h1 data-testid="hero-heading" className="mt-5 text-4xl font-extrabold leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-6xl">
            Discover the Patterns <span className="text-sky-400">Hidden</span> in Your Data.
          </h1>
          <p data-testid="hero-subtitle" className="mt-6 max-w-xl text-base text-slate-300 sm:text-lg">
            Turn complex datasets into meaningful insights with AI-powered anomaly detection and pattern discovery.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Show when="signed-out">
              <Button data-testid="hero-get-started" size="lg" className="rounded-full bg-blue-600 px-7 hover:bg-blue-700" onClick={() => navigate("/sign-up")}>
                Get Started <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Show>
            <Show when="signed-in">
              <Button data-testid="hero-get-started" size="lg" className="rounded-full bg-blue-600 px-7 hover:bg-blue-700" onClick={() => navigate("/dashboard")}>
                Get Started <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Show>
            <Button data-testid="hero-explore-demo" size="lg" variant="outline" className="rounded-full border-[#2d4474] bg-[#0a1324] px-7 hover:bg-[#162544]" onClick={() => navigate("/demo")}>
              <PlayCircle className="mr-2 h-4 w-4 text-sky-400" /> Explore Demo
            </Button>
            <Button data-testid="hero-learn-more" size="lg" variant="ghost" className="rounded-full px-5 text-slate-300 hover:bg-transparent hover:text-white" onClick={() => scrollTo("features")}>
              Learn More <ChevronDown className="ml-1 h-4 w-4" />
            </Button>
          </div>
          <dl className="mt-12 grid max-w-md grid-cols-3 gap-6 border-t border-[#16223b] pt-6 text-sm">
            {[["CSV & XLSX", "Formats"], ["2 models", "IF + K-Means"], ["PDF · CSV · XLSX", "Reports"]].map(([a, b]) => (
              <div key={b}><dt className="font-mono text-white">{a}</dt><dd className="text-xs text-slate-500">{b}</dd></div>
            ))}
          </dl>
        </div>
        <HeroPreview />
      </div>
    </section>
  );
}
