import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Bot, Upload, Table2, Wand2, BrainCircuit, ScanSearch, BarChart3, FileText, Search, ArrowRight, BookOpen } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/common";
import { GLOSSARY } from "@/components/InfoTip";
import { openAssistant, SUGGESTED } from "@/components/assistant/Assistant";

const STEPS = [
  ["upload", "Upload a dataset", "Drag a CSV or Excel file onto the upload box, or import a sample dataset.", Upload],
  ["explorer", "Explore the data", "Check column types, statistics, missing values and duplicates.", Table2],
  ["preprocess", "Preprocess (optional)", "Fill missing values, encode categories and scale numbers – saved as a new copy.", Wand2],
  ["models", "Choose & train a model", "Pick Isolation Forest, LOF, One-Class SVM or DBSCAN and click Train.", BrainCircuit],
  ["anomaly", "Review the results", "See scores, charts and why each unusual record was flagged.", ScanSearch],
  ["analytics", "Visualize patterns", "Bar, pie, scatter, histogram and correlation heatmap from your results.", BarChart3],
  ["reports", "Download a report", "Generate a PDF, Excel or CSV report and keep your analysis history.", FileText],
];

const FAQ = [
  ["Does a flagged record mean fraud or an error?", "No. An anomaly is an observation that is unusual compared with the rest of your data. It deserves a closer look, but many anomalies turn out to be legitimate – for example a genuinely large but valid purchase."],
  ["Which algorithm should I start with?", "Isolation Forest is a strong, fast default for most tabular datasets. Try Local Outlier Factor when your data has groups of different density, One-Class SVM for smooth numeric data of moderate size, and DBSCAN when you don't know how many anomalies to expect."],
  ["What file formats and sizes are supported?", "CSV (.csv) and Excel (.xlsx) files up to 500 MB, uploaded in 5 MB chunks with a progress bar. Very large datasets are sampled (up to 100,000 rows) during training so results stay fast."],
  ["Will preprocessing change my original file?", "Never. Preprocessing always creates a new dataset linked to the original, so you can go back at any time."],
  ["What is the anomaly score?", "A number between 0 and 1 for every record. 0 means very typical, 1 means the most unusual record in this dataset. Scores are relative to your data, not absolute probabilities."],
  ["What does 'Requires Investigation' mean?", "These records are just below the anomaly threshold – close enough to unusual that a quick review is worthwhile."],
  ["Who can see my data?", "Only you. Every dataset, analysis, report and chat is tied to your account and checked on every request."],
  ["How do I get a report?", "Open Reports, choose the dataset and analysis, pick PDF, Excel or CSV and click Generate. All previous reports stay available to download."],
];

export default function Help() {
  const [q, setQ] = useState("");
  return (
    <div className="space-y-8 fade-up" data-testid="help-page">
      <PageHeader title="Help Centre" subtitle="Guides, answers and a friendly assistant – everything you need to discover patterns in your data." />
      <div className="relative overflow-hidden rounded-3xl bg-[#203959] p-6 text-white sm:p-10">
        <div className="px-aurora pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-[#087D8C]/50 blur-3xl" />
        <div className="px-aurora pointer-events-none absolute -bottom-24 left-10 h-64 w-64 rounded-full bg-[#43BA98]/30 blur-3xl" style={{ animationDelay: "-6s" }} />
        <div className="relative max-w-2xl">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#AAE7D2]"><Bot className="h-4 w-4" />PatternX Assistant</p>
          <h2 className="mt-3 font-display text-2xl font-bold text-white sm:text-3xl">What would you like help with?</h2>
          <form className="mt-5 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); if (q.trim()) { openAssistant(q.trim()); setQ(""); } }}>
            <div className="relative flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input data-testid="help-ask-input" value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder="e.g. How do I read the anomaly score?"
                className="h-10 w-full rounded-xl border-0 bg-white pl-9 pr-3 text-sm text-[#203959] outline-none placeholder:text-slate-400" /></div>
            <Button data-testid="help-ask-btn" type="submit" className="h-10 bg-[#43BA98] text-[#203959] hover:bg-[#AAE7D2]">Ask the assistant</Button>
          </form>
          <div className="mt-4 flex flex-wrap gap-2">
            {SUGGESTED.slice(0, 5).map((s) => <button key={s} onClick={() => openAssistant(s)} className="rounded-full border border-white/20 px-3 py-1 text-xs text-[#DBFAF6] transition-colors hover:bg-white/10">{s}</button>)}
          </div>
        </div>
      </div>

      <section>
        <h2 className="mb-4 font-display text-lg font-semibold">Step-by-step workflow</h2>
        <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {STEPS.map(([path, title, text, Icon], i) => (
            <motion.li key={path} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.05 }}>
              <Link to={`/dashboard/${path}`} className="px-card px-lift group flex h-full flex-col p-5" data-testid={`help-step-${path}`}>
                <div className="flex items-center justify-between"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#DBFAF6] text-[#087D8C]"><Icon className="h-4 w-4" /></span><span className="font-mono text-xs text-slate-400">0{i + 1}</span></div>
                <p className="mt-3 font-semibold text-[#203959]">{title}</p>
                <p className="mt-1 text-sm text-slate-600">{text}</p>
                <span className="mt-auto flex items-center gap-1 pt-3 text-xs font-medium text-[#087D8C]">Open<ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-1" /></span>
              </Link>
            </motion.li>
          ))}
        </ol>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <section className="px-card p-6">
          <h2 className="mb-2 font-display text-lg font-semibold">Frequently asked questions</h2>
          <Accordion type="single" collapsible data-testid="help-faq">
            {FAQ.map(([qq, a], i) => (
              <AccordionItem key={qq} value={`f${i}`} className="border-[#E1F4EF]">
                <AccordionTrigger className="text-left text-sm text-[#203959] hover:no-underline" data-testid={`help-faq-${i}`}>{qq}</AccordionTrigger>
                <AccordionContent className="text-sm text-slate-600">{a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
        <section className="px-card p-6">
          <h2 className="mb-4 flex items-center gap-2 font-display text-lg font-semibold"><BookOpen className="h-4 w-4 text-[#087D8C]" />Glossary</h2>
          <dl className="space-y-3" data-testid="help-glossary">
            {Object.entries(GLOSSARY).map(([k, v]) => (
              <div key={k} className="rounded-xl border border-[#E1F4EF] p-3"><dt className="text-sm font-semibold capitalize text-[#203959]">{k === "onehot" ? "One-hot encoding" : k === "label" ? "Label encoding" : k === "investigate" ? "Requires investigation" : k}</dt><dd className="mt-0.5 text-xs text-slate-600">{v}</dd></div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}
