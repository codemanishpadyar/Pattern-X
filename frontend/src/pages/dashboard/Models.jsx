import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { BrainCircuit, CheckCircle2, ChevronRight, Loader2, ThumbsUp, ThumbsDown, Target, Settings2, ArrowRight, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Progress } from "@/components/ui/progress";
import { useFetch } from "@/lib/api";
import { ErrorState, Loading, PageHeader } from "@/components/common";
import { FeaturePicker, RunButton, RunHistory, useRunner, NumField, ChoiceField } from "@/components/analysis";
import { ALGO_INFO, TRAIN_STEPS } from "@/components/algorithms";
import InfoTip from "@/components/InfoTip";
import { ScheduleCard } from "./AnomalyExtras";
import { DatasetPicker, useDatasets } from "./Layout";
import { NoDatasets } from "./Explorer";

function AlgoCard({ a, active, onPick }) {
  return (
    <button type="button" role="radio" aria-checked={active} onClick={onPick} data-testid={`model-card-${a.key}`}
      className={`px-card px-lift group relative flex h-full flex-col p-5 text-left ${active ? "!border-[#087D8C] ring-2 ring-[#087D8C]/20" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${active ? "bg-[#087D8C] text-white" : "bg-[#DBFAF6] text-[#087D8C] group-hover:bg-[#AAE7D2]/60"}`}><BrainCircuit className="h-5 w-5 transition-transform group-hover:scale-110" /></span>
        <span className="rounded-full bg-[#AAE7D2]/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#23876B]">{a.badge}</span>
      </div>
      <p className="mt-4 font-display text-base font-semibold text-[#203959]">{a.name}</p>
      <p className="mt-1 text-sm text-slate-600">{a.simple}</p>
      <span className={`mt-auto pt-4 text-xs font-medium ${active ? "text-[#087D8C]" : "text-slate-500"}`}>{active ? "Selected" : "Select"}</span>
      {active && <CheckCircle2 className="absolute right-3 bottom-3 h-5 w-5 text-[#087D8C]" />}
    </button>
  );
}

