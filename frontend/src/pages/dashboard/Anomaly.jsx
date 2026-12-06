import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Download, GitCompare, Search, ScanSearch, Rows3, CheckCircle2, AlertOctagon, HelpCircle, Percent, BrainCircuit } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useApi, useFetch, errMsg, fmtDate, fmtNum, downloadBlob } from "@/lib/api";

import { ChartCard, ChartTooltip, COLORS, EmptyState, ErrorState, Loading, PageHeader, Pager, StatCard, StatusBadge } from "@/components/common";
import { ScoreHistogram, StatusDonut } from "@/components/charts";
import { InsightsPanel, RunHistory, RunStatus, useRunner, RunMeta } from "@/components/analysis";
import InfoTip from "@/components/InfoTip";
import { LabelAccuracyPanel, HumanReviewPanel, ReviewEditor, REVIEW_BADGE } from "./AnomalyExtras";
import { DatasetPicker, useDatasets } from "./Layout";
import { NoDatasets } from "./Explorer";

function RecordSheet({ item, onClose, runId, onSaved }) {
  return (
    <Sheet open={!!item} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto border-[#CDEFE6] bg-white sm:max-w-lg" data-testid="anomaly-details-drawer">
        {item && (
          <>
            <SheetHeader>
              <SheetTitle className="flex items-center gap-3">{item.record_reference} <StatusBadge status={item.anomaly_status} /></SheetTitle>
              <SheetDescription>Anomaly score <span className="font-mono text-[#203959]">{item.anomaly_score.toFixed(4)}</span> (0 = most typical, 1 = most unusual in this dataset)</SheetDescription>
            </SheetHeader>
            <div className="mt-6 space-y-6">
              <div><h4 className="mb-2 text-sm font-semibold text-[#203959]">Why this record was flagged</h4><p className="text-sm text-slate-700" data-testid="anomaly-explanation">{item.explanation}</p></div>
              {item.top_features.length > 0 && (
                <div>
                  <h4 className="mb-3 text-sm font-semibold text-[#203959]">Top deviating features</h4>
                  <ul className="space-y-3">
                    {item.top_features.map((t) => {
                      const w = Math.min(100, Math.abs(t.deviation) * 10);
                      return (
                        <li key={t.feature}>
                          <div className="flex justify-between text-xs"><span className="text-[#203959]">{t.feature}</span><span className="font-mono text-slate-600">{fmtNum(t.value)} vs typical {fmtNum(t.typical)} · {t.deviation > 0 ? "+" : ""}{t.deviation}σ</span></div>
                          <div className="mt-1 h-2 rounded-full bg-[#E1F4EF]"><div className="h-2 rounded-full" style={{ width: `${w}%`, background: Math.abs(t.deviation) >= 3 ? COLORS.anomaly : COLORS.investigate }} /></div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              <div>
                <h4 className="mb-2 text-sm font-semibold text-[#203959]">Feature values</h4>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  {Object.entries(item.values).map(([k, v]) => <div key={k} className="rounded border border-[#E1F4EF] p-2"><dt className="text-slate-500">{k}</dt><dd className="font-mono text-[#203959]">{fmtNum(v, 4)}</dd></div>)}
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
      <DialogContent className="max-h-[85vh] max-w-4xl overflow-auto border-[#CDEFE6] bg-white" data-testid="compare-dialog">
        <DialogHeader><DialogTitle>Compare records</DialogTitle><DialogDescription>Side-by-side feature values with the dataset's typical (mean) value.</DialogDescription></DialogHeader>
        {c.loading ? <Loading /> : c.error ? <ErrorState message={c.error} onRetry={c.reload} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr><th className="px-2 py-2 text-slate-500">Feature</th><th className="px-2 text-slate-500">Typical</th>{items.map((i) => <th key={i.record_index} className="px-2 text-[#203959]">{i.record_reference}<div className="mt-1"><StatusBadge status={i.anomaly_status} /></div></th>)}</tr></thead>
              <tbody>
                <tr className="border-t border-[#E1F4EF]"><td className="px-2 py-1.5 text-slate-600">Anomaly score</td><td />{items.map((i) => <td key={i.record_index} className="px-2 font-mono text-rose-600">{i.anomaly_score.toFixed(3)}</td>)}</tr>
                {keys.map((k) => <tr key={k} className="border-t border-[#E1F4EF]"><td className="px-2 py-1.5 text-slate-700">{k}</td><td className="px-2 font-mono text-slate-500">{fmtNum(c.data.typical?.[k])}</td>{items.map((i) => <td key={i.record_index} className="px-2 font-mono text-[#203959]">{fmtNum(i.values[k], 4)}</td>)}</tr>)}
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
        <h3 className="flex-1 font-semibold text-[#203959]">Record results</h3>
        <div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" /><Input data-testid="anomaly-search" placeholder="Row number or feature name" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} className="bg-[#F1FCFA] pl-9 lg:w-60" maxLength={60} /></div>
        <Select value={q.status} onValueChange={(v) => setQ((s) => ({ ...s, status: v, page: 1 }))}>
          <SelectTrigger data-testid="anomaly-status-filter" className="bg-[#F1FCFA] lg:w-52"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-white">
            <SelectItem value="flagged">All flagged</SelectItem><SelectItem value="Anomaly Detected">Anomaly Detected</SelectItem>
            <SelectItem value="Requires Investigation">Requires Investigation</SelectItem><SelectItem value="Normal">Normal</SelectItem><SelectItem value="all">All records</SelectItem>
          </SelectContent>
        </Select>
        <Select value={q.sort} onValueChange={(v) => setQ((s) => ({ ...s, sort: v, page: 1 }))}>
          <SelectTrigger data-testid="anomaly-sort" className="bg-[#F1FCFA] lg:w-44"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-white"><SelectItem value="score_desc">Score: high → low</SelectItem><SelectItem value="score_asc">Score: low → high</SelectItem><SelectItem value="row_asc">Row: first → last</SelectItem><SelectItem value="row_desc">Row: last → first</SelectItem></SelectContent>
        </Select>
        <Select value={q.review} onValueChange={(v) => setQ((s) => ({ ...s, review: v, page: 1 }))}>
          <SelectTrigger data-testid="anomaly-review-filter" className="bg-[#F1FCFA] lg:w-40"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-white"><SelectItem value="all">Any review</SelectItem><SelectItem value="reviewed">Reviewed</SelectItem><SelectItem value="unreviewed">Not reviewed</SelectItem></SelectContent>
        </Select>
        <Button data-testid="anomaly-compare-btn" variant="outline" className="border-[#CDEFE6] bg-transparent" disabled={picked.length < 2} onClick={() => setCompare(true)}><GitCompare className="mr-2 h-4 w-4" />Compare ({picked.length})</Button>
        <Button data-testid="anomaly-export-btn" variant="outline" className="border-[#CDEFE6] bg-transparent" onClick={() => exportCsv(q.status === "flagged")}><Download className="mr-2 h-4 w-4" />Export CSV</Button>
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
                  <tr key={it.record_index} className="cursor-pointer border-t border-[#E1F4EF] align-top hover:bg-[#EAF9F5]" onClick={() => setDetail(it)} data-testid={`anomaly-row-${it.record_index}`}>
                    <td className="py-3" onClick={(e) => e.stopPropagation()}><Checkbox data-testid={`anomaly-pick-${it.record_index}`} checked={picked.includes(it.record_index)} onCheckedChange={() => toggle(it.record_index)} aria-label={`Select ${it.record_reference} for comparison`} /></td>
                    <td className="py-3 font-mono text-[#203959]">{it.record_reference}</td>
                    <td className="py-3 font-mono text-rose-600">{it.anomaly_score.toFixed(3)}</td>
                    <td className="py-3"><StatusBadge status={it.anomaly_status} /></td>
                    <td className="py-3 text-xs">{it.review ? <span className={`rounded border px-1.5 py-0.5 ${REVIEW_BADGE[it.review.status]}`} data-testid={`review-badge-${it.record_index}`}>{it.review.status}</span> : <span className="text-slate-400">—</span>}</td>
                    <td className="py-3 text-xs text-slate-600">{it.top_features.map((t) => `${t.feature} (${t.deviation > 0 ? "+" : ""}${t.deviation}σ)`).join(", ") || "—"}</td>
                    <td className="py-3 text-xs text-slate-600"><span className="line-clamp-2">{it.explanation}</span></td>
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
      <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-700" data-testid="anomaly-disclaimer">Anomaly detection identifies statistically unusual records. A flag means "requires investigation" – it is never a confirmation of fraud or wrongdoing.</p>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard testId="anomaly-stat-total" icon={Rows3} label="Records analysed" value={s.total_records.toLocaleString()} hint={fmtDate(run.completed_at)} />
        <StatCard testId="anomaly-stat-normal" icon={CheckCircle2} accent="text-[#23876B]" label="Normal" value={s.normal.toLocaleString()} />
        <StatCard testId="anomaly-stat-anomalies" icon={AlertOctagon} accent="text-rose-600" label="Anomaly Detected" value={s.anomalies.toLocaleString()} />
        <StatCard testId="anomaly-stat-investigate" icon={HelpCircle} accent="text-amber-700" label="Requires Investigation" value={s.investigate.toLocaleString()} />
        <StatCard testId="anomaly-stat-pct" icon={Percent} label="Anomaly %" value={`${s.anomaly_pct}%`} hint={`sensitivity ${s.contamination}`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <ChartCard testId="anomaly-score-chart" title={<span>Anomaly score distribution <InfoTip term="score" /></span>} subtitle={`Threshold ≈ ${s.threshold_score}`} data={s.score_histogram}><ScoreHistogram bins={s.score_histogram} /></ChartCard>
        <ChartCard testId="anomaly-split-chart" title="Normal vs unusual records" subtitle="Share of each status in this run" data={[1]}>
          <StatusDonut data={[{ name: "Normal", value: s.normal }, { name: "Requires Investigation", value: s.investigate }, { name: "Anomaly Detected", value: s.anomalies }]} />
        </ChartCard>
      </div>
      <div className="grid gap-6">
        <ChartCard testId="anomaly-feature-chart" title="Which features drive the anomalies" subtitle="Average deviation (in spread units) from the typical value" data={s.feature_deviation}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={s.feature_deviation} layout="vertical" margin={{ left: 10, right: 10 }}>
              <CartesianGrid horizontal={false} /><XAxis type="number" tick={{ fontSize: 10 }} /><YAxis type="category" dataKey="feature" width={90} tick={{ fontSize: 10 }} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} /><Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="anomalous_mean_deviation" name="Anomalous" fill={COLORS.anomaly} /><Bar dataKey="normal_mean_deviation" name="Normal" fill={COLORS.normal} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <InsightsPanel run={run} onAi={(ai) => setRun({ ...run, ai_insights: ai })} />
        <div className="px-card space-y-3 p-5 text-sm text-slate-600" data-testid="anomaly-method">
          <h3 className="font-semibold text-[#203959]">Method</h3>
          <RunMeta s={s} />
          <p><span className="text-[#203959]">Features:</span> {s.features.join(", ")}{s.categorical_features.length ? ` + encoded ${s.categorical_features.join(", ")}` : ""}</p>
          <p><span className="text-[#203959]">Missing values:</span> {s.missing_strategy}</p>
          {s.sampling_note && <p className="text-amber-700">{s.sampling_note}</p>}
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
  const navigate = useNavigate();
  const runner = useRunner("anomaly", selected);
  if (loading) return <Loading />;
  if (!datasets.length || !selected) return <div className="space-y-6"><PageHeader title="Anomaly Detection Results" /><NoDatasets /></div>;
  return (
    <div className="space-y-6 fade-up" data-testid="anomaly-page">
      <PageHeader title="Anomaly Detection Results" subtitle="Every record scored by your trained model. Flags mark unusual behaviour that requires human investigation."
        actions={<><DatasetPicker /><RunHistory testId="anomaly-run-history" runs={runner.runs} run={runner.run} onSelect={runner.select} />
          <Button data-testid="anomaly-train-new" variant="outline" className="border-[#CDEFE6] bg-white" onClick={() => navigate("/dashboard/models")}><BrainCircuit className="mr-2 h-4 w-4" />Train a model</Button></>} />
      <RunStatus run={runner.run} />
      {runner.loading ? <Loading /> : runner.error ? <ErrorState message={runner.error} onRetry={runner.reload} /> :
        runner.run?.status === "completed" ? <Results key={runner.run.id} run={runner.run} setRun={runner.setRun} /> :
          !runner.run && <EmptyState testId="anomaly-empty" icon={ScanSearch} title="No anomaly analysis yet" text="Pick an algorithm and train it on this dataset – results will appear here."
            action={<Button data-testid="anomaly-empty-train" className="bg-[#087D8C] hover:bg-[#066B78]" onClick={() => navigate("/dashboard/models")}>Go to Model Training</Button>} />}
    </div>
  );
}
