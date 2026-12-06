import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2, Play, Sparkles, Info, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useApi, useFetch, errMsg, fmtDate } from "@/lib/api";
import { ErrorState, Loading } from "@/components/common";

export function useRunner(kind, datasetId) {
  const api = useApi();
  const [runs, setRuns] = useState([]);
  const [run, setRun] = useState(null);
  const [state, setState] = useState({ loading: true, error: null, starting: false });
  const timer = useRef(null);

  const fetchRun = useCallback(async (id) => {
    const { data } = await api.get(`/analysis/${id}`);
    setRun(data);
    return data;
  }, [api]);

  const poll = useCallback((id) => {
    clearTimeout(timer.current);
    const tick = async () => {
      try {
        const r = await fetchRun(id);
        if (r.status === "queued" || r.status === "running") timer.current = setTimeout(tick, 1500);
        else {
          setRuns((rs) => (rs.some((x) => x.id === r.id) ? rs.map((x) => (x.id === r.id ? { ...x, status: r.status } : x)) : [r, ...rs]));
          if (r.status === "completed") toast.success(`${r.algorithm} finished on "${r.dataset_name}".`);
          else toast.error(r.error || "Analysis failed.");
          loadList(false);
        }
      } catch (e) {
        timer.current = setTimeout(tick, 4000);
      }
    };
    tick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchRun]);

  const loadList = useCallback(async (pick = true) => {
    if (!datasetId) return;
    try {
      const { data } = await api.get(`/analysis?dataset_id=${datasetId}&analysis_type=${kind}`);
      setRuns(data);
      if (pick) {
        const active = data.find((r) => r.status === "queued" || r.status === "running");
        const target = active || data.find((r) => r.status === "completed") || data[0];
        if (target) { await fetchRun(target.id); if (active) poll(active.id); } else setRun(null);
      }
      setState((s) => ({ ...s, loading: false, error: null }));
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: errMsg(e) }));
    }
  }, [api, datasetId, kind, fetchRun, poll]);

  useEffect(() => { setRun(null); setState({ loading: true, error: null, starting: false }); loadList(); return () => clearTimeout(timer.current); }, [loadList]);

  const start = async (path, body) => {
    setState((s) => ({ ...s, starting: true }));
    try {
      const { data } = await api.post(path, body);
      setRun(data);
      toast.info("Analysis started – you can keep working while it runs.");
      poll(data.id);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setState((s) => ({ ...s, starting: false }));
    }
  };
  const select = async (id) => { try { const r = await fetchRun(id); if (r.status === "running" || r.status === "queued") poll(id); } catch (e) { toast.error(errMsg(e)); } };
  return { runs, run, ...state, start, select, reload: () => loadList(true), setRun };
}

