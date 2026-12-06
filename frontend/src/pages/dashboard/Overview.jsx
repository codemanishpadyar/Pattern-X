import { Link } from "react-router-dom";
import { Database, Rows3, ScanSearch, Network, Activity, Lightbulb, Upload, BrainCircuit, Wand2, FileText, CheckCircle2, Circle, Sparkles, X, PlayCircle } from "lucide-react";
import { useState } from "react";
import { motion } from "framer-motion";
import { openAssistant } from "@/components/assistant/Assistant";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, Legend, Cell } from "recharts";
import { Button } from "@/components/ui/button";
import { useFetch, fmtDate } from "@/lib/api";
import { ChartCard, ChartTooltip, COLORS, EmptyState, ErrorState, PageHeader, StatCard, StatusBadge, Skeleton } from "@/components/common";
import { ScoreHistogram, StatusDonut } from "@/components/charts";

const QUICK = [["upload", "Upload data", Upload], ["preprocess", "Preprocess", Wand2], ["models", "Train a model", BrainCircuit], ["anomaly", "View results", ScanSearch], ["reports", "Get a report", FileText]];

function Onboarding({ o }) {
  const [hidden, setHidden] = useState(() => localStorage.getItem("px_onboarding_hidden") === "1");
  const ob = o.onboarding || {};
  const steps = [["uploaded", "Upload or import a dataset", "upload"], ["preprocessed", "Preprocess it (optional)", "preprocess"], ["trained", "Train an anomaly model", "models"], ["reported", "Generate a report", "reports"]];
  const done = steps.filter(([k]) => ob[k]).length;
  if (hidden || done === steps.length) return null;
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="relative overflow-hidden rounded-2xl border border-[#AAE7D2] bg-gradient-to-br from-white to-[#DBFAF6] p-5 sm:p-6" data-testid="onboarding">
      <button onClick={() => { localStorage.setItem("px_onboarding_hidden", "1"); setHidden(true); }} className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-600" aria-label="Hide getting started" data-testid="onboarding-hide"><X className="h-4 w-4" /></button>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center">
        <div className="lg:w-72">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#087D8C]"><Sparkles className="h-3.5 w-3.5" />Getting started</p>
          <h2 className="mt-1 font-display text-lg font-semibold">Your first analysis in 4 steps</h2>
          <div className="mt-3 h-1.5 rounded-full bg-white"><motion.div className="h-1.5 rounded-full bg-[#43BA98]" initial={{ width: 0 }} animate={{ width: `${(done / steps.length) * 100}%` }} transition={{ duration: 0.8 }} /></div>
          <p className="mt-1.5 text-xs text-slate-500">{done} of {steps.length} done · <button className="text-[#087D8C] hover:underline" onClick={() => openAssistant("How does PatternX work?")} data-testid="onboarding-ask">Ask the assistant</button></p>
        </div>
        <ol className="grid flex-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {steps.map(([k, label, path], i) => (
            <li key={k}><Link to={`/dashboard/${path}`} data-testid={`onboarding-step-${k}`} className={`px-lift flex items-center gap-2.5 rounded-xl border bg-white p-3 text-sm ${ob[k] ? "border-[#43BA98]/50 text-slate-500" : "border-[#CDEFE6] text-[#203959] hover:border-[#087D8C]"}`}>
              {ob[k] ? <CheckCircle2 className="h-4 w-4 shrink-0 text-[#43BA98]" /> : <Circle className="h-4 w-4 shrink-0 text-[#087D8C]" />}<span className={ob[k] ? "line-through" : ""}>{i + 1}. {label}</span></Link></li>
          ))}
        </ol>
      </div>
    </motion.div>
  );
}

const OverviewSkeleton = () => (
  <div className="space-y-6" data-testid="overview-loading">
    <Skeleton className="h-10 w-64" />
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>
    <div className="grid gap-6 lg:grid-cols-3"><Skeleton className="h-72" /><Skeleton className="h-72 lg:col-span-2" /></div>
  </div>
);

