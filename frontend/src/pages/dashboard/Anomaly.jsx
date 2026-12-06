import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Download, GitCompare, Search, ScanSearch, Rows3, CheckCircle2, AlertOctagon, HelpCircle, Percent } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useApi, useFetch, errMsg, fmtDate, fmtNum, downloadBlob } from "@/lib/api";
import { ChartCard, ChartTooltip, COLORS, EmptyState, ErrorState, Loading, PageHeader, Pager, StatCard, StatusBadge } from "@/components/common";
import { ScoreHistogram } from "@/components/charts";
import { FeaturePicker, InsightsPanel, RunButton, RunHistory, RunStatus, useRunner, AlgorithmPicker, ANOMALY_ALGOS, NumField, ChoiceField, RunMeta } from "@/components/analysis";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { LabelAccuracyPanel, HumanReviewPanel, ScheduleCard, ReviewEditor, REVIEW_BADGE } from "./AnomalyExtras";
import { DatasetPicker, useDatasets } from "./Layout";
import { NoDatasets } from "./Explorer";

function RecordSheet({ item, onClose, runId, onSaved }) {
  return (
    <Sheet open={!!item} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto border-[#1e2f52] bg-[#0a1324] sm:max-w-lg" data-testid="anomaly-details-drawer">
        {item && (
          <>
            <SheetHeader>
              <SheetTitle className="flex items-center gap-3">{item.record_reference} <StatusBadge status={item.anomaly_status} /></SheetTitle>
              <SheetDescription>Anomaly score <span className="font-mono text-white">{item.anomaly_score.toFixed(4)}</span> (0 = most typical, 1 = most unusual in this dataset)</SheetDescription>
            </SheetHeader>
            <div className="mt-6 space-y-6">
              <div><h4 className="mb-2 text-sm font-semibold text-white">Why this record was flagged</h4><p className="text-sm text-slate-300" data-testid="anomaly-explanation">{item.explanation}</p></div>
              {item.top_features.length > 0 && (
                <div>
                  <h4 className="mb-3 text-sm font-semibold text-white">Top deviating features</h4>
                  <ul className="space-y-3">
                    {item.top_features.map((t) => {
                      const w = Math.min(100, Math.abs(t.deviation) * 10);
                      return (
                        <li key={t.feature}>
                          <div className="flex justify-between text-xs"><span className="text-slate-200">{t.feature}</span><span className="font-mono text-slate-400">{fmtNum(t.value)} vs typical {fmtNum(t.typical)} · {t.deviation > 0 ? "+" : ""}{t.deviation}σ</span></div>
                          <div className="mt-1 h-2 rounded-full bg-[#16223b]"><div className="h-2 rounded-full" style={{ width: `${w}%`, background: Math.abs(t.deviation) >= 3 ? COLORS.anomaly : COLORS.investigate }} /></div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              <div>
                <h4 className="mb-2 text-sm font-semibold text-white">Feature values</h4>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  {Object.entries(item.values).map(([k, v]) => <div key={k} className="rounded border border-[#16223b] p-2"><dt className="text-slate-500">{k}</dt><dd className="font-mono text-slate-200">{fmtNum(v, 4)}</dd></div>)}
                </dl>
              </div>
              <ReviewEditor runId={runId} item={item} onSaved={onSaved} />
              <p className="text-xs text-slate-500">Flagged records show unusual behaviour that requires investigation. This is not a determination of wrongdoing.</p>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function CompareDialog({ runId, rows, open, onClose }) {
  const c = useFetch(open && rows.length ? `/analysis/${runId}/records?rows=${rows.join(",")}` : null, [open]);
  const items = c.data?.items || [];
  const keys = items[0] ? Object.keys(items[0].values) : [];
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-4xl overflow-auto border-[#1e2f52] bg-[#0a1324]" data-testid="compare-dialog">
        <DialogHeader><DialogTitle>Compare records</DialogTitle><DialogDescription>Side-by-side feature values with the dataset's typical (mean) value.</DialogDescription></DialogHeader>
        {c.loading ? <Loading /> : c.error ? <ErrorState message={c.error} onRetry={c.reload} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr><th className="px-2 py-2 text-slate-500">Feature</th><th className="px-2 text-slate-500">Typical</th>{items.map((i) => <th key={i.record_index} className="px-2 text-white">{i.record_reference}<div className="mt-1"><StatusBadge status={i.anomaly_status} /></div></th>)}</tr></thead>
              <tbody>
                <tr className="border-t border-[#16223b]"><td className="px-2 py-1.5 text-slate-400">Anomaly score</td><td />{items.map((i) => <td key={i.record_index} className="px-2 font-mono text-rose-300">{i.anomaly_score.toFixed(3)}</td>)}</tr>
                {keys.map((k) => <tr key={k} className="border-t border-[#16223b]"><td className="px-2 py-1.5 text-slate-300">{k}</td><td className="px-2 font-mono text-slate-500">{fmtNum(c.data.typical?.[k])}</td>{items.map((i) => <td key={i.record_index} className="px-2 font-mono text-slate-200">{fmtNum(i.values[k], 4)}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ResultsTable({ run, onReviewed }) {
  const api = useApi();
  const [q, setQ] = useState({ page: 1, status: "flagged", sort: "score_desc", search: "", review: "all" });
  const [searchInput, setSearchInput] = useState("");
  const [detail, setDetail] = useState(null);
  const [picked, setPicked] = useState([]);
  const [compare, setCompare] = useState(false);
  useEffect(() => { const t = setTimeout(() => setQ((s) => ({ ...s, search: searchInput, page: 1 })), 400); return () => clearTimeout(t); }, [searchInput]);
  const params = new URLSearchParams({ page: q.page, page_size: 25, sort: q.sort });
  if (q.status !== "all") params.set("status", q.status);
  if (q.search) params.set("search", q.search);
  if (q.review !== "all") params.set("review", q.review);
  const r = useFetch(`/analysis/${run.id}/results?${params}`);
  const exportCsv = async (flagged) => {
    try { await downloadBlob(api, `/analysis/${run.id}/export${flagged ? "?status=flagged" : ""}`, `patternx_anomalies_${run.id.slice(0, 8)}.csv`); toast.success("Export downloaded."); }
    catch (e) { toast.error(errMsg(e)); }
  };
  const toggle = (idx) => setPicked((p) => (p.includes(idx) ? p.filter((x) => x !== idx) : p.length >= 4 ? (toast.info("Compare up to 4 records at a time."), p) : [...p, idx]));
  return (
    <div className="px-card p-4" data-testid="anomaly-results">
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <h3 className="flex-1 font-semibold text-white">Record results</h3>
        <div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" /><Input data-testid="anomaly-search" placeholder="Row number or feature name" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} className="bg-[#050b14] pl-9 lg:w-60" maxLength={60} /></div>
        <Select value={q.status} onValueChange={(v) => setQ((s) => ({ ...s, status: v, page: 1 }))}>
          <SelectTrigger data-testid="anomaly-status-filter" className="bg-[#050b14] lg:w-52"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-[#0a1324]">
            <SelectItem value="flagged">All flagged</SelectItem><SelectItem value="Anomaly Detected">Anomaly Detected</SelectItem>
            <SelectItem value="Requires Investigation">Requires Investigation</SelectItem><SelectItem value="Normal">Normal</SelectItem><SelectItem value="all">All records</SelectItem>
          </SelectContent>
        </Select>
        <Select value={q.sort} onValueChange={(v) => setQ((s) => ({ ...s, sort: v, page: 1 }))}>
          <SelectTrigger data-testid="anomaly-sort" className="bg-[#050b14] lg:w-44"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-[#0a1324]"><SelectItem value="score_desc">Score: high → low</SelectItem><SelectItem value="score_asc">Score: low → high</SelectItem><SelectItem value="row_asc">Row: first → last</SelectItem><SelectItem value="row_desc">Row: last → first</SelectItem></SelectContent>
        </Select>
        <Select value={q.review} onValueChange={(v) => setQ((s) => ({ ...s, review: v, page: 1 }))}>
          <SelectTrigger data-testid="anomaly-review-filter" className="bg-[#050b14] lg:w-40"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-[#0a1324]"><SelectItem value="all">Any review</SelectItem><SelectItem value="reviewed">Reviewed</SelectItem><SelectItem value="unreviewed">Not reviewed</SelectItem></SelectContent>
        </Select>
        <Button data-testid="anomaly-compare-btn" variant="outline" className="border-[#1e2f52] bg-transparent" disabled={picked.length < 2} onClick={() => setCompare(true)}><GitCompare className="mr-2 h-4 w-4" />Compare ({picked.length})</Button>
        <Button data-testid="anomaly-export-btn" variant="outline" className="border-[#1e2f52] bg-transparent" onClick={() => exportCsv(q.status === "flagged")}><Download className="mr-2 h-4 w-4" />Export CSV</Button>
      </div>
      {r.loading && !r.data ? <Loading /> : r.error ? <ErrorState message={r.error} onRetry={r.reload} /> : r.data.total === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500" data-testid="anomaly-no-results">No records match these filters.</p>
      ) : (
        <>
          <div className={`overflow-x-auto ${r.loading ? "opacity-60" : ""}`}>
            <table className="w-full min-w-[760px] text-left text-sm" data-testid="anomaly-table">
              <thead className="text-xs uppercase text-slate-500"><tr><th className="w-8 py-2" /><th>Record</th><th>Score</th><th>Status</th><th>Review</th><th>Top deviating features</th><th className="w-[40%]">Explanation</th></tr></thead>
              <tbody>
                {r.data.items.map((it) => (
                  <tr key={it.record_index} className="cursor-pointer border-t border-[#16223b] align-top hover:bg-[#0f1c35]" onClick={() => setDetail(it)} data-testid={`anomaly-row-${it.record_index}`}>
                    <td className="py-3" onClick={(e) => e.stopPropagation()}><Checkbox data-testid={`anomaly-pick-${it.record_index}`} checked={picked.includes(it.record_index)} onCheckedChange={() => toggle(it.record_index)} aria-label={`Select ${it.record_reference} for comparison`} /></td>
                    <td className="py-3 font-mono text-slate-200">{it.record_reference}</td>
                    <td className="py-3 font-mono text-rose-300">{it.anomaly_score.toFixed(3)}</td>
                    <td className="py-3"><StatusBadge status={it.anomaly_status} /></td>
                    <td className="py-3 text-xs">{it.review ? <span className={`rounded border px-1.5 py-0.5 ${REVIEW_BADGE[it.review.status]}`} data-testid={`review-badge-${it.record_index}`}>{it.review.status}</span> : <span className="text-slate-600">—</span>}</td>
                    <td className="py-3 text-xs text-slate-400">{it.top_features.map((t) => `${t.feature} (${t.deviation > 0 ? "+" : ""}${t.deviation}σ)`).join(", ") || "—"}</td>
                    <td className="py-3 text-xs text-slate-400"><span className="line-clamp-2">{it.explanation}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager testId="anomaly-pager" page={q.page} pageSize={25} total={r.data.total} onPage={(n) => setQ((s) => ({ ...s, page: n }))} />
        </>
      )}
      <RecordSheet item={detail} runId={run.id} onClose={() => setDetail(null)} onSaved={(rv) => { setDetail({ ...detail, review: rv }); r.reload(); onReviewed?.(); }} />
      <CompareDialog runId={run.id} rows={picked} open={compare} onClose={() => setCompare(false)} />
    </div>
  );
}

function Results({ run, setRun }) {
  const s = run.summary;
  const [rv, setRv] = useState(0);
  return (
    <div className="space-y-6">
      <p className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-100" data-testid="anomaly-disclaimer">Anomaly detection identifies statistically unusual records. A flag means "requires investigation" – it is never a confirmation of fraud or wrongdoing.</p>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard testId="anomaly-stat-total" icon={Rows3} label="Records analysed" value={s.total_records.toLocaleString()} hint={fmtDate(run.completed_at)} />
        <StatCard testId="anomaly-stat-normal" icon={CheckCircle2} accent="text-emerald-400" label="Normal" value={s.normal.toLocaleString()} />
        <StatCard testId="anomaly-stat-anomalies" icon={AlertOctagon} accent="text-rose-400" label="Anomaly Detected" value={s.anomalies.toLocaleString()} />
        <StatCard testId="anomaly-stat-investigate" icon={HelpCircle} accent="text-amber-300" label="Requires Investigation" value={s.investigate.toLocaleString()} />
        <StatCard testId="anomaly-stat-pct" icon={Percent} label="Anomaly %" value={`${s.anomaly_pct}%`} hint={`sensitivity ${s.contamination}`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard testId="anomaly-score-chart" title="Anomaly score distribution" subtitle={`Threshold ≈ ${s.threshold_score}`} data={s.score_histogram}><ScoreHistogram bins={s.score_histogram} /></ChartCard>
        <ChartCard testId="anomaly-feature-chart" title="Which features drive the anomalies" subtitle="Average deviation (in spread units) from the typical value" data={s.feature_deviation}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={s.feature_deviation} layout="vertical" margin={{ left: 10, right: 10 }}>
              <CartesianGrid horizontal={false} /><XAxis type="number" tick={{ fontSize: 10 }} /><YAxis type="category" dataKey="feature" width={90} tick={{ fontSize: 10 }} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: "#162544" }} /><Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="anomalous_mean_deviation" name="Anomalous" fill={COLORS.anomaly} /><Bar dataKey="normal_mean_deviation" name="Normal" fill={COLORS.normal} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <InsightsPanel run={run} onAi={(ai) => setRun({ ...run, ai_insights: ai })} />
        <div className="px-card space-y-3 p-5 text-sm text-slate-400" data-testid="anomaly-method">
          <h3 className="font-semibold text-white">Method</h3>
          <RunMeta s={s} />
          <p><span className="text-slate-200">Features:</span> {s.features.join(", ")}{s.categorical_features.length ? ` + encoded ${s.categorical_features.join(", ")}` : ""}</p>
          <p><span className="text-slate-200">Missing values:</span> {s.missing_strategy}</p>
          {s.sampling_note && <p className="text-amber-200">{s.sampling_note}</p>}
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <LabelAccuracyPanel evals={s.label_evaluation} />
        <HumanReviewPanel runId={run.id} refreshKey={rv} />
      </div>
      <ResultsTable run={run} onReviewed={() => setRv((x) => x + 1)} />
    </div>
  );
}

export default function Anomaly() {
  const { datasets, selected, loading } = useDatasets();
  const me = useFetch("/auth/me");
  const [features, setFeatures] = useState([]);
  const [contamination, setContamination] = useState(0.05);
  const [algo, setAlgo] = useState("iforest");
  const [prm, setPrm] = useState({ n_estimators: 200, n_neighbors: 20, kernel: "rbf", gamma: "scale" });
  const setP = (k) => (v) => setPrm((x) => ({ ...x, [k]: v }));
  useEffect(() => { if (me.data) setContamination(me.data.settings.default_contamination); }, [me.data]);
  const runner = useRunner("anomaly", selected);
  useEffect(() => { if (runner.run?.algorithm_key) setAlgo(runner.run.algorithm_key); }, [runner.run?.id, runner.run?.algorithm_key]);
  if (loading) return <Loading />;
  if (!datasets.length || !selected) return <div className="space-y-6"><PageHeader title="Anomaly Detection" /><NoDatasets /></div>;
  const active = runner.run && ["queued", "running"].includes(runner.run.status);
  return (
    <div className="space-y-6 fade-up" data-testid="anomaly-page">
      <PageHeader title="Anomaly Detection" subtitle="Isolation Forest, Local Outlier Factor or One-Class SVM score every record and flag unusual behaviour that requires human investigation."
        actions={<><DatasetPicker /><RunHistory testId="anomaly-run-history" runs={runner.runs} run={runner.run} onSelect={runner.select} /></>} />
      <div className="px-card p-5" data-testid="anomaly-algorithm"><h3 className="mb-3 font-semibold text-white">Algorithm</h3><AlgorithmPicker options={ANOMALY_ALGOS} value={algo} onChange={setAlgo} testPrefix="anomaly" /></div>
      <div className="px-card grid gap-6 p-5 lg:grid-cols-[1.5fr_1fr]" data-testid="anomaly-config">
        <div><h3 className="mb-3 font-semibold text-white">1 · Features</h3><FeaturePicker key={selected} datasetId={selected} value={features} onChange={setFeatures} /></div>
        <div className="flex flex-col">
          <h3 className="mb-3 font-semibold text-white">2 · Sensitivity</h3>
          <p className="text-sm text-slate-400">Expected share of anomalies: <span className="font-mono text-white" data-testid="contamination-value">{(contamination * 100).toFixed(1)}%</span></p>
          <Slider data-testid="contamination-slider" className="my-5" min={0.005} max={0.25} step={0.005} value={[contamination]} onValueChange={([v]) => setContamination(v)} aria-label="Expected anomaly share" />
          <p className="text-xs text-slate-500">Records just below the threshold (up to twice this share) are marked "Requires Investigation".{algo === "ocsvm" && " For One-Class SVM this is the 'nu' parameter."}</p>
          <Collapsible className="mt-4">
            <CollapsibleTrigger data-testid="anomaly-advanced-toggle" className="text-xs text-sky-400 hover:underline">Advanced parameters</CollapsibleTrigger>
            <CollapsibleContent className="mt-3 grid grid-cols-2 gap-3">
              {algo === "iforest" && <NumField testId="param-n-estimators" label="Trees (n_estimators)" value={prm.n_estimators} onChange={setP("n_estimators")} min={50} max={500} hint="50–500" />}
              {algo === "lof" && <NumField testId="param-n-neighbors" label="Neighbours (n_neighbors)" value={prm.n_neighbors} onChange={setP("n_neighbors")} min={5} max={100} hint="5–100" />}
              {algo === "ocsvm" && <><ChoiceField testId="param-kernel" label="Kernel" value={prm.kernel} onChange={setP("kernel")} options={[["rbf", "rbf"], ["linear", "linear"], ["poly", "poly"], ["sigmoid", "sigmoid"]]} />
                <ChoiceField testId="param-gamma" label="Gamma" value={prm.gamma} onChange={setP("gamma")} options={[["scale", "scale"], ["auto", "auto"]]} /></>}
            </CollapsibleContent>
          </Collapsible>
          <div className="mt-auto pt-5">
            <RunButton testId="run-anomaly-btn" busy={runner.starting || active} disabled={!features.length} label={active ? "Running…" : `Run ${ANOMALY_ALGOS.find((a) => a[0] === algo)[1]}`}
              onClick={() => runner.start("/analysis/anomaly-detection", { dataset_id: selected, features, contamination, algorithm: algo, ...prm, n_estimators: prm.n_estimators || 200, n_neighbors: prm.n_neighbors || 20 })} />
          </div>
        </div>
      </div>
      <ScheduleCard datasetId={selected} algorithm={algo} contamination={contamination} />
      <RunStatus run={runner.run} />
      {runner.loading ? <Loading /> : runner.error ? <ErrorState message={runner.error} onRetry={runner.reload} /> :
        runner.run?.status === "completed" ? <Results key={runner.run.id} run={runner.run} setRun={runner.setRun} /> :
          !runner.run && <EmptyState testId="anomaly-empty" icon={ScanSearch} title="No anomaly analysis yet" text="Pick features and sensitivity above, then run Isolation Forest on this dataset." />}
    </div>
  );
}
