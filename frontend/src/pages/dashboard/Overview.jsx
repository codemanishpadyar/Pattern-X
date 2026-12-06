import { Link } from "react-router-dom";
import { Database, Rows3, ScanSearch, Network, Activity, Lightbulb, Upload } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, Legend, Cell } from "recharts";
import { Button } from "@/components/ui/button";
import { useFetch, fmtDate } from "@/lib/api";
import { ChartCard, ChartTooltip, COLORS, EmptyState, ErrorState, Loading, PageHeader, StatCard, StatusBadge } from "@/components/common";
import { ScoreHistogram, StatusDonut } from "@/components/charts";

export default function Overview() {
  const ov = useFetch("/dashboard/overview");
  const ch = useFetch("/dashboard/charts");
  if (ov.loading || ch.loading) return <Loading label="Loading your dashboard…" />;
  if (ov.error || ch.error) return <ErrorState message={ov.error || ch.error} onRetry={() => { ov.reload(); ch.reload(); }} />;
  const o = ov.data, c = ch.data;
  return (
    <div className="space-y-6 fade-up" data-testid="overview-page">
      <PageHeader title="Overview" subtitle="Live totals from your datasets and completed analyses."
        actions={<Button asChild className="bg-blue-600 hover:bg-blue-700" data-testid="overview-upload-btn"><Link to="/dashboard/upload"><Upload className="mr-2 h-4 w-4" />Upload dataset</Link></Button>} />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard testId="stat-datasets" icon={Database} label="Datasets uploaded" value={o.total_datasets.toLocaleString()} />
        <StatCard testId="stat-records" icon={Rows3} label="Records analysed" value={o.total_records_analyzed.toLocaleString()} />
        <StatCard testId="stat-anomalies" icon={ScanSearch} accent="text-rose-400" label="Anomalies detected" value={o.total_anomalies.toLocaleString()} hint={`${o.total_investigate.toLocaleString()} require investigation`} />
        <StatCard testId="stat-patterns" icon={Network} accent="text-indigo-400" label="Patterns discovered" value={o.patterns_discovered.toLocaleString()} hint="clusters across latest runs" />
      </div>
      {o.total_datasets === 0 ? (
        <EmptyState testId="overview-empty" icon={Database} title="No datasets yet" text="Upload a CSV or Excel file, or import one of the ready-to-use sample datasets to see real analysis results here."
          action={<Button asChild className="bg-blue-600" data-testid="overview-empty-upload"><Link to="/dashboard/upload">Go to upload</Link></Button>} />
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
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: "#162544" }} />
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
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "#162544" }} /><Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="anomaly" name="Anomaly" stackId="h" fill={COLORS.series[0]} /><Bar dataKey="clustering" name="Clustering" stackId="h" fill={COLORS.series[1]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
            <div className="px-card p-5" data-testid="recent-activity">
              <h3 className="mb-4 flex items-center gap-2 font-semibold text-white"><Activity className="h-4 w-4 text-sky-400" />Recent activity</h3>
              {o.recent_activity.length === 0 ? <p className="text-sm text-slate-500">No analyses run yet.</p> : (
                <ul className="space-y-3">
                  {o.recent_activity.map((r) => (
                    <li key={r.id} className="flex items-start justify-between gap-3 text-sm">
                      <div className="min-w-0"><p className="truncate text-slate-200">{r.algorithm} · {r.dataset_name}</p><p className="text-xs text-slate-500">{fmtDate(r.started_at)}</p></div>
                      <StatusBadge status={r.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="px-card p-5" data-testid="dataset-status">
              <h3 className="mb-4 flex items-center gap-2 font-semibold text-white"><Database className="h-4 w-4 text-sky-400" />Dataset processing status</h3>
              <ul className="space-y-3">
                {o.datasets.map((d) => (
                  <li key={d.id} className="text-sm">
                    <p className="truncate text-slate-200">{d.dataset_name}</p>
                    <p className="text-xs text-slate-500">{d.row_count.toLocaleString()} rows · {d.anomaly_done ? "anomalies ✓" : "anomalies pending"} · {d.clustering_done ? "clusters ✓" : "clusters pending"}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="px-card p-5" data-testid="latest-insights">
            <h3 className="mb-4 flex items-center gap-2 font-semibold text-white"><Lightbulb className="h-4 w-4 text-amber-300" />Latest insights</h3>
            {o.latest_insights.length === 0 ? <p className="text-sm text-slate-500">Insights appear after your first completed analysis.</p> : (
              <ul className="grid gap-3 md:grid-cols-2">
                {o.latest_insights.map((i, k) => (
                  <li key={k} className="rounded-lg border border-[#16223b] bg-[#050b14]/60 p-3 text-sm text-slate-300">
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
