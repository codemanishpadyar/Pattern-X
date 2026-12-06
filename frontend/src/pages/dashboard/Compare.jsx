import { useEffect, useState } from "react";
import { toast } from "sonner";
import { GitCompare, Loader2, Play } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { Button } from "@/components/ui/button";
import { useApi, useFetch, errMsg } from "@/lib/api";
import { ChartCard, ChartTooltip, COLORS, EmptyState, ErrorState, Loading, PageHeader } from "@/components/common";
import { DatasetPicker, useDatasets } from "./Layout";
import { NoDatasets } from "./Explorer";

const pct = (v) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`);
const T = ({ head, rows, testId }) => (
  <div className="overflow-x-auto">
    <table className="w-full min-w-[640px] text-left text-xs" data-testid={testId}>
      <thead className="uppercase text-slate-500"><tr>{head.map((h) => <th key={h} className="px-2 py-2">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-[#E1F4EF]">{r.map((c, j) => <td key={j} className={`px-2 py-2 ${j ? "font-mono text-[#203959]" : "text-[#203959]"}`}>{c}</td>)}</tr>)}</tbody>
    </table>
  </div>
);
const params = (p) => Object.entries(p).filter(([k, v]) => v != null && typeof v !== "object" && k !== "contamination").map(([k, v]) => `${k}=${v}`).concat(p.contamination ? [`share=${p.contamination}`] : []).join(", ") || "defaults";
const stab = (s) => (s ? `${s.score} (${s.interpretation.split(" –")[0]})` : "—");

function Body({ id }) {
  const api = useApi();
  const [tick, setTick] = useState(0);
  const c = useFetch(`/compare?dataset_id=${id}`, [tick]);
  const running = useFetch(`/analysis?dataset_id=${id}&status=running`, [tick]);
  const queued = useFetch(`/analysis?dataset_id=${id}&status=queued`, [tick]);
  const busy = (running.data?.length || 0) + (queued.data?.length || 0);
  useEffect(() => { if (busy) { const t = setTimeout(() => setTick((x) => x + 1), 3000); return () => clearTimeout(t); } }, [busy, tick]);
  const runAll = async (kind) => {
    const algos = kind === "anomaly" ? ["iforest", "lof", "ocsvm", "dbscan_anom"] : ["kmeans", "dbscan", "gmm"];
    const path = kind === "anomaly" ? "/analysis/anomaly-detection" : "/analysis/clustering";
    const res = await Promise.allSettled(algos.map((a) => api.post(path, { dataset_id: id, algorithm: a })));
    const failed = res.filter((r) => r.status === "rejected");
    if (failed.length) toast.error(errMsg(failed[0].reason));
    if (failed.length < algos.length) toast.info(`${algos.length - failed.length} analyses started.`);
    setTick((x) => x + 1);
  };
  if (c.loading && !c.data) return <Loading label="Collecting results…" />;
  if (c.error) return <ErrorState message={c.error} onRetry={c.reload} />;
  const d = c.data;
  const lab = (e) => e.label_evaluation?.[0];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button data-testid="compare-run-anomaly" className="bg-[#087D8C] hover:bg-[#066B78]" disabled={!!busy} onClick={() => runAll("anomaly")}><Play className="mr-2 h-4 w-4" />Run all 3 anomaly algorithms</Button>
        <Button data-testid="compare-run-clustering" variant="outline" className="border-[#CDEFE6] bg-transparent" disabled={!!busy} onClick={() => runAll("clustering")}><Play className="mr-2 h-4 w-4" />Run all 3 clustering algorithms</Button>
        {!!busy && <span className="flex items-center gap-2 text-sm text-slate-600" data-testid="compare-running"><Loader2 className="h-4 w-4 animate-spin text-[#087D8C]" />{busy} running…</span>}
      </div>
      <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-700">
        {d.has_labels ? "This dataset has a verified label column, so precision/recall/F1/ROC-AUC are shown. Labels were never used for training." : "No verified labels: accuracy is not shown. Algorithms are compared with stability checks, agreement between algorithms and your human reviews."} Flagged records are unusual, not confirmed fraud.
      </p>
      <div className="px-card p-5">
        <h3 className="mb-3 font-semibold text-[#203959]">Anomaly detection</h3>
        {!d.anomaly.length ? <p className="text-sm text-slate-500">No completed anomaly runs yet.</p> : (
          <T testId="compare-anomaly-table" head={["Algorithm", "Parameters", "Anomalies", "Investigate", "Anomaly %", "Time (s)", "Stability", ...(d.has_labels ? ["Precision", "Recall", "F1", "ROC-AUC"] : [])]}
            rows={d.anomaly.map((a) => [a.algorithm, params(a.parameters), a.anomalies, a.investigate, `${a.anomaly_pct}%`, a.execution_seconds ?? "—", stab(a.stability),
              ...(d.has_labels ? [pct(lab(a)?.precision), pct(lab(a)?.recall), pct(lab(a)?.f1), lab(a)?.roc_auc ?? "—"] : [])])} />
        )}
      </div>
      {d.anomaly.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          <ChartCard testId="compare-flagged-chart" title="Flagged records and runtime" data={d.anomaly.map((a) => ({ algorithm: a.algorithm, anomalies: a.anomalies, investigate: a.investigate, seconds: a.execution_seconds }))}>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={d.anomaly.map((a) => ({ name: a.algorithm, Anomalies: a.anomalies, "Requires Investigation": a.investigate }))} margin={{ left: -10 }}>
                <CartesianGrid vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} /><Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} /><Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Anomalies" fill={COLORS.anomaly} /><Bar dataKey="Requires Investigation" fill={COLORS.investigate} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <ChartCard testId="compare-consensus-chart" title="Agreement between algorithms" subtitle="How many algorithms flagged each record as Anomaly Detected" data={d.consensus}>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={d.consensus.map((x) => ({ name: `${x.flagged_by} algorithm${x.flagged_by > 1 ? "s" : ""}`, Records: x.records }))} margin={{ left: -10 }}>
                <CartesianGrid vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} /><Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} /><Bar dataKey="Records" fill={COLORS.series[0]} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            {d.overlap.length > 0 && <T testId="compare-overlap-table" head={["Pair", "Flagged by both", "Overlap (Jaccard)"]} rows={d.overlap.map((o) => [`${o.a} × ${o.b}`, o.both, o.jaccard])} />}
          </ChartCard>
        </div>
      )}
      {d.anomaly.length > 1 && (
        <div className="px-card p-5">
          <h3 className="mb-1 font-semibold text-[#203959]">Flagged by every algorithm</h3>
          <p className="mb-3 text-xs text-slate-500">The strongest candidates for review – consistent across different detection methods.</p>
          {!d.consensus_records.length ? <p className="text-sm text-slate-500" data-testid="compare-consensus-empty">No record was flagged by every algorithm – review each algorithm's top records separately.</p> : <T testId="compare-consensus-table" head={["Record", ...Object.keys(d.consensus_records[0].scores)]} rows={d.consensus_records.map((r) => [r.record_reference, ...Object.values(r.scores).map((v) => v.toFixed(3))])} />}
        </div>
      )}
      <div className="px-card p-5">
        <h3 className="mb-3 font-semibold text-[#203959]">Pattern discovery</h3>
        {!d.clustering.length ? <p className="text-sm text-slate-500">No completed clustering runs yet.</p> : (
          <T testId="compare-cluster-table" head={["Algorithm", "Parameters", "Groups", "Silhouette", "Noise", "Avg membership", "Time (s)", "Stability (ARI)", ...(d.has_labels ? ["ARI vs label"] : [])]}
            rows={d.clustering.map((a) => [a.algorithm, params(a.parameters), a.k, a.silhouette, a.noise_records ?? "—", a.mean_assignment_confidence ?? "—", a.execution_seconds ?? "—", stab(a.stability), ...(d.has_labels ? [lab(a)?.ari ?? "—"] : [])])} />
        )}
      </div>
      {d.clustering.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          <ChartCard testId="compare-cluster-dist" title="Cluster distribution by algorithm" subtitle="Share of records per group (largest first)">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={d.clustering.map((a) => ({ name: a.algorithm, ...Object.fromEntries([...a.sizes].sort((x, y) => y.pct - x.pct).map((z, i) => [`#${i + 1}`, z.pct])) }))} margin={{ left: -10 }}>
                <CartesianGrid vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis unit="%" tick={{ fontSize: 10 }} /><Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} />
                {Array.from({ length: Math.max(...d.clustering.map((a) => a.sizes.length)) }, (_, i) => <Bar key={i} dataKey={`#${i + 1}`} stackId="s" fill={COLORS.series[i % 10]} />)}
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <div className="px-card p-5">
            <h3 className="mb-1 font-semibold text-[#203959]">Do the algorithms find the same groups?</h3>
            <p className="mb-3 text-xs text-slate-500">Adjusted Rand Index: 1 = identical grouping, 0 = no more similar than chance.</p>
            {d.cluster_agreement.length ? <T testId="compare-ari-table" head={["Pair", "Records", "ARI"]} rows={d.cluster_agreement.map((x) => [`${x.a} × ${x.b}`, x.records, x.ari])} /> : <p className="text-sm text-slate-500">Run at least two clustering algorithms.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Compare() {
  const { datasets, selected, loading } = useDatasets();
  if (loading) return <Loading />;
  return (
    <div className="space-y-6 fade-up" data-testid="compare-page">
      <PageHeader title="Compare Algorithms" subtitle="See how each algorithm analyses the same dataset – latest completed run per algorithm." actions={<DatasetPicker />} />
      {!datasets.length || !selected ? <NoDatasets /> : <Body key={selected} id={selected} />}
      {datasets.length > 0 && !selected && <EmptyState icon={GitCompare} title="Select a dataset" />}
    </div>
  );
}
