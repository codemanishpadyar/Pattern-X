import { Link } from "react-router-dom";
import { ArrowLeft, Database, ScanSearch, Network, Gauge, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChartCard, ErrorState, Loading, Logo, StatCard, StatusBadge } from "@/components/common";
import { ClusterBars, ClusterScatter, ScoreHistogram, useDemo } from "@/components/charts";

export default function Demo() {
  const { data, error, loading, reload } = useDemo();
  return (
    <div className="min-h-screen bg-[#F1FCFA]" data-testid="demo-page">
      <header className="sticky top-0 z-40 border-b border-[#E1F4EF] bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" data-testid="demo-back"><Logo /></Link>
          <div className="flex gap-2">
            <Button asChild variant="ghost" className="hidden sm:inline-flex"><Link to="/"><ArrowLeft className="mr-2 h-4 w-4" />Back</Link></Button>
            <Button asChild className="rounded-full bg-[#087D8C] hover:bg-[#066B78]" data-testid="demo-get-started"><Link to="/sign-up">Analyse your own data</Link></Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-[#087D8C]/30 bg-[#DBFAF6] p-4 text-sm text-[#203959]" data-testid="demo-sample-banner">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#087D8C]" />
          <p><strong>Demo using a clearly labelled SAMPLE dataset.</strong> The results below are produced live by PatternX's Isolation Forest and K-Means models on 5,000 anonymised card transactions. No personal data is involved.</p>
        </div>
        {loading && <Loading label="Running Isolation Forest and K-Means on the sample…" />}
        {error && <ErrorState message={error} onRetry={reload} />}
        {data && (
          <div className="space-y-6 fade-up">
            <div>
              <p className="eyebrow">Step 1 · Dataset</p>
              <h1 className="mt-2 text-2xl font-bold text-[#203959] sm:text-3xl">{data.dataset.name}</h1>
              <p className="mt-1 text-sm text-slate-600">{data.dataset.description}</p>
            </div>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard testId="demo-stat-rows" icon={Database} label="Records" value={data.dataset.rows.toLocaleString()} hint={`${data.dataset.columns} columns`} />
              <StatCard testId="demo-stat-quality" icon={Gauge} label="Quality score" value={data.dataset.quality.quality_score} accent="text-[#23876B]" hint={data.dataset.quality.issues[0]} />
              <StatCard testId="demo-stat-anomalies" icon={ScanSearch} label="Anomalies" value={data.anomaly.anomalies.toLocaleString()} accent="text-rose-600" hint={`${data.anomaly.anomaly_pct}% · ${data.anomaly.investigate} to investigate`} />
              <StatCard testId="demo-stat-clusters" icon={Network} label="Clusters" value={data.clustering.k} accent="text-indigo-600" hint={`silhouette ${data.clustering.silhouette}`} />
            </div>
            <p className="eyebrow pt-4">Step 2 · Anomaly detection</p>
            <div className="grid gap-6 lg:grid-cols-2">
              <ChartCard testId="demo-score-chart" title="Anomaly score distribution" subtitle="Higher score = easier to isolate" data={data.anomaly.score_histogram}>
                <ScoreHistogram bins={data.anomaly.score_histogram} />
              </ChartCard>
              <div className="px-card p-5">
                <h3 className="mb-3 font-semibold text-[#203959]">Insights</h3>
                <ul className="space-y-3 text-sm text-slate-700">{data.anomaly.insights.map((t) => <li key={t} className="border-l-2 border-[#087D8C] pl-3">{t}</li>)}</ul>
              </div>
            </div>
            <div className="px-card overflow-x-auto p-5">
              <h3 className="mb-3 font-semibold text-[#203959]">Top flagged records</h3>
              <table className="w-full min-w-[640px] text-left text-sm" data-testid="demo-anomaly-table">
                <thead className="text-xs uppercase text-slate-500"><tr><th className="py-2">Record</th><th>Score</th><th>Status</th><th>Why it was flagged</th></tr></thead>
                <tbody>
                  {data.top_anomalies.slice(0, 10).map((r) => (
                    <tr key={r.record_reference} className="border-t border-[#E1F4EF] align-top">
                      <td className="py-3 font-mono text-[#203959]">{r.record_reference}</td>
                      <td className="font-mono text-rose-600">{r.anomaly_score.toFixed(3)}</td>
                      <td><StatusBadge status={r.anomaly_status} /></td>
                      <td className="py-3 text-xs text-slate-600">{r.explanation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="eyebrow pt-4">Step 3 · Pattern discovery</p>
            <div className="grid gap-6 lg:grid-cols-2">
              <ChartCard testId="demo-scatter-chart" title="Cluster map (PCA projection)" subtitle="Each point is a record">
                <ClusterScatter points={data.scatter} />
              </ChartCard>
              <ChartCard testId="demo-cluster-chart" title="Records per cluster" data={data.clustering.profiles.map((p) => ({ cluster: p.cluster, records: p.size, pct: p.pct }))}>
                <ClusterBars profiles={data.clustering.profiles} />
              </ChartCard>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {data.clustering.profiles.map((p, i) => (
                <div key={p.cluster} className="px-card p-5">
                  <span className="font-mono text-xs text-slate-500">CLUSTER {p.cluster} · {p.pct}%</span>
                  <p className="mt-2 text-sm text-slate-700">{p.description}</p>
                </div>
              ))}
            </div>
            <div className="px-card flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
              <div><h3 className="font-semibold text-[#203959]">Ready to try it on your own data?</h3><p className="text-sm text-slate-600">Create a free account, upload a CSV or XLSX file, or import one of the sample datasets.</p></div>
              <Button asChild className="rounded-full bg-[#087D8C] hover:bg-[#066B78]" data-testid="demo-cta-signup"><Link to="/sign-up">Get Started</Link></Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
