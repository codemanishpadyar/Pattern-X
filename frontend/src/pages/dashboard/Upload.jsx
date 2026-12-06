import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { UploadCloud, FileSpreadsheet, Trash2, Loader2, Sparkles, CheckCircle2, AlertTriangle, ScanSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useApi, useFetch, errMsg, fmtBytes, fmtDate } from "@/lib/api";
import { EmptyState, ErrorState, Loading, PageHeader } from "@/components/common";
import { useDatasets } from "./Layout";

const MAX_MB = 50;

export const QualityPanel = ({ q, testId = "quality-panel" }) => (
  <div data-testid={testId} className="px-card p-5">
    <div className="flex items-center justify-between">
      <h3 className="font-semibold text-white">Data quality summary</h3>
      <span className={`font-mono text-2xl ${q.quality_score >= 85 ? "text-emerald-300" : q.quality_score >= 65 ? "text-amber-300" : "text-rose-300"}`} data-testid={`${testId}-score`}>{q.quality_score}<span className="text-sm text-slate-500">/100</span></span>
    </div>
    <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
      {[["Missing values", `${q.total_missing.toLocaleString()} (${q.missing_pct}%)`], ["Duplicate rows", q.duplicate_rows.toLocaleString()], ["Empty columns", q.empty_columns.length], ["Invalid values", q.invalid_values.reduce((a, b) => a + b.count, 0).toLocaleString()]].map(([l, v]) => (
        <div key={l} className="rounded-lg border border-[#16223b] bg-[#050b14]/60 p-3"><p className="text-xs text-slate-500">{l}</p><p className="font-mono text-white">{v}</p></div>
      ))}
    </div>
    <ul className="mt-4 space-y-1.5 text-sm text-slate-300">
      {q.issues.map((i) => <li key={i} className="flex gap-2">{i.startsWith("No data quality") ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" /> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />}{i}</li>)}
    </ul>
  </div>
);

function PreviewTable({ datasetId }) {
  const p = useFetch(`/datasets/${datasetId}/preview?page_size=10`);
  if (p.loading) return <Loading label="Loading preview…" />;
  if (p.error) return <ErrorState message={p.error} onRetry={p.reload} />;
  return (
    <div className="px-card overflow-x-auto p-4" data-testid="upload-preview-table">
      <h3 className="mb-3 font-semibold text-white">Preview (first 10 rows)</h3>
      <table className="w-full text-left text-xs">
        <thead><tr>{p.data.columns.map((c) => <th key={c.name} className="whitespace-nowrap border-b border-[#1e2f52] px-2 py-2 text-slate-400">{c.name}<span className="ml-1 text-[10px] text-slate-600">{c.type}</span></th>)}</tr></thead>
        <tbody>{p.data.rows.map((r) => <tr key={r.__row} className="border-b border-[#16223b]">{p.data.columns.map((c) => <td key={c.name} className="max-w-[200px] truncate whitespace-nowrap px-2 py-1.5 font-mono text-slate-200">{r[c.name] === null ? <span className="text-slate-600">null</span> : String(r[c.name])}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export default function Upload() {
  const api = useApi();
  const navigate = useNavigate();
  const { datasets, refresh, setSelected, loading, error } = useDatasets();
  const samples = useFetch("/datasets/samples");
  const input = useRef(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [failure, setFailure] = useState(null);
  const [importing, setImporting] = useState(null);
  const [toDelete, setToDelete] = useState(null);

  const done = (data) => { setResult(data); setSelected(data.id); refresh(); toast.success(`"${data.dataset_name}" uploaded – ${data.row_count.toLocaleString()} rows ready.`); };

  const upload = async (file) => {
    setFailure(null); setResult(null);
    if (!file) return;
    const ext = file.name.split(".").pop().toLowerCase();
    if (!["csv", "xlsx"].includes(ext)) return setFailure("Unsupported file type. Please choose a .csv or .xlsx file.");
    if (file.size > MAX_MB * 1048576) return setFailure(`This file is ${fmtBytes(file.size)}; the limit is ${MAX_MB} MB.`);
    if (file.size === 0) return setFailure("This file is empty.");
    const fd = new FormData();
    fd.append("file", file);
    setProgress(0);
    try {
      const { data } = await api.post("/datasets/upload", fd, { onUploadProgress: (e) => setProgress(Math.round((e.loaded / (e.total || file.size)) * 95)) });
      setProgress(100);
      done(data);
    } catch (e) {
      setFailure(errMsg(e));
      toast.error("Upload failed");
    } finally {
      setTimeout(() => setProgress(null), 600);
      if (input.current) input.current.value = "";
    }
  };

  const importSample = async (key) => {
    setImporting(key); setFailure(null);
    try { const { data } = await api.post("/datasets/samples/import", { key }); done(data); }
    catch (e) { toast.error(errMsg(e)); }
    finally { setImporting(null); }
  };

  const remove = async () => {
    const d = toDelete; setToDelete(null);
    try { await api.delete(`/datasets/${d.id}`); toast.success(`Deleted "${d.dataset_name}" and its analyses.`); if (result?.id === d.id) setResult(null); refresh(); }
    catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="space-y-6 fade-up" data-testid="upload-page">
      <PageHeader title="Upload Dataset" subtitle={`CSV or Excel (.xlsx), up to ${MAX_MB} MB. Files are validated, profiled and stored privately in your account – they are never executed.`} />
      <div
        data-testid="upload-dropzone" role="button" tabIndex={0} aria-label="Upload a dataset file"
        onClick={() => input.current?.click()} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files[0]); }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-10 text-center transition-colors sm:p-14 ${drag ? "border-sky-400 bg-sky-950/30" : "border-[#1e2f52] bg-[#0a1324] hover:border-[#2d4474]"}`}>
        <UploadCloud className="h-10 w-10 text-sky-400" />
        <p className="text-base font-semibold text-white">Drag & drop your file here</p>
        <p className="text-sm text-slate-400">or <span className="text-sky-400 underline">browse your computer</span></p>
        <input ref={input} type="file" accept=".csv,.xlsx" className="hidden" data-testid="upload-file-input" onChange={(e) => upload(e.target.files[0])} />
        {progress !== null && (
          <div className="mt-2 w-full max-w-sm" data-testid="upload-progress">
            <Progress value={progress} className="h-2" />
            <p className="mt-2 text-xs text-slate-400">{progress < 95 ? `Uploading… ${progress}%` : "Validating and profiling…"}</p>
          </div>
        )}
      </div>
      {failure && <div data-testid="upload-error" role="alert" className="flex gap-3 rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200"><AlertTriangle className="h-5 w-5 shrink-0" />{failure}</div>}

      {result && (
        <div className="space-y-4" data-testid="upload-result">
          <div className="px-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-400" />
              <div>
                <p className="font-semibold text-white" data-testid="upload-result-name">{result.dataset_name}</p>
                <p className="font-mono text-xs text-slate-400" data-testid="upload-result-meta">{fmtBytes(result.size_bytes)} · {result.row_count.toLocaleString()} rows · {result.column_count} columns · {result.file_type.toUpperCase()}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="border-[#1e2f52] bg-transparent" onClick={() => navigate("/dashboard/explorer")} data-testid="upload-go-explore">Explore data</Button>
              <Button className="bg-blue-600 hover:bg-blue-700" onClick={() => navigate("/dashboard/anomaly")} data-testid="upload-go-analyse"><ScanSearch className="mr-2 h-4 w-4" />Analyse</Button>
            </div>
          </div>
          <QualityPanel q={result.quality} />
          <PreviewTable datasetId={result.id} />
        </div>
      )}

      <div className="px-card p-5" data-testid="sample-datasets">
        <h3 className="flex items-center gap-2 font-semibold text-white"><Sparkles className="h-4 w-4 text-amber-300" />Ready-to-use sample datasets</h3>
        <p className="mt-1 text-sm text-slate-400">Curated extracts from public datasets. They're imported into your account and clearly labelled as samples.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {(samples.data || []).map((s) => (
            <div key={s.key} className="flex flex-col rounded-lg border border-[#16223b] bg-[#050b14]/60 p-4">
              <p className="text-sm font-medium text-white">{s.name}</p>
              <p className="mt-1 flex-1 text-xs text-slate-400">{s.description}</p>
              <Button size="sm" variant="outline" className="mt-3 border-[#1e2f52] bg-transparent" disabled={!!importing} onClick={() => importSample(s.key)} data-testid={`import-sample-${s.key}`}>
                {importing === s.key ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Import sample
              </Button>
            </div>
          ))}
        </div>
      </div>

      <div className="px-card p-5" data-testid="datasets-list">
        <h3 className="mb-4 font-semibold text-white">Your datasets</h3>
        {loading ? <Loading /> : error ? <ErrorState message={error} onRetry={refresh} /> : datasets.length === 0 ? (
          <EmptyState icon={FileSpreadsheet} title="No datasets yet" text="Upload a file above or import a sample to get started." />
        ) : (
          <ul className="divide-y divide-[#16223b]">
            {datasets.map((d) => (
              <li key={d.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between" data-testid={`dataset-row-${d.id}`}>
                <div className="min-w-0">
                  <p className="truncate text-sm text-white">{d.dataset_name} {d.is_sample && <span className="ml-2 rounded border border-sky-500/40 px-1.5 text-[10px] text-sky-300">SAMPLE</span>}</p>
                  <p className="font-mono text-xs text-slate-500">{fmtBytes(d.size_bytes)} · {d.row_count.toLocaleString()} rows · {d.column_count} cols · quality {d.quality_score} · {fmtDate(d.created_at)}</p>
                </div>
                <Button size="sm" variant="ghost" className="self-start text-rose-300 hover:bg-rose-950/40 hover:text-rose-200 sm:self-auto" onClick={() => setToDelete(d)} data-testid={`delete-dataset-${d.id}`}>
                  <Trash2 className="mr-1 h-4 w-4" />Delete
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent className="border-[#1e2f52] bg-[#0a1324]" data-testid="delete-dataset-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this dataset?</AlertDialogTitle>
            <AlertDialogDescription>"{toDelete?.dataset_name}" and all of its analyses and reports will be removed from your account. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="delete-dataset-cancel">Cancel</AlertDialogCancel>
            <AlertDialogAction data-testid="delete-dataset-confirm" className="bg-rose-600 hover:bg-rose-700" onClick={remove}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
