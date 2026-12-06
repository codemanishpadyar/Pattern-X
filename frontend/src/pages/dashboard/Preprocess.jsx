import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { Eye, Save, Wand2, ArrowRight, CheckCircle2, ShieldCheck, Hash, Tags, Type, Calendar, Download, FileSpreadsheet, Loader2, Table2, BrainCircuit, ChevronDown } from "lucide-react";
import { AnimatePresence } from "framer-motion";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApi, useFetch, errMsg, fmtNum, downloadBlob } from "@/lib/api";
import { ErrorState, Loading, PageHeader, Skeleton } from "@/components/common";
import InfoTip from "@/components/InfoTip";
import { DatasetPicker, useDatasets } from "./Layout";
import { NoDatasets } from "./Explorer";

const KIND_ICON = { numerical: Hash, categorical: Tags, text: Type, datetime: Calendar, empty: Type };

const OPTIONS = {
  numeric_missing: [["median", "Fill with median"], ["mean", "Fill with mean"], ["zero", "Fill with 0"], ["drop_rows", "Remove those rows"], ["keep", "Keep as missing"]],
  categorical_missing: [["constant", "Label as \"Missing\""], ["mode", "Most frequent value"], ["drop_rows", "Remove those rows"], ["keep", "Keep as missing"]],
  encoding: [["none", "No encoding"], ["onehot", "One-hot encoding"], ["label", "Label encoding"]],
  scaling: [["none", "No scaling"], ["standard", "Standardize (z-score: mean 0, std 1)"], ["minmax", "Normalize (min-max: 0 to 1)"], ["robust", "Robust scaling (median / IQR)"]],
};

function Choice({ label, term, value, onChange, field, hint }) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium text-[#203959]">{label} {term && <InfoTip term={term} />}</p>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger data-testid={`pre-${field}`} className="bg-[#F3FCFA]"><SelectValue /></SelectTrigger>
        <SelectContent className="bg-white">{OPTIONS[field].map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
      </Select>
      {hint && <p className="text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}

const blobError = async (e) => {
  const d = e?.response?.data;
  if (d instanceof Blob) { try { const j = JSON.parse(await d.text()); return typeof j.detail === "string" ? j.detail : "Download failed."; } catch { return "Download failed."; } }
  return errMsg(e);
};

export function DownloadButtons({ datasetId, compact = false }) {
  const api = useApi();
  const [busy, setBusy] = useState(null);
  const [done, setDone] = useState(null);
  const get = async (fmt) => {
    setBusy(fmt); setDone(null);
    try {
      await downloadBlob(api, `/datasets/${datasetId}/download?format=${fmt}`, `PatternX_Preprocessed_Dataset.${fmt}`);
      setDone(fmt);
      toast.success(`Processed dataset downloaded as ${fmt === "csv" ? "CSV" : "Excel"}.`);
    } catch (e) { toast.error(await blobError(e)); } finally { setBusy(null); }
  };
  const Btn = ({ fmt, icon: I, label }) => (
    <Button data-testid={`download-${fmt}-btn`} onClick={() => get(fmt)} disabled={!!busy} size={compact ? "sm" : "default"}
      className={fmt === "csv" ? "px-glow bg-[#087D8C] hover:bg-[#066B78]" : "border border-[#087D8C]/40 bg-white text-[#087D8C] hover:bg-[#DBFAF6]"}>
      {busy === fmt ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : done === fmt ? <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="mr-2"><CheckCircle2 className="h-4 w-4" /></motion.span> : <I className="mr-2 h-4 w-4" />}
      {busy === fmt ? "Preparing…" : label}
    </Button>
  );
  return <div className="flex flex-wrap gap-2"><Btn fmt="csv" icon={Download} label="Download CSV" /><Btn fmt="xlsx" icon={FileSpreadsheet} label="Download Excel" /></div>;
}

const PROC_STEPS = ["Reading dataset", "Applying selected operations", "Checking results", "Building comparison"];
function ProcessingBar({ mode }) {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => Math.min(x + 1, PROC_STEPS.length - 1)), 700); return () => clearInterval(t); }, []);
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="px-card p-5" data-testid="pre-progress" role="status">
      <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2 font-medium text-[#203959]"><Loader2 className="h-4 w-4 animate-spin text-[#087D8C]" />{mode === "apply" ? "Saving processed dataset…" : "Preprocessing your data…"}</span><span className="text-xs text-slate-500">{PROC_STEPS[i]}</span></div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#E1F4EF]"><motion.div className="h-full rounded-full bg-gradient-to-r from-[#087D8C] to-[#43BA98]" initial={{ width: "8%" }} animate={{ width: `${20 + i * 25}%` }} transition={{ duration: 0.6 }} /></div>
    </motion.div>
  );
}

