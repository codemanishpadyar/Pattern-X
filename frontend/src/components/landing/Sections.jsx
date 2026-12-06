import { motion, useReducedMotion } from "framer-motion";
import { ScanSearch, Network, ShieldCheck, Wand2, BarChart3, FileDown, Upload, BrainCircuit, Lightbulb, Clock, Eye, Lock, Check, Bot, Table2, CreditCard, Server, Thermometer, GraduationCap, ShoppingCart, FlaskConical } from "lucide-react";
import { ALGO_INFO } from "@/components/algorithms";

export function Reveal({ children, delay = 0, className = "", as = "div" }) {
  const reduce = useReducedMotion();
  const M = motion[as];
  if (reduce) return <M className={className}>{children}</M>;
  return (
    <M className={className} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}>{children}</M>
  );
}

const Section = ({ id, eyebrow, title, text, children, className = "" }) => (
  <section id={id} className={`scroll-mt-20 py-20 sm:py-24 ${className}`}>
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <Reveal>
        <p className="eyebrow">{eyebrow}</p>
        <h2 className="mt-3 max-w-3xl text-2xl font-bold tracking-tight text-[#203959] sm:text-3xl lg:text-4xl">{title}</h2>
        {text && <p className="mt-4 max-w-2xl text-base text-slate-600 md:text-lg">{text}</p>}
      </Reveal>
      <div className="mt-12">{children}</div>
    </div>
  </section>
);
export { Section };

export function About() {
  return (
    <Section id="about" eyebrow="About PatternX" title="Your data already knows what's unusual. PatternX makes it visible.">
      <div className="grid items-center gap-10 lg:grid-cols-2">
        <Reveal className="space-y-5 text-slate-700">
          <p>PatternX is an analytics workspace for students, analysts, researchers and beginners. Upload a spreadsheet and it profiles data quality, trains unsupervised machine-learning models, isolates records that behave differently from the rest, and groups similar records into understandable segments.</p>
          <p>Every flagged record comes with a plain-language explanation built from its actual values. PatternX never labels anything as wrongdoing – it highlights <span className="font-medium text-[#087D8C]">unusual observations</span> that <span className="font-medium text-[#087D8C]">require further investigation</span> by a person.</p>
          <ul className="grid gap-3 pt-2 sm:grid-cols-2">
            {["Private per-user workspaces", "Explanations you can defend", "No code or setup required", "Built-in AI assistant"].map((t) => (
              <li key={t} className="flex items-center gap-2 text-sm"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#AAE7D2]/60"><Check className="h-3 w-3 text-[#23876B]" /></span>{t}</li>
            ))}
          </ul>
        </Reveal>
        <Reveal delay={0.1} className="overflow-hidden rounded-2xl border border-[#CDEFE6] shadow-lg shadow-[#203959]/5">
          <img src="https://images.pexels.com/photos/5466247/pexels-photo-5466247.jpeg?auto=compress&cs=tinysrgb&w=940" alt="Analyst presenting data findings to a team" className="h-80 w-full object-cover" loading="lazy" />
        </Reveal>
      </div>
    </Section>
  );
}

const FEATURES = [
  [ScanSearch, "Anomaly detection", "Isolation Forest, LOF, One-Class SVM and DBSCAN score every record and flag the most unusual ones.", "lg:col-span-2"],
  [Wand2, "Guided preprocessing", "Handle missing values, encode categories and scale numbers – preview first, original always kept.", ""],
  [ShieldCheck, "Data quality checks", "Missing values, duplicates, types, empty and constant columns – summarised on upload.", ""],
  [BarChart3, "Interactive visualizations", "Bar, pie, scatter, histogram and correlation heatmap charts from your real results.", ""],
  [Network, "Pattern discovery", "K-Means, DBSCAN and Gaussian Mixture group similar records into described clusters.", ""],
  [FileDown, "Reports & history", "PDF, Excel and CSV reports, analysis history and side-by-side comparisons.", ""],
  [Bot, "PatternX Assistant", "A context-aware AI helper that explains each page, algorithm and result in simple English.", ""],
];