function AlgoDetail({ a }) {
  const List = ({ icon: I, title, items, color }) => (
    <div>
      <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500"><I className={`h-3.5 w-3.5 ${color}`} />{title}</p>
      <ul className="space-y-1.5 text-sm text-slate-700">{items.map((x) => <li key={x} className="flex gap-2"><ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#43BA98]" />{x}</li>)}</ul>
    </div>
  );
  return (
    <motion.div key={a.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="px-card p-6" data-testid="model-detail">
      <h3 className="font-display text-lg font-semibold">How {a.name} works</h3>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-700">{a.principle}</p>
      <div className="mt-5 grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <List icon={Target} title="Good for" items={a.useCases} color="text-[#087D8C]" />
        <List icon={Settings2} title="Key parameters" items={a.params} color="text-[#203959]" />
        <List icon={ThumbsUp} title="Advantages" items={a.pros} color="text-[#23876B]" />
        <List icon={ThumbsDown} title="Limitations" items={a.cons} color="text-amber-600" />
      </div>
    </motion.div>
  );
}

function TrainingProgress({ run }) {
  const p = run.progress || 5;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="px-card p-6" data-testid="training-progress">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-semibold text-[#203959]"><Loader2 className="h-4 w-4 animate-spin text-[#087D8C]" />Training {run.algorithm}…</p>
        <span className="font-mono text-sm text-[#087D8C]">{p}%</span>
      </div>
      <Progress value={p} className="mt-4 h-2" />
      <ol className="mt-5 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {TRAIN_STEPS.map(([label, at], i) => {
          const next = TRAIN_STEPS[i + 1]?.[1] ?? 101;
          const done = p >= next, current = p >= at && p < next;
          return (
            <li key={label} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${done ? "border-[#43BA98]/60 bg-[#AAE7D2]/30 text-[#23876B]" : current ? "border-[#087D8C]/50 bg-[#DBFAF6] text-[#087D8C]" : "border-[#E1F4EF] text-slate-400"}`}>
              {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : current ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Circle className="h-3.5 w-3.5" />}{label}
            </li>
          );
        })}
      </ol>
      <p className="mt-4 text-xs text-slate-500">You can leave this page – training continues in the background.</p>
    </motion.div>
  );
}

function TrainingSummary({ run }) {
  const navigate = useNavigate();
  const s = run.summary;
  const items = [["Algorithm", s.algorithm_name], ["Records analysed", s.total_records.toLocaleString()], ["Normal", s.normal.toLocaleString()],
    ["Anomalies", s.anomalies.toLocaleString()], ["Anomaly %", `${s.anomaly_pct}%`], ["Training time", `${s.execution_seconds ?? "—"}s`]];
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="px-card overflow-hidden" data-testid="training-summary">
      <div className="flex flex-col gap-3 border-b border-[#E1F4EF] bg-[#F3FCFA] p-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2 font-semibold text-[#203959]"><CheckCircle2 className="h-5 w-5 text-[#43BA98]" />Training complete</p>
        <Button data-testid="view-results-btn" className="px-glow bg-[#087D8C] hover:bg-[#066B78]" onClick={() => navigate("/dashboard/anomaly")}>View full results<ArrowRight className="ml-2 h-4 w-4" /></Button>
      </div>
      <dl className="grid grid-cols-2 gap-px bg-[#E1F4EF] sm:grid-cols-3 lg:grid-cols-6">
        {items.map(([k, v]) => <div key={k} className="bg-white p-4"><dt className="text-[11px] uppercase tracking-wider text-slate-500">{k}</dt><dd className="mt-1 font-mono text-lg text-[#203959]" data-testid={`training-${k.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{v}</dd></div>)}
      </dl>
      <p className="p-4 text-xs text-slate-500">Anomalies are unusual observations that require further investigation – not confirmed errors or fraud.</p>
    </motion.div>
  );
}

export default function Models() {
  const { datasets, selected, loading } = useDatasets();
  const me = useFetch("/auth/me");
  const [features, setFeatures] = useState([]);
  const [contamination, setContamination] = useState(0.05);
  const [algo, setAlgo] = useState("iforest");
  const [prm, setPrm] = useState({ n_estimators: 200, n_neighbors: 20, kernel: "rbf", gamma: "scale", eps: null, min_samples: null });
  const setP = (k) => (v) => setPrm((x) => ({ ...x, [k]: v }));
  useEffect(() => { if (me.data) setContamination(me.data.settings.default_contamination); }, [me.data]);
  const runner = useRunner("anomaly", selected);
  if (loading) return <Loading />;
  if (!datasets.length || !selected) return <div className="space-y-6"><PageHeader title="Model Selection & Training" /><NoDatasets /></div>;
  const info = ALGO_INFO.find((a) => a.key === algo);
  const run = runner.run;
  const active = run && ["queued", "running"].includes(run.status);
  const train = () => runner.start("/analysis/anomaly-detection", {
    dataset_id: selected, features, contamination, algorithm: algo, kernel: prm.kernel, gamma: prm.gamma,
    n_estimators: prm.n_estimators || 200, n_neighbors: prm.n_neighbors || 20, eps: prm.eps || null, min_samples: prm.min_samples || null,
  });
  return (
    <div className="space-y-6 fade-up" data-testid="models-page">
      <PageHeader title="Model Selection & Training" subtitle="Choose an unsupervised algorithm, tune it, and train it on your dataset. No labels are needed – the model learns what 'normal' looks like."
        actions={<><DatasetPicker /><RunHistory testId="models-run-history" runs={runner.runs} run={run} onSelect={runner.select} /></>} />
      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">1 · Choose an algorithm</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" role="radiogroup" aria-label="Algorithm">
          {ALGO_INFO.map((a) => <AlgoCard key={a.key} a={a} active={algo === a.key} onPick={() => setAlgo(a.key)} />)}
        </div>
      </section>
      <AnimatePresence mode="wait"><AlgoDetail a={info} /></AnimatePresence>
      <section className="px-card grid gap-6 p-6 lg:grid-cols-[1.5fr_1fr]" data-testid="model-config">
        <div>
          <h3 className="mb-1 font-semibold text-[#203959]">2 · Features <InfoTip term="feature" /></h3>
          <p className="mb-3 text-xs text-slate-500">Columns the model learns from. ID-like and free-text columns are excluded automatically.</p>
          <FeaturePicker key={selected} datasetId={selected} value={features} onChange={setFeatures} />
        </div>
        <div className="flex flex-col">
          <h3 className="mb-1 font-semibold text-[#203959]">3 · Parameters</h3>
          {algo !== "dbscan_anom" ? (
            <>
              <p className="text-sm text-slate-600">Sensitivity <InfoTip term="sensitivity" />: <span className="font-mono text-[#203959]" data-testid="contamination-value">{(contamination * 100).toFixed(1)}%</span></p>
              <Slider data-testid="contamination-slider" className="my-5" min={0.005} max={0.25} step={0.005} value={[contamination]} onValueChange={([v]) => setContamination(v)} aria-label="Expected anomaly share" />
              <p className="mb-4 text-xs text-slate-500">Records just below the threshold (up to twice this share) are marked "Requires Investigation".{algo === "ocsvm" && " For One-Class SVM this is the 'nu' parameter."}</p>
            </>
          ) : <p className="mb-4 text-xs text-slate-500">DBSCAN decides the anomaly share itself: records outside every dense group become anomalies.</p>}
          <div className="grid grid-cols-2 gap-3">
            {algo === "iforest" && <NumField testId="param-n-estimators" label="Number of trees" value={prm.n_estimators} onChange={setP("n_estimators")} min={50} max={500} hint="50–500 · more = steadier" />}
            {algo === "lof" && <NumField testId="param-n-neighbors" label="Neighbours" value={prm.n_neighbors} onChange={setP("n_neighbors")} min={5} max={100} hint="5–100 · local area size" />}
            {algo === "ocsvm" && <><ChoiceField testId="param-kernel" label="Kernel" value={prm.kernel} onChange={setP("kernel")} options={[["rbf", "rbf (curved)"], ["linear", "linear"], ["poly", "poly"], ["sigmoid", "sigmoid"]]} />
              <ChoiceField testId="param-gamma" label="Gamma" value={prm.gamma} onChange={setP("gamma")} options={[["scale", "scale"], ["auto", "auto"]]} /></>}
            {algo === "dbscan_anom" && <><NumField testId="param-eps" label="eps (neighbourhood)" value={prm.eps} onChange={setP("eps")} min={0.01} max={50} step={0.05} placeholder="auto" hint="Leave empty for auto" />
              <NumField testId="param-min-samples" label="min_samples" value={prm.min_samples} onChange={setP("min_samples")} min={2} max={200} placeholder="auto" hint="Records per dense area" /></>}
          </div>
          <div className="mt-auto pt-6">
            <RunButton testId="train-model-btn" busy={runner.starting || active} disabled={!features.length} label={active ? "Training…" : `Train ${info.name}`} onClick={train} />
            {!features.length && <p className="mt-2 text-xs text-amber-700">Select at least one feature to train.</p>}
          </div>
        </div>
      </section>
      {runner.loading ? <Loading label="Loading previous runs…" /> : runner.error ? <ErrorState message={runner.error} onRetry={runner.reload} /> : run && (
        active ? <TrainingProgress run={run} /> :
          run.status === "failed" ? <div data-testid="run-failed" role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-700">Training failed: {run.error}</div> :
            run.status === "completed" && <TrainingSummary run={run} />
      )}
      <ScheduleCard datasetId={selected} algorithm={algo} contamination={contamination} />
    </div>
  );
}