function OriginalPreview({ id, ov }) {
  const [open, setOpen] = useState(true);
  const pv = useFetch(open ? `/datasets/${id}/preview?page=1&page_size=8` : null, [id, open]);
  const missing = ov.columns.reduce((a, c) => a + c.missing, 0);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="px-card" data-testid="pre-original">
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 p-5 text-left" data-testid="pre-original-toggle">
        <div><h3 className="flex items-center gap-2 font-semibold"><Table2 className="h-4 w-4 text-[#087D8C]" />Original dataset · {ov.dataset_name}</h3>
          <p className="mt-0.5 text-xs text-slate-500">{fmtNum(ov.rows, 0)} rows · {ov.columns.length} columns · {fmtNum(missing, 0)} missing cells · {fmtNum(ov.duplicate_rows, 0)} duplicate rows</p></div>
        <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </CollapsibleTrigger>
      <CollapsibleContent className="overflow-x-auto border-t border-[#E1F4EF] px-4 pb-4">
        {pv.loading || !pv.data ? <Skeleton className="mt-4 h-32" /> : pv.error ? <ErrorState message={pv.error} onRetry={pv.reload} /> : (
          <table className="mt-3 w-full min-w-[640px] text-left text-xs" data-testid="pre-original-table">
            <thead><tr>{pv.data.columns.slice(0, 40).map((c) => <th key={c.name} className="whitespace-nowrap border-b border-[#E1F4EF] px-2 py-2 font-medium text-slate-600">{c.name}<span className="ml-1 font-normal text-slate-400">· {c.type}</span></th>)}</tr></thead>
            <tbody>{pv.data.rows.map((r, i) => <tr key={i} className="border-b border-[#F1FCFA]">{pv.data.columns.slice(0, 40).map((c) => <td key={c.name} className="whitespace-nowrap px-2 py-1.5 font-mono text-[#203959]">{r[c.name] === null || r[c.name] === undefined ? <span className="rounded bg-amber-50 px-1 text-amber-700">missing</span> : typeof r[c.name] === "number" ? fmtNum(r[c.name], 4) : String(r[c.name]).slice(0, 30)}</td>)}</tr>)}</tbody>
          </table>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

function SuccessPanel({ ds, counts, onTrain, onExplore }) {
  return (
    <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.35 }} className="relative overflow-hidden rounded-2xl border border-[#43BA98]/60 bg-gradient-to-br from-white to-[#DBFAF6] p-6" data-testid="pre-success">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4">
          <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 15, delay: 0.1 }} className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#43BA98] text-white">
            <span className="px-pulse-ring absolute inset-0 rounded-full bg-[#43BA98]" /><CheckCircle2 className="relative h-6 w-6" />
          </motion.span>
          <div>
            <h3 className="font-display text-lg font-semibold">Preprocessing complete</h3>
            <p className="text-sm text-slate-600">Saved as <b className="text-[#203959]">{ds.dataset_name}</b> ({fmtNum(ds.row_count, 0)} rows · {ds.column_count} columns). Your original dataset is unchanged.</p>
            {counts && <p className="mt-1 text-xs text-slate-500">{counts.missing_handled} missing values handled · {counts.duplicates_removed} duplicates removed · {counts.columns_transformed} columns transformed</p>}
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:items-end">
          <DownloadButtons datasetId={ds.id} />
          <div className="flex gap-3 text-xs"><button onClick={onExplore} className="text-[#087D8C] hover:underline" data-testid="pre-view-processed">View processed data</button><button onClick={onTrain} className="flex items-center gap-1 text-[#087D8C] hover:underline" data-testid="pre-go-train"><BrainCircuit className="h-3 w-3" />Train a model</button></div>
        </div>
      </div>
    </motion.div>
  );
}