export function Features() {
  return (
    <Section id="features" eyebrow="Key features" title="Everything you need to go from raw file to explained findings." className="bg-white/60">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map(([Icon, t, d, span], i) => (
          <Reveal key={t} delay={(i % 4) * 0.07} className={span}>
            <div data-testid={`feature-card-${i}`} className="px-card px-lift group relative h-full overflow-hidden p-6">
              <span className="absolute inset-x-0 top-0 h-0.5 origin-left scale-x-0 bg-gradient-to-r from-[#087D8C] to-[#43BA98] transition-transform duration-500 group-hover:scale-x-100" />
              <div className="mb-5 inline-flex rounded-xl bg-[#DBFAF6] p-2.5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:rotate-[-4deg]"><Icon className="h-5 w-5 text-[#087D8C]" /></div>
              <h3 className="text-base font-semibold text-[#203959] md:text-lg">{t}</h3>
              <p className="mt-2 text-sm text-slate-600">{d}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}

export function HowItWorks() {
  const steps = [
    [Upload, "Upload & profile", "Drop a CSV or Excel file. PatternX validates it, detects column types and scores data quality."],
    [Table2, "Explore & prepare", "Browse statistics, then fill missing values, encode and scale – with a preview before saving."],
    [BrainCircuit, "Train a model", "Pick an algorithm, read how it works, tune its parameters and train it in the background."],
    [Lightbulb, "Understand & report", "Inspect flagged records and charts, ask the assistant, and download a report."],
  ];
  return (
    <Section id="how" eyebrow="How PatternX works" title="Four steps. No notebooks, no pipelines.">
      <ol className="relative grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        <div className="absolute left-0 right-0 top-12 hidden h-px bg-gradient-to-r from-transparent via-[#AAE7D2] to-transparent lg:block" aria-hidden="true" />
        {steps.map(([Icon, t, d], i) => (
          <Reveal as="li" key={t} delay={i * 0.1} className="relative">
            <div className="px-card px-lift h-full p-6">
              <div className="flex items-center justify-between"><span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#087D8C] text-white shadow-lg shadow-[#087D8C]/25"><Icon className="h-5 w-5" /></span><span className="font-mono text-xs text-slate-400">STEP 0{i + 1}</span></div>
              <h3 className="mt-5 text-lg font-semibold text-[#203959]">{t}</h3>
              <p className="mt-2 text-sm text-slate-600">{d}</p>
            </div>
          </Reveal>
        ))}
      </ol>
    </Section>
  );
}

export function MLCapabilities() {
  return (
    <Section id="ml" eyebrow="Supported machine learning algorithms" title="Proven, transparent algorithms – explained in plain language." className="bg-white/60"
      text="All four are unsupervised: they learn what 'normal' looks like from your data alone, so no labelled examples are needed.">
      <div className="grid gap-4 md:grid-cols-2">
        {ALGO_INFO.map((a, i) => (
          <Reveal key={a.key} delay={(i % 2) * 0.08}>
            <div className="px-card px-lift group h-full p-6" data-testid={`landing-algo-${a.key}`}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-[#203959]">{a.name}</h3>
                <span className="rounded-full bg-[#AAE7D2]/40 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#23876B]">{a.badge}</span>
              </div>
              <p className="mt-2 text-sm text-slate-700">{a.simple}</p>
              <p className="mt-3 text-sm text-slate-500">{a.principle}</p>
              <div className="mt-4 flex flex-wrap gap-2">{a.useCases.map((u) => <span key={u} className="rounded-full border border-[#E1F4EF] bg-[#F3FCFA] px-2.5 py-1 text-xs text-[#203959]">{u}</span>)}</div>
            </div>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}

export function Benefits() {
  const items = [
    [Clock, "Faster discovery", "Start from the handful of records that matter instead of scanning thousands of rows."],
    [Eye, "Fewer blind spots", "Multivariate models find unusual combinations that single-column rules miss."],
    [GraduationCap, "Learn as you go", "Every algorithm, metric and chart is explained – ideal for students and beginners."],
    [Lock, "Private by design", "Files and results are stored per account and checked on every request."],
  ];
  const uses = [[CreditCard, "Transactions"], [Server, "Server metrics"], [Thermometer, "Sensor readings"], [ShoppingCart, "Retail orders"], [FlaskConical, "Research data"]];
  return (
    <Section id="benefits" eyebrow="Benefits & use cases" title="Spend your time investigating, not searching.">
      <div className="grid items-start gap-10 lg:grid-cols-[1fr_1.1fr]">
        <Reveal className="overflow-hidden rounded-2xl border border-[#CDEFE6] shadow-lg shadow-[#203959]/5">
          <img src="https://images.pexels.com/photos/7693218/pexels-photo-7693218.jpeg?auto=compress&cs=tinysrgb&w=940" alt="Data analysts reviewing results together" className="h-80 w-full object-cover" loading="lazy" />
        </Reveal>
        <div className="space-y-4">
          {items.map(([Icon, t, d], i) => (
            <Reveal key={t} delay={i * 0.07}>
              <div className="px-card px-lift flex gap-4 p-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#DBFAF6]"><Icon className="h-5 w-5 text-[#087D8C]" /></span>
                <div><h3 className="font-semibold text-[#203959]">{t}</h3><p className="mt-1 text-sm text-slate-600">{d}</p></div>
              </div>
            </Reveal>
          ))}
          <Reveal delay={0.3} className="flex flex-wrap gap-2 pt-2">
            {uses.map(([I, l]) => <span key={l} className="flex items-center gap-2 rounded-full border border-[#AAE7D2] bg-white px-3 py-1.5 text-sm text-[#203959]"><I className="h-4 w-4 text-[#43BA98]" />{l}</span>)}
          </Reveal>
        </div>
      </div>
    </Section>
  );
}