export function FeaturePicker({ datasetId, value, onChange }) {
  const f = useFetch(`/datasets/${datasetId}/features`);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (f.data) onChange(f.data.features.filter((x) => x.default).map((x) => x.name)); }, [f.data]);
  if (f.loading) return <Loading label="Detecting usable features…" />;
  if (f.error) return <ErrorState message={f.error} onRetry={f.reload} />;
  const toggle = (n) => onChange(value.includes(n) ? value.filter((x) => x !== n) : [...value, n]);
  return (
    <div data-testid="feature-picker">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>{value.length} feature(s) selected</span>
        <span className="flex gap-3">
          <button className="text-[#087D8C] hover:underline" data-testid="features-default" onClick={() => onChange(f.data.features.filter((x) => x.default).map((x) => x.name))}>Recommended</button>
          <button className="text-[#087D8C] hover:underline" data-testid="features-all" onClick={() => onChange(f.data.features.filter((x) => x.eligible).map((x) => x.name))}>All eligible</button>
        </span>
      </div>
      <div className="grid max-h-60 gap-1 overflow-y-auto rounded-lg border border-[#E1F4EF] bg-white/60 p-2 sm:grid-cols-2">
        {f.data.features.map((x) => (
          <label key={x.name} title={x.reason} className={`flex items-start gap-2 rounded-md p-2 text-sm ${x.eligible ? "cursor-pointer hover:bg-[#EAF9F5]" : "opacity-50"}`}>
            <Checkbox data-testid={`feature-${x.name}`} disabled={!x.eligible} checked={value.includes(x.name)} onCheckedChange={() => toggle(x.name)} className="mt-0.5" />
            <span className="min-w-0"><span className="block truncate text-[#203959]">{x.name}</span><span className="block truncate text-[11px] text-slate-500">{x.reason}</span></span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function RunHistory({ runs, run, onSelect, testId }) {
  if (runs.length < 2) return null;
  return (
    <Select value={runs.some((r) => r.id === run?.id) ? run.id : undefined} onValueChange={onSelect}>
      <SelectTrigger data-testid={testId} className="w-full border-[#CDEFE6] bg-white sm:w-64"><SelectValue placeholder="Previous runs" /></SelectTrigger>
      <SelectContent className="bg-white">{runs.map((r) => <SelectItem key={r.id} value={r.id}>{r.algorithm} · {fmtDate(r.started_at)} · {r.status}</SelectItem>)}</SelectContent>
    </Select>
  );
}

export function RunStatus({ run }) {
  if (!run || run.status === "completed") return null;
  if (run.status === "failed") return <div data-testid="run-failed" role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-700">Analysis failed: {run.error}</div>;
  return (
    <div data-testid="run-progress" className="px-card flex flex-col gap-3 p-5">
      <div className="flex items-center gap-2 text-sm text-slate-700"><Loader2 className="h-4 w-4 animate-spin text-[#087D8C]" />{run.algorithm} is {run.status}…</div>
      <Progress value={run.progress || 10} className="h-2" />
    </div>
  );
}

export const RunButton = ({ onClick, busy, disabled, testId, label }) => (
  <Button data-testid={testId} onClick={onClick} disabled={busy || disabled} className="bg-[#087D8C] hover:bg-[#066B78]">
    {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}{label}
  </Button>
);

export function InsightsPanel({ run, onAi }) {
  const api = useApi();
  const me = useFetch("/auth/me");
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const generate = async () => {
    setAsk(false); setBusy(true);
    try { const { data } = await api.post(`/analysis/${run.id}/ai-insights`, { consent: true }); onAi(data); toast.success("AI explanation generated."); }
    catch (e) { toast.error(errMsg(e)); }
    finally { setBusy(false); }
  };
  const click = () => (me.data?.settings?.ai_insights_consent ? generate() : setAsk(true));
  return (
    <div className="px-card p-5" data-testid="insights-panel">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-semibold text-[#203959]"><ShieldCheck className="h-4 w-4 text-[#23876B]" />Statistical insights</h3>
        <span className="rounded-full border border-[#43BA98]/60 px-2 py-0.5 text-[10px] uppercase tracking-wider text-[#23876B]">Verified from results</span>
      </div>
      <ul className="space-y-2.5 text-sm text-slate-700">{run.summary.insights.map((t) => <li key={t} className="border-l-2 border-[#087D8C] pl-3">{t}</li>)}</ul>
      <div className="mt-5 border-t border-[#E1F4EF] pt-4">
        {run.ai_insights ? (
          <div data-testid="ai-insights">
            <div className="mb-2 flex items-center gap-2"><Sparkles className="h-4 w-4 text-indigo-600" /><span className="text-sm font-medium text-[#203959]">AI-generated explanation</span>
              <span className="rounded-full border border-indigo-300 px-2 py-0.5 text-[10px] uppercase tracking-wider text-indigo-600">AI · {run.ai_insights.model}</span></div>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">{run.ai_insights.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
            <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-500"><Info className="h-3 w-3" />AI wording may be imperfect – rely on the verified statistics above.</p>
          </div>
        ) : (
          <Button data-testid="ai-insights-btn" variant="outline" size="sm" className="border-indigo-300 bg-transparent text-indigo-600 hover:bg-indigo-50" disabled={busy} onClick={click}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}Explain with AI (optional)
          </Button>
        )}
      </div>
      <AlertDialog open={ask} onOpenChange={setAsk}>
        <AlertDialogContent className="border-[#CDEFE6] bg-white" data-testid="ai-consent-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Send summary to an AI service?</AlertDialogTitle>
            <AlertDialogDescription>Only aggregated numbers (counts, feature names, average deviations, cluster sizes) are sent to an external AI model to write a plain-language explanation. No raw records leave PatternX.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="ai-consent-cancel">Cancel</AlertDialogCancel>
            <AlertDialogAction data-testid="ai-consent-accept" className="bg-[#203959] hover:bg-[#1a2f4a]" onClick={generate}>I agree, generate</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export const ANOMALY_ALGOS = [
  ["iforest", "Isolation Forest", "Isolates records with random splits. Fast, works well on many features."],
  ["lof", "Local Outlier Factor", "Compares each record's local density with its neighbours. Good for clustered data."],
  ["ocsvm", "One-Class SVM", "Learns a boundary around normal data. Good for smooth, moderate-size datasets."],
  ["dbscan_anom", "DBSCAN", "Records outside every dense group are anomalies. No anomaly share to guess."],
];
export const CLUSTER_ALGOS = [
  ["kmeans", "K-Means", "Spherical groups of similar size. Fast and easy to interpret."],
  ["dbscan", "DBSCAN", "Finds dense groups of any shape and marks sparse records as noise."],
  ["gmm", "Gaussian Mixture", "Soft, overlapping groups with membership probabilities."],
];

export function AlgorithmPicker({ options, value, onChange, testPrefix }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Algorithm">
      {options.map(([k, name, desc]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} data-testid={`${testPrefix}-algo-${k}`} onClick={() => onChange(k)}
          className={`rounded-lg border p-3 text-left transition-colors ${value === k ? "border-[#087D8C] bg-[#087D8C]/10" : "border-[#CDEFE6] hover:border-[#43BA98]"}`}>
          <p className="text-sm font-semibold text-[#203959]">{name}</p>
          <p className="mt-1 text-xs text-slate-600">{desc}</p>
        </button>
      ))}
    </div>
  );
}

export const NumField = ({ label, value, onChange, min, max, step = 1, testId, placeholder, hint }) => (
  <label className="grid gap-1 text-xs text-slate-600">{label}
    <input data-testid={testId} type="number" min={min} max={max} step={step} value={value ?? ""} placeholder={placeholder}
      onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
      className="h-9 rounded-md border border-[#CDEFE6] bg-[#F1FCFA] px-3 font-mono text-sm text-[#203959]" />
    {hint && <span className="text-[11px] text-slate-500">{hint}</span>}
  </label>
);

export const ChoiceField = ({ label, value, onChange, options, testId }) => (
  <label className="grid gap-1 text-xs text-slate-600">{label}
    <Select value={value || "auto"} onValueChange={(v) => onChange(v === "auto" ? null : v)}>
      <SelectTrigger data-testid={testId} className="h-9 bg-[#F1FCFA]"><SelectValue /></SelectTrigger>
      <SelectContent className="bg-white">{options.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
    </Select>
  </label>
);

export function RunMeta({ s }) {
  return (
    <div className="space-y-3" data-testid="run-meta">
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full border border-[#087D8C]/40 px-2.5 py-0.5 text-[#087D8C]">{s.algorithm_name || "Isolation Forest"}</span>
        {s.execution_seconds != null && <span className="rounded-full border border-[#CDEFE6] px-2.5 py-0.5 font-mono text-slate-700" data-testid="run-exec-time">{s.execution_seconds}s execution</span>}
        {s.stability && <span className="rounded-full border border-[#43BA98]/60 px-2.5 py-0.5 text-[#23876B]" data-testid="run-stability">stability {s.stability.score} · {s.stability.interpretation}</span>}
      </div>
      {s.stability && <p className="text-xs text-slate-500">{s.stability.method}. {s.label_evaluation?.length ? "Shown alongside the label metrics as a robustness check." : "Used instead of accuracy because no verified labels exist."}</p>}
      {(s.suitability_notes || []).map((n) => <p key={n} className="flex gap-2 text-xs text-amber-700"><Info className="mt-0.5 h-3 w-3 shrink-0" />{n}</p>)}
    </div>
  );
}
