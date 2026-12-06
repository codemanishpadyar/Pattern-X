import { ScanSearch, Network, ShieldCheck, FileSpreadsheet, BarChart3, FileDown, Upload, Cpu, Lightbulb, Clock, Eye, Lock, Check } from "lucide-react";

const Section = ({ id, eyebrow, title, text, children, className = "" }) => (
  <section id={id} className={`scroll-mt-20 py-20 sm:py-28 ${className}`}>
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="mt-3 max-w-3xl text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">{title}</h2>
      {text && <p className="mt-4 max-w-2xl text-base text-slate-400 md:text-lg">{text}</p>}
      <div className="mt-12">{children}</div>
    </div>
  </section>
);
export { Section };

export function About() {
  return (
    <Section id="about" eyebrow="About PatternX" title="Your data already knows what's unusual. PatternX makes it visible.">
      <div className="grid items-center gap-10 lg:grid-cols-2">
        <div className="space-y-5 text-slate-300">
          <p>PatternX is an analytics workspace that applies unsupervised machine learning to your structured data. Upload a spreadsheet, and it profiles data quality, isolates records that behave differently from the rest, and groups similar records into understandable segments.</p>
          <p>Every flagged record comes with a plain-language explanation built from its actual deviations. PatternX never labels anything as wrongdoing – it highlights <span className="text-amber-300">unusual behaviour</span> that <span className="text-amber-300">requires investigation</span> by a person.</p>
          <ul className="grid gap-3 pt-2 sm:grid-cols-2">
            {["Private per-user workspaces", "Explanations you can defend", "No code or setup required", "Export-ready reports"].map((t) => (
              <li key={t} className="flex items-center gap-2 text-sm"><Check className="h-4 w-4 text-emerald-400" />{t}</li>
            ))}
          </ul>
        </div>
        <div className="overflow-hidden rounded-2xl border border-[#1e2f52]">
          <img src="https://images.pexels.com/photos/5466247/pexels-photo-5466247.jpeg?auto=compress&cs=tinysrgb&w=940" alt="Analyst presenting data findings to a team" className="h-80 w-full object-cover opacity-90" loading="lazy" />
        </div>
      </div>
    </Section>
  );
}

const FEATURES = [
  [ScanSearch, "Anomaly detection", "Isolation Forest scores every record and flags the ones that are easiest to separate from the crowd.", "lg:col-span-2"],
  [Network, "Pattern discovery", "K-Means groups similar records and describes each cluster from its real statistics.", ""],
  [ShieldCheck, "Data quality checks", "Missing values, duplicates, wrong types, empty and constant columns – summarised before you analyse.", ""],
  [BarChart3, "Interactive analytics", "Filter by dataset, date, cluster and status; every chart updates from your stored results.", ""],
  [FileDown, "Reports", "Download PDF, CSV or Excel reports with quality, anomaly and cluster summaries.", ""],
  [FileSpreadsheet, "Data explorer", "Search, sort, filter and paginate large datasets without loading them into the browser.", "lg:col-span-2"],
];

export function Features() {
  return (
    <Section id="features" eyebrow="Key features" title="Everything you need to go from raw file to explained findings." className="bg-[#0a1324]/40">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map(([Icon, t, d, span], i) => (
          <div key={t} data-testid={`feature-card-${i}`} className={`px-card group p-6 ${span}`}>
            <div className="mb-5 inline-flex rounded-lg border border-[#1e2f52] bg-[#0f1c35] p-2.5 transition-transform duration-200 group-hover:-translate-y-0.5"><Icon className="h-5 w-5 text-sky-400" /></div>
            <h3 className="text-base font-semibold text-white md:text-lg">{t}</h3>
            <p className="mt-2 text-sm text-slate-400">{d}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

export function HowItWorks() {
  const steps = [
    [Upload, "Upload & profile", "Drop a CSV or XLSX file. PatternX validates it, infers column types and scores data quality."],
    [Cpu, "Run the models", "Choose features and sensitivity. Isolation Forest and K-Means run on the server in the background."],
    [Lightbulb, "Review & explain", "Inspect flagged records, compare them, read the explanations and export a report."],
  ];
  return (
    <Section id="how" eyebrow="How PatternX works" title="Three steps. No notebooks, no pipelines.">
      <ol className="grid gap-6 md:grid-cols-3">
        {steps.map(([Icon, t, d], i) => (
          <li key={t} className="relative px-card p-6">
            <span className="font-mono text-xs text-slate-500">STEP 0{i + 1}</span>
            <Icon className="mt-4 h-6 w-6 text-sky-400" />
            <h3 className="mt-4 text-lg font-semibold text-white">{t}</h3>
            <p className="mt-2 text-sm text-slate-400">{d}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

export function MLCapabilities() {
  const rows = [
    ["Isolation Forest", "200 randomised trees isolate each record; records isolated in few splits receive high anomaly scores. Sensitivity (expected anomaly share) is adjustable from 0.5% to 25%."],
    ["Explainable deviations", "Each flagged record lists the features that deviate most from the median, measured in robust spread units, plus rare category values."],
    ["K-Means clustering", "Features are standardised and outlier-capped, then grouped into 2–10 clusters. Leave k on Auto to pick it by silhouette score."],
    ["2D projection", "PCA projects clusters onto two components for an interactive scatter plot."],
    ["Preprocessing", "Median imputation for missing numbers, 'Missing' category for blanks, one-hot encoding for low-cardinality categories."],
    ["Reference labels", "If your file has a label column (e.g. Class), it's excluded from training and used only to check how many labelled records were flagged."],
  ];
  return (
    <Section id="ml" eyebrow="Machine learning capabilities" title="Proven, transparent algorithms – not a black box." className="bg-[#0a1324]/40">
      <div className="grid gap-px overflow-hidden rounded-2xl border border-[#1e2f52] bg-[#1e2f52] md:grid-cols-2">
        {rows.map(([t, d]) => (
          <div key={t} className="bg-[#050b14] p-6">
            <h3 className="font-mono text-sm text-sky-300">{t}</h3>
            <p className="mt-2 text-sm text-slate-400">{d}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

export function Benefits() {
  const items = [
    [Clock, "Faster root-cause discovery", "Start from the handful of records that matter instead of scanning thousands."],
    [Eye, "Fewer blind spots", "Multivariate detection finds combinations that single-column rules miss."],
    [Lock, "Private by design", "Files are stored privately per account; AI summaries only run when you opt in."],
  ];
  return (
    <Section id="benefits" eyebrow="Benefits" title="Spend your time investigating, not searching.">
      <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.1fr]">
        <div className="overflow-hidden rounded-2xl border border-[#1e2f52]">
          <img src="https://images.pexels.com/photos/7693218/pexels-photo-7693218.jpeg?auto=compress&cs=tinysrgb&w=940" alt="Data analysts reviewing results together" className="h-80 w-full object-cover opacity-90" loading="lazy" />
        </div>
        <div className="space-y-4">
          {items.map(([Icon, t, d]) => (
            <div key={t} className="px-card flex gap-4 p-5">
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-sky-400" />
              <div><h3 className="font-semibold text-white">{t}</h3><p className="mt-1 text-sm text-slate-400">{d}</p></div>
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