function Delta({ label, before, after }) {
  const changed = before !== after;
  return (
    <div className="rounded-xl border border-[#E1F4EF] bg-white p-4">
      <p className="text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-1 font-mono text-sm text-slate-500">{fmtNum(before)} <ArrowRight className="mx-1 inline h-3 w-3" /> <span className={`text-lg ${changed ? "text-[#087D8C]" : "text-[#203959]"}`}>{fmtNum(after)}</span></p>
    </div>
  );
}

function PreviewPanel({ data }) {
  const { before, after, counts = {} } = data.stats;
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4" data-testid="pre-preview">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="pre-counts">
        {[["Missing values handled", counts.missing_handled], ["Duplicates removed", counts.duplicates_removed], ["Columns transformed", counts.columns_transformed], ["Columns removed", counts.columns_removed]].map(([l, v]) => (
          <div key={l} className="rounded-xl bg-[#203959] p-4 text-white"><p className="text-[11px] uppercase tracking-wider text-[#AAE7D2]">{l}</p><p className="mt-1 font-mono text-2xl text-white">{fmtNum(v || 0, 0)}</p></div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Delta label="Rows" before={before.rows} after={after.rows} />
        <Delta label="Columns" before={before.columns} after={after.columns} />
        <Delta label="Missing cells" before={before.missing_cells} after={after.missing_cells} />
        <Delta label="Duplicate rows" before={before.duplicate_rows} after={after.duplicate_rows} />
      </div>
      <div className="px-card p-5">
        <h3 className="mb-3 font-semibold">What will change</h3>
        <ul className="space-y-2" data-testid="pre-steps">{data.steps.map((s) => <li key={s} className="flex gap-2 text-sm text-slate-700"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#43BA98]" />{s}</li>)}</ul>
      </div>
      <div className="px-card overflow-x-auto p-4">
        <p className="mb-3 text-xs text-slate-500">Processed data · first {data.rows.length} rows{data.total_columns > data.columns.length ? ` · showing ${data.columns.length} of ${data.total_columns} columns` : ""}</p>
        <table className="w-full min-w-[640px] text-left text-xs" data-testid="pre-preview-table">
          <thead><tr>{data.columns.map((c) => <th key={c} className="whitespace-nowrap border-b border-[#E1F4EF] px-2 py-2 font-medium text-slate-600">{c}</th>)}</tr></thead>
          <tbody>{data.rows.map((r, i) => <tr key={i} className="border-b border-[#F1FCFA]">{data.columns.map((c) => <td key={c} className="whitespace-nowrap px-2 py-1.5 font-mono text-[#203959]">{r[c] === null ? <span className="text-slate-400">—</span> : typeof r[c] === "number" ? fmtNum(r[c], 4) : String(r[c]).slice(0, 30)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </motion.div>
  );
}

export default function Preprocess() {
  const { datasets, selected, setSelected, refresh, loading } = useDatasets();
  const api = useApi();
  const navigate = useNavigate();
  const ov = useFetch(selected ? `/datasets/${selected}/preprocess/overview` : null, [selected]);
  const [cfg, setCfg] = useState({ drop_duplicates: false, drop_empty_columns: false, fix_types: false, numeric_missing: "keep", categorical_missing: "keep", encoding: "none", scaling: "none" });
  const [applied, setApplied] = useState(null);
  const [cols, setCols] = useState([]);
  const [name, setName] = useState("");
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(null);
  const set = (k) => (v) => { setCfg((c) => ({ ...c, [k]: v })); setPreview(null); setApplied(null); };

  useEffect(() => { if (ov.data) { setCols(ov.data.columns.map((c) => c.name)); setPreview(null); setName(""); } }, [ov.data]);
  useEffect(() => { setApplied((a) => (a && a.ds.id !== selected ? null : a)); }, [selected]);
  const summary = useMemo(() => {
    const c = ov.data?.columns || [];
    return { num: c.filter((x) => x.kind === "numerical").length, cat: c.filter((x) => x.kind === "categorical").length,
      missing: c.reduce((a, x) => a + x.missing, 0), other: c.filter((x) => !["numerical", "categorical"].includes(x.kind)).length };
  }, [ov.data]);

  if (loading) return <Loading />;
  if (!datasets.length || !selected) return <div className="space-y-6"><PageHeader title="Data Preprocessing" /><NoDatasets /></div>;
  const body = () => ({ ...cfg, features: cols.length === ov.data.columns.length ? null : cols });
  const doPreview = async () => {
    if (!cols.length) return toast.error("Select at least one column.");
    setBusy("preview");
    try { const { data } = await api.post(`/datasets/${selected}/preprocess/preview`, body()); setPreview(data); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); }
  };
  const apply = async () => {
    setBusy("apply");
    try {
      const { data } = await api.post(`/datasets/${selected}/preprocess/apply`, { ...body(), name: name.trim() || null });
      toast.success(`Saved "${data.dataset_name}". Your original dataset is unchanged.`);
      setApplied({ ds: data, counts: preview?.stats?.counts });
      await refresh(); setSelected(data.id); setPreview(null);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); }
  };
  const toggle = (n) => { setCols((c) => (c.includes(n) ? c.filter((x) => x !== n) : [...c, n])); setPreview(null); };

  return (
    <div className="space-y-6 fade-up" data-testid="preprocess-page">
      <PageHeader title="Data Preprocessing" subtitle="Clean and transform your data, preview every change, then save it as a new dataset. The original upload is always kept untouched."
        actions={<DatasetPicker />} />
      {!ov.error && (ov.loading || !ov.data) ? <div className="grid gap-4 lg:grid-cols-3"><Skeleton className="h-64" /><Skeleton className="h-64 lg:col-span-2" /></div> : ov.error ? <ErrorState message={ov.error} onRetry={ov.reload} /> : (
        <>
          {ov.data.parent_dataset_id && (
            <div className="flex items-start gap-3 rounded-xl border border-[#43BA98]/60 bg-[#AAE7D2]/30 p-4 text-sm text-[#203959]" data-testid="pre-derived-note">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#23876B]" />
              <div className="flex-1">This dataset is a preprocessed copy. Applied steps: {(ov.data.preprocessing?.steps || []).join(" ")}</div>
              {!applied && <DownloadButtons datasetId={ov.data.dataset_id} compact />}
            </div>
          )}
          <AnimatePresence>{applied && applied.ds.id === selected && <SuccessPanel ds={applied.ds} counts={applied.counts} onTrain={() => navigate("/dashboard/models")} onExplore={() => navigate("/dashboard/explorer")} />}</AnimatePresence>
          <OriginalPreview id={selected} ov={ov.data} />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[["Numerical columns", summary.num], ["Categorical columns", summary.cat], ["Other (text / dates)", summary.other], ["Missing cells", summary.missing]].map(([l, v]) => (
              <div key={l} className="px-card p-4"><p className="text-[11px] uppercase tracking-wider text-slate-500">{l}</p><p className="mt-1 font-mono text-2xl text-[#203959]">{v.toLocaleString()}</p></div>
            ))}
          </div>
          <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
            <div className="px-card p-5" data-testid="pre-columns">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-semibold">1 · Keep columns <InfoTip text="Untick irrelevant columns (IDs, notes, free text) to remove them from the processed dataset." /></h3>
                <span className="flex gap-3 text-xs"><button className="text-[#087D8C] hover:underline" onClick={() => { setCols(ov.data.columns.map((c) => c.name)); setPreview(null); }} data-testid="pre-cols-all">All</button>
                  <button className="text-[#087D8C] hover:underline" onClick={() => { setCols(ov.data.columns.filter((c) => c.kind === "numerical").map((c) => c.name)); setPreview(null); }} data-testid="pre-cols-numeric">Numerical only</button></span>
              </div>
              <div className="max-h-[420px] space-y-1 overflow-y-auto pr-1">
                {ov.data.columns.map((c) => {
                  const I = KIND_ICON[c.kind] || Type;
                  return (
                    <label key={c.name} className="flex cursor-pointer items-center gap-3 rounded-lg p-2 hover:bg-[#F3FCFA]">
                      <Checkbox checked={cols.includes(c.name)} onCheckedChange={() => toggle(c.name)} data-testid={`pre-col-${c.name}`} />
                      <I className="h-3.5 w-3.5 shrink-0 text-[#087D8C]" />
                      <span className="min-w-0 flex-1 truncate text-sm text-[#203959]">{c.name}{c.is_label && <span className="ml-2 rounded bg-[#DBFAF6] px-1.5 text-[10px] text-[#087D8C]">label · never scaled</span>}</span>
                      <span className="text-[11px] text-slate-500">{c.kind}</span>
                      {c.missing > 0 && <span className="rounded-full bg-amber-50 px-2 text-[10px] text-amber-700">{c.missing.toLocaleString()} missing</span>}
                    </label>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-slate-500">{cols.length} of {ov.data.columns.length} columns kept</p>
            </div>
            <div className="px-card space-y-5 p-5" data-testid="pre-options">
              <h3 className="font-semibold">2 · Cleaning & transformation</h3>
              <div className="flex flex-col gap-3 rounded-xl border border-[#E1F4EF] p-4">
                <label className="flex items-center justify-between gap-3 text-sm text-[#203959]"><span>Remove duplicate rows <InfoTip term="duplicate" /><span className="block text-[11px] text-slate-500">{ov.data.duplicate_rows.toLocaleString()} duplicate row(s) found at upload</span></span><Switch checked={cfg.drop_duplicates} onCheckedChange={set("drop_duplicates")} data-testid="pre-drop-duplicates" /></label>
                <label className="flex items-center justify-between gap-3 text-sm text-[#203959]"><span>Fix inconsistent data types<span className="block text-[11px] text-slate-500">Turns text like "$1,200" into numbers and tidies " yes" / "Yes" variants</span></span><Switch checked={cfg.fix_types} onCheckedChange={set("fix_types")} data-testid="pre-fix-types" /></label>
                <label className="flex items-center justify-between gap-3 text-sm text-[#203959]"><span>Remove completely empty columns</span><Switch checked={cfg.drop_empty_columns} onCheckedChange={set("drop_empty_columns")} data-testid="pre-drop-empty" /></label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Choice label="Missing numbers" term="missing" field="numeric_missing" value={cfg.numeric_missing} onChange={set("numeric_missing")} hint="Median is robust to extreme values." />
                <Choice label="Missing categories" term="missing" field="categorical_missing" value={cfg.categorical_missing} onChange={set("categorical_missing")} />
                <Choice label="Encode categories" term="encoding" field="encoding" value={cfg.encoding} onChange={set("encoding")} hint={cfg.encoding === "onehot" ? "Columns with more than 30 categories are skipped." : cfg.encoding === "label" ? "Best for tree models like Isolation Forest." : "Models encode categories automatically during training."} />
                <Choice label="Scale numbers" term="scaling" field="scaling" value={cfg.scaling} onChange={set("scaling")} hint="Distance-based models (LOF, SVM, DBSCAN) are standardised automatically anyway." />
              </div>
              <div className="flex flex-wrap gap-3 border-t border-[#E1F4EF] pt-4">
                <Button data-testid="pre-preview-btn" variant="outline" className="border-[#087D8C]/40 bg-white text-[#087D8C] hover:bg-[#DBFAF6]" onClick={doPreview} disabled={!!busy}><Eye className="mr-2 h-4 w-4" />{busy === "preview" ? "Building preview…" : "Preview changes"}</Button>
              </div>
            </div>
          </div>
          {busy && <ProcessingBar key={busy} mode={busy} />}
          {preview && (
            <>
              <PreviewPanel data={preview} />
              <div className="px-card flex flex-col gap-3 p-5 sm:flex-row sm:items-end" data-testid="pre-apply">
                <label className="flex-1 space-y-1.5 text-sm text-[#203959]">New dataset name (optional)
                  <Input data-testid="pre-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder={`${ov.data.dataset_name} – preprocessed`} className="bg-[#F3FCFA]" />
                </label>
                <Button data-testid="pre-apply-btn" className="px-glow bg-[#087D8C] hover:bg-[#066B78]" onClick={apply} disabled={!!busy}>{busy === "apply" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}{busy === "apply" ? "Saving…" : "Save as new dataset"}</Button>
              </div>
            </>
          )}
          {!preview && !busy && !applied && (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-[#AAE7D2] bg-white/60 p-8 text-center">
              <Wand2 className="h-6 w-6 text-[#087D8C]" />
              <p className="text-sm text-slate-600">Choose options and click <b>Preview changes</b> to see the result before anything is saved.</p>
              <button className="text-xs text-[#087D8C] hover:underline" onClick={() => navigate("/dashboard/models")} data-testid="pre-skip">Skip – go straight to Model Training</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
