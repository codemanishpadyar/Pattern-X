import { useEffect, useState } from "react";
import { Network, Layers, Gauge, Rows3 } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, Legend } from "recharts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApi, useFetch, fmtNum, downloadBlob, errMsg } from "@/lib/api";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { ChartCard, ChartTooltip, COLORS, EmptyState, ErrorState, Loading, PageHeader, Pager, StatCard } from "@/components/common";
import { ClusterBars, ClusterScatter } from "@/components/charts";
import { FeaturePicker, InsightsPanel, RunButton, RunHistory, RunStatus, useRunner, AlgorithmPicker, CLUSTER_ALGOS, NumField, ChoiceField, RunMeta } from "@/components/analysis";
const cname = (c) => (c === 0 ? "Noise" : `Cluster ${c}`);
import { DatasetPicker, useDatasets } from "./Layout";
import { NoDatasets } from "./Explorer";

function ClusterRecords({ run }) {
  const api = useApi();
  const [page, setPage] = useState(1);
  const [cluster, setCluster] = useState("all");
  const r = useFetch(`/analysis/${run.id}/results?page=${page}&page_size=25${cluster !== "all" ? `&cluster=${cluster}` : ""}`);
  const feats = run.summary.features.slice(0, 8);
  const exportCsv = async () => {
    try { await downloadBlob(api, `/analysis/${run.id}/export`, `patternx_clusters_${run.id.slice(0, 8)}.csv`); toast.success("Export downloaded."); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="px-card p-4" data-testid="cluster-records">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <h3 className="flex-1 font-semibold text-[#203959]">Records by cluster</h3>
        <Select value={cluster} onValueChange={(v) => { setCluster(v); setPage(1); }}>
          <SelectTrigger data-testid="cluster-filter" className="bg-[#F1FCFA] sm:w-44"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-white"><SelectItem value="all">All clusters</SelectItem>{run.summary.profiles.map((p) => <SelectItem key={p.cluster} value={String(p.cluster)}>{cname(p.cluster)}</SelectItem>)}</SelectContent>
        </Select>
        <Button data-testid="cluster-export-btn" variant="outline" className="border-[#CDEFE6] bg-transparent" onClick={exportCsv}><Download className="mr-2 h-4 w-4" />Export CSV</Button>
      </div>
      {r.loading && !r.data ? <Loading /> : r.error ? <ErrorState message={r.error} onRetry={r.reload} /> : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs" data-testid="cluster-table">
              <thead className="uppercase text-slate-500"><tr><th className="px-2 py-2">Record</th><th className="px-2">Cluster</th>{feats.map((f) => <th key={f} className="px-2">{f}</th>)}</tr></thead>
              <tbody>{r.data.items.map((it) => (
                <tr key={it.record_index} className="border-t border-[#E1F4EF]">
                  <td className="px-2 py-1.5 font-mono text-[#203959]">{it.record_reference}</td>
                  <td className="px-2"><span className="rounded-full px-2 py-0.5 font-mono text-[11px] text-[#203959]" style={{ background: it.cluster_label === 0 ? "#64748b" : COLORS.series[(it.cluster_label - 1) % 10] }}>{it.cluster_label === 0 ? "Noise" : `C${it.cluster_label}`}</span></td>
                  {feats.map((f) => <td key={f} className="px-2 font-mono text-slate-700">{fmtNum(it.values?.[f], 3)}</td>)}
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Pager testId="cluster-pager" page={page} pageSize={25} total={r.data.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}

function Results({ run, setRun }) {
  const s = run.summary;
  const sc = useFetch(`/analysis/${run.id}/scatter`);
  const comp = s.features.slice(0, 8).map((f) => {
    const row = { feature: f };
    s.profiles.forEach((p) => { row[cname(p.cluster)] = p.z_means?.[f] ?? 0; });
    return row;
  });
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard testId="cluster-stat-k" icon={Layers} accent="text-indigo-600" label="Total clusters" value={s.k} hint={run.algorithm_key === "dbscan" ? "found from data density" : s.auto_k ? "chosen automatically" : "chosen by you"} />
        <StatCard testId="cluster-stat-records" icon={Rows3} label="Records clustered" value={s.total_records.toLocaleString()} />
        <StatCard testId="cluster-stat-silhouette" icon={Gauge} accent="text-[#23876B]" label="Silhouette" value={s.silhouette} hint="-1 to 1, higher = better separated" />
        {s.noise_records != null ? <StatCard testId="cluster-stat-noise" icon={Network} label="Noise records" value={s.noise_records.toLocaleString()} hint={`${s.noise_pct}% · eps ${s.eps}, min_samples ${s.min_samples}`} />
          : s.mean_assignment_confidence != null ? <StatCard testId="cluster-stat-confidence" icon={Network} label="Avg membership prob." value={s.mean_assignment_confidence} hint={`${s.uncertain_records} uncertain records`} />
          : <StatCard testId="cluster-stat-largest" icon={Network} label="Largest cluster" value={`${Math.max(...s.profiles.map((p) => p.pct))}%`} />}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="px-card p-5"><h3 className="mb-3 font-semibold text-[#203959]">Method & validation</h3><RunMeta s={s} /></div>
        <div className="px-card p-5" data-testid="cluster-label-eval">
          <h3 className="mb-3 font-semibold text-[#203959]">Comparison with verified labels</h3>
          {!s.label_evaluation?.length ? <p className="text-sm text-slate-600">No verified label column – quality is judged by silhouette and the stability check instead.</p> : s.label_evaluation.map((l) => (
            <div key={l.column} className="text-xs text-slate-700">
              <p>'{l.column}': ARI <span className="font-mono text-[#203959]">{l.ari}</span> · NMI <span className="font-mono text-[#203959]">{l.nmi}</span></p>
              <p className="mt-2 text-slate-500">Label rate per group: {l.label_rate_by_cluster.map((x) => `${cname(x.cluster)} ${x.rate_pct}%`).join(" · ")}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <ChartCard testId="cluster-scatter-chart" title="Cluster map" subtitle="2D PCA projection of a sample of records" empty={sc.error}>
          {sc.loading ? <Loading /> : sc.data && <ClusterScatter points={sc.data.points} height={320} />}
        </ChartCard>
        <ChartCard testId="cluster-size-chart" title="Records per cluster" data={s.profiles.map((p) => ({ cluster: p.cluster, records: p.size, pct: p.pct }))}>
          <ClusterBars profiles={s.profiles} height={320} />
        </ChartCard>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="cluster-profiles">
        {s.profiles.map((p, i) => (
          <div key={p.cluster} className="px-card p-5" data-testid={`cluster-profile-${p.cluster}`}>
            <div className="flex items-center justify-between"><span className="flex items-center gap-2 font-semibold text-[#203959]"><span className="h-3 w-3 rounded-full" style={{ background: p.cluster === 0 ? "#64748b" : COLORS.series[i % 10] }} />{cname(p.cluster)}</span><span className="font-mono text-xs text-slate-600">{p.size.toLocaleString()} · {p.pct}%</span></div>
            <p className="mt-3 text-sm text-slate-700">{p.description}</p>
            <ul className="mt-3 space-y-1 text-xs">{p.traits.map((t) => <li key={t.feature} className="flex justify-between"><span className="text-slate-600">{t.feature}</span><span className={`font-mono ${t.difference > 0 ? "text-[#087D8C]" : "text-amber-700"}`}>{t.difference > 0 ? "+" : ""}{t.difference}σ</span></li>)}</ul>
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard testId="cluster-feature-chart" title="Feature comparison" subtitle="Cluster mean vs overall mean, in standard deviations" data={comp}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={comp} margin={{ left: -5 }}>
              <CartesianGrid vertical={false} /><XAxis dataKey="feature" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} /><Legend wrapperStyle={{ fontSize: 11 }} />
              {s.profiles.map((p, i) => <Bar key={p.cluster} dataKey={cname(p.cluster)} fill={p.cluster === 0 ? "#64748b" : COLORS.series[i % 10]} />)}
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard testId="cluster-elbow-chart" title="Choosing k" subtitle="Silhouette (higher is better) and inertia/BIC for k = 2…8" data={s.elbow} empty={!s.elbow?.length && "DBSCAN chooses the number of groups from density – no k curve."}>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={s.elbow} margin={{ left: -5 }}>
              <CartesianGrid vertical={false} /><XAxis dataKey="k" tick={{ fontSize: 10 }} /><YAxis yAxisId="l" tick={{ fontSize: 10 }} /><YAxis yAxisId="r" orientation="right" tick={{ fontSize: 10 }} />
              <Tooltip content={<ChartTooltip />} /><Legend wrapperStyle={{ fontSize: 11 }} />
              <Line yAxisId="l" dataKey="silhouette" name="Silhouette" stroke={COLORS.series[2]} strokeWidth={2} />
              <Line yAxisId="r" dataKey={s.elbow[0]?.bic !== undefined ? "bic" : "inertia"} name={s.elbow[0]?.bic !== undefined ? "BIC" : "Inertia"} stroke={COLORS.series[1]} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
      <InsightsPanel run={run} onAi={(ai) => setRun({ ...run, ai_insights: ai })} />
      <ClusterRecords run={run} />
    </div>
  );
}

export default function Patterns() {
  const { datasets, selected, loading } = useDatasets();
  const me = useFetch("/auth/me");
  const [features, setFeatures] = useState([]);
  const [k, setK] = useState("auto");
  const [algo, setAlgo] = useState("kmeans");
  const [prm, setPrm] = useState({ eps: null, min_samples: null, covariance_type: null });
  const setP = (key) => (v) => setPrm((x) => ({ ...x, [key]: v }));
  useEffect(() => { if (me.data) setK(String(me.data.settings.default_clusters)); }, [me.data]);
  const runner = useRunner("clustering", selected);
  useEffect(() => { if (runner.run?.algorithm_key) setAlgo(runner.run.algorithm_key); }, [runner.run?.id, runner.run?.algorithm_key]);
  if (loading) return <Loading />;
  if (!datasets.length || !selected) return <div className="space-y-6"><PageHeader title="Pattern Discovery" /><NoDatasets /></div>;
  const active = runner.run && ["queued", "running"].includes(runner.run.status);
  return (
    <div className="space-y-6 fade-up" data-testid="patterns-page">
      <PageHeader title="Pattern Discovery" subtitle="K-Means, DBSCAN or Gaussian Mixture group similar records and describe each group from its real statistics."
        actions={<><DatasetPicker /><RunHistory testId="cluster-run-history" runs={runner.runs} run={runner.run} onSelect={runner.select} /></>} />
      <div className="px-card p-5" data-testid="cluster-algorithm"><h3 className="mb-3 font-semibold text-[#203959]">Algorithm</h3><AlgorithmPicker options={CLUSTER_ALGOS} value={algo} onChange={setAlgo} testPrefix="cluster" /></div>
      <div className="px-card grid gap-6 p-5 lg:grid-cols-[1.5fr_1fr]" data-testid="cluster-config">
        <div><h3 className="mb-3 font-semibold text-[#203959]">1 · Features</h3><FeaturePicker key={selected} datasetId={selected} value={features} onChange={setFeatures} /></div>
        <div className="flex flex-col">
          <h3 className="mb-3 font-semibold text-[#203959]">2 · Parameters</h3>
          {algo === "dbscan" ? (
            <div className="grid grid-cols-2 gap-3">
              <NumField testId="param-eps" label="eps (neighbourhood radius)" value={prm.eps} onChange={setP("eps")} min={0.01} max={20} step={0.05} placeholder="auto" hint="blank = auto" />
              <NumField testId="param-min-samples" label="min_samples" value={prm.min_samples} onChange={setP("min_samples")} min={2} max={200} placeholder="auto" hint="blank = max(10, 2×features)" />
            </div>
          ) : (<>
          {algo === "gmm" && <div className="mb-3"><ChoiceField testId="param-covariance" label="Covariance type" value={prm.covariance_type} onChange={setP("covariance_type")} options={[["auto", "Auto"], ["full", "full"], ["tied", "tied"], ["diag", "diag"], ["spherical", "spherical"]]} /></div>}
          <Select value={k} onValueChange={setK}>
            <SelectTrigger data-testid="cluster-k-select" className="bg-[#F1FCFA]"><SelectValue /></SelectTrigger>
            <SelectContent className="bg-white"><SelectItem value="auto">Auto (best silhouette)</SelectItem>{[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <SelectItem key={n} value={String(n)}>{n} clusters</SelectItem>)}</SelectContent>
          </Select></>)}
          <p className="mt-3 text-xs text-slate-500">Values are standardised; missing numbers use the column median. Extreme outliers are capped so they don't form their own cluster.</p>
          <div className="mt-auto pt-5">
            <RunButton testId="run-cluster-btn" busy={runner.starting || active} disabled={!features.length} label={active ? "Running…" : `Run ${CLUSTER_ALGOS.find((a) => a[0] === algo)[1]}`}
              onClick={() => runner.start("/analysis/clustering", { dataset_id: selected, features, algorithm: algo, n_clusters: k === "auto" || algo === "dbscan" ? null : Number(k), ...(algo === "dbscan" ? { eps: prm.eps, min_samples: prm.min_samples } : {}), ...(algo === "gmm" ? { covariance_type: prm.covariance_type } : {}) })} />
          </div>
        </div>
      </div>
      <RunStatus run={runner.run} />
      {runner.loading ? <Loading /> : runner.error ? <ErrorState message={runner.error} onRetry={runner.reload} /> :
        runner.run?.status === "completed" ? <Results key={runner.run.id} run={runner.run} setRun={runner.setRun} /> :
          !runner.run && <EmptyState testId="cluster-empty" icon={Network} title="No clustering yet" text="Pick features and the number of clusters, then run K-Means on this dataset." />}
    </div>
  );
}