export default function Overview() {
  const ov = useFetch("/dashboard/overview");
  const ch = useFetch("/dashboard/charts");
  if (ov.loading || ch.loading) return <OverviewSkeleton />;
  if (ov.error || ch.error) return <ErrorState message={ov.error || ch.error} onRetry={() => { ov.reload(); ch.reload(); }} />;
  const o = ov.data, c = ch.data;
  return (
    <div className="space-y-6 fade-up" data-testid="overview-page">
      <PageHeader title="Overview" subtitle="Live totals from your datasets and completed analyses."
        actions={<Button asChild className="px-glow bg-[#087D8C] hover:bg-[#066B78]" data-testid="overview-upload-btn"><Link to="/dashboard/upload"><Upload className="mr-2 h-4 w-4" />Upload dataset</Link></Button>} />
      <Onboarding o={o} />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-5">
        <StatCard testId="stat-datasets" icon={Database} label="Datasets uploaded" value={o.total_datasets.toLocaleString()} />
        <StatCard testId="stat-analyses" icon={PlayCircle} label="Analyses performed" value={(o.total_analyses ?? 0).toLocaleString()} hint="completed runs" />
        <StatCard testId="stat-records" icon={Rows3} label="Records analysed" value={o.total_records_analyzed.toLocaleString()} />
        <StatCard testId="stat-anomalies" icon={ScanSearch} accent="text-rose-600" label="Anomalies detected" value={o.total_anomalies.toLocaleString()} hint={`${o.total_investigate.toLocaleString()} require investigation`} />
        <StatCard testId="stat-patterns" icon={Network} accent="text-indigo-600" label="Patterns discovered" value={o.patterns_discovered.toLocaleString()} hint="clusters across latest runs" />
      </div>
      <div className="flex flex-wrap gap-2" data-testid="quick-actions">
        {QUICK.map(([p, l, I]) => <Link key={p} to={`/dashboard/${p}`} data-testid={`quick-${p}`} className="px-lift flex items-center gap-2 rounded-full border border-[#CDEFE6] bg-white px-4 py-2 text-sm text-[#203959] hover:border-[#43BA98] hover:text-[#087D8C]"><I className="h-4 w-4 text-[#087D8C]" />{l}</Link>)}
      </div>
      {o.total_datasets === 0 ? (
        <EmptyState testId="overview-empty" icon={Database} title="No datasets yet" text="Upload a CSV or Excel file, or import one of the ready-to-use sample datasets to see real analysis results here."
          action={<Button asChild className="bg-[#087D8C]" data-testid="overview-empty-upload"><Link to="/dashboard/upload">Go to upload</Link></Button>} />
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-3">
            <ChartCard testId="chart-normal-vs-anomalous" title="Normal vs anomalous records" subtitle="Latest anomaly run per dataset" data={c.normal_vs_anomalous}
              empty={!c.normal_vs_anomalous.length && "Run anomaly detection to see this chart."}>
              <StatusDonut data={c.normal_vs_anomalous} />
            </ChartCard>
            <ChartCard testId="chart-anomaly-distribution" className="lg:col-span-2" title="Anomaly score distribution" subtitle={c.anomaly_distribution?.dataset}
              data={c.anomaly_distribution?.bins} empty={!c.anomaly_distribution && "Run anomaly detection to see score distribution."}>
              {c.anomaly_distribution && <ScoreHistogram bins={c.anomaly_distribution.bins} />}
            </ChartCard>
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <ChartCard testId="chart-trend" className="lg:col-span-2" title="Records & anomalies over time" subtitle={c.trend?.dataset || "Needs a dataset with a date column"}
              data={c.trend?.points} empty={!c.trend && "No analysed dataset has a usable date column yet. Try the Online Retail sample."}>
              {c.trend && (
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={c.trend.points} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid vertical={false} /><XAxis dataKey="period" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} />
                    <Tooltip content={<ChartTooltip />} /><Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line dataKey="records" name="Records" stroke={COLORS.series[0]} dot={false} strokeWidth={2} />
                    <Line dataKey="anomalies" name="Anomalies" stroke={COLORS.anomaly} dot={false} strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </ChartCard>
            <ChartCard testId="chart-cluster-distribution" title="Cluster distribution" subtitle={c.cluster_distribution?.dataset} data={c.cluster_distribution?.clusters}
              empty={!c.cluster_distribution && "Run pattern discovery to see clusters."}>
              {c.cluster_distribution && (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={c.cluster_distribution.clusters} layout="vertical" margin={{ left: 10, right: 10 }}>
                    <XAxis type="number" tick={{ fontSize: 10 }} /><YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={70} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} />
                    <Bar dataKey="size" name="Records" radius={[0, 4, 4, 0]}>{c.cluster_distribution.clusters.map((_, i) => <Cell key={i} fill={COLORS.series[i % 10]} />)}</Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </ChartCard>
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <ChartCard testId="chart-history" title="Analysis history" subtitle="Runs started per day" data={c.history} empty={!c.history.length && "No analyses yet."}>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={c.history} margin={{ left: -20 }}>
                  <CartesianGrid vertical={false} /><XAxis dataKey="date" tick={{ fontSize: 10 }} /><YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} /><Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="anomaly" name="Anomaly" stackId="h" fill={COLORS.series[0]} /><Bar dataKey="clustering" name="Clustering" stackId="h" fill={COLORS.series[1]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
            <div className="px-card p-5" data-testid="recent-activity">
              <h3 className="mb-4 flex items-center gap-2 font-semibold text-[#203959]"><Activity className="h-4 w-4 text-[#087D8C]" />Recent activity</h3>
              {o.recent_activity.length === 0 ? <p className="text-sm text-slate-500">No analyses run yet.</p> : (
                <ul className="space-y-3">
                  {o.recent_activity.map((r) => (
                    <li key={r.id} className="flex items-start justify-between gap-3 text-sm">
                      <div className="min-w-0"><p className="truncate text-[#203959]">{r.algorithm} · {r.dataset_name}</p><p className="text-xs text-slate-500">{fmtDate(r.started_at)}</p></div>
                      <StatusBadge status={r.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="px-card p-5" data-testid="dataset-status">
              <h3 className="mb-4 flex items-center gap-2 font-semibold text-[#203959]"><Database className="h-4 w-4 text-[#087D8C]" />Dataset processing status</h3>
              <ul className="space-y-3">
                {o.datasets.map((d) => (
                  <li key={d.id} className="text-sm">
                    <p className="truncate text-[#203959]">{d.dataset_name}</p>
                    <p className="text-xs text-slate-500">{d.row_count.toLocaleString()} rows · {d.anomaly_done ? "anomalies ✓" : "anomalies pending"} · {d.clustering_done ? "clusters ✓" : "clusters pending"}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="px-card p-5" data-testid="latest-insights">
            <h3 className="mb-4 flex items-center gap-2 font-semibold text-[#203959]"><Lightbulb className="h-4 w-4 text-amber-700" />Latest insights</h3>
            {o.latest_insights.length === 0 ? <p className="text-sm text-slate-500">Insights appear after your first completed analysis.</p> : (
              <ul className="grid gap-3 md:grid-cols-2">
                {o.latest_insights.map((i, k) => (
                  <li key={k} className="rounded-lg border border-[#E1F4EF] bg-white/60 p-3 text-sm text-slate-700">
                    <span className="mb-1 block text-xs text-slate-500">{i.dataset_name} · {i.analysis_type}</span>{i.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
