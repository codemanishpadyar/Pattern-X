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

const MAX_MB = 500;

export const QualityPanel = ({ q, testId = "quality-panel" }) => (
  <div data-testid={testId} className="px-card p-5">
    <div className="flex items-center justify-between">
      <h3 className="font-semibold text-[#203959]">Data quality summary</h3>
      <span className={`font-mono text-2xl ${q.quality_score >= 85 ? "text-[#23876B]" : q.quality_score >= 65 ? "text-amber-700" : "text-rose-600"}`} data-testid={`${testId}-score`}>{q.quality_score}<span className="text-sm text-slate-500">/100</span></span>
    </div>
    <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
      {[["Missing values", `${q.total_missing.toLocaleString()} (${q.missing_pct}%)`], ["Duplicate rows", q.duplicate_rows.toLocaleString()], ["Empty columns", q.empty_columns.length], ["Invalid values", q.invalid_values.reduce((a, b) => a + b.count, 0).toLocaleString()]].map(([l, v]) => (
        <div key={l} className="rounded-lg border border-[#E1F4EF] bg-white/60 p-3"><p className="text-xs text-slate-500">{l}</p><p className="font-mono text-[#203959]">{v}</p></div>
      ))}
    </div>
    <ul className="mt-4 space-y-1.5 text-sm text-slate-700">
      {q.issues.map((i) => <li key={i} className="flex gap-2">{i.startsWith("No data quality") ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#23876B]" /> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />}{i}</li>)}
    </ul>
  </div>
);

function PreviewTable({ datasetId }) {
  const p = useFetch(`/datasets/${datasetId}/preview?page_size=10`);
  if (p.loading) return <Loading label="Loading preview…" />;
  if (p.error) return <ErrorState message={p.error} onRetry={p.reload} />;
  return (
    <div className="px-card overflow-x-auto p-4" data-testid="upload-preview-table">
      <h3 className="mb-3 font-semibold text-[#203959]">Preview (first 10 rows)</h3>
      <table className="w-full text-left text-xs">
        <thead><tr>{p.data.columns.map((c) => <th key={c.name} className="whitespace-nowrap border-b border-[#CDEFE6] px-2 py-2 text-slate-600">{c.name}<span className="ml-1 text-[10px] text-slate-400">{c.type}</span></th>)}</tr></thead>
        <tbody>{p.data.rows.map((r) => <tr key={r.__row} className="border-b border-[#E1F4EF]">{p.data.columns.map((c) => <td key={c.name} className="max-w-[200px] truncate whitespace-nowrap px-2 py-1.5 font-mono text-[#203959]">{r[c.name] === null ? <span className="text-slate-400">null</span> : String(r[c.name])}</td>)}</tr>)}</tbody>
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
    setProgress(0);
    let uploadId = null;
    try {
      // Chunked upload: 5 MB pieces with retry, so large files pass proxy limits and show real progress.
      const init = await api.post("/datasets/upload/init", { filename: file.name, size: file.size });
      uploadId = init.data.upload_id;
      const size = init.data.chunk_size;
      const total = Math.ceil(file.size / size);
      for (let i = 0; i < total; i++) {
        const blob = file.slice(i * size, Math.min(file.size, (i + 1) * size));
        let attempt = 0;
        for (;;) {
          try {
            await api.put(`/datasets/upload/${uploadId}/chunk?index=${i}`, blob, { headers: { "Content-Type": "application/octet-stream" }, timeout: 120000 });
            break;
          } catch (err) {
            const st = err?.response?.status;
            if (attempt >= 2 || (st && st < 500 && st !== 429)) throw err;
            attempt += 1;
            await new Promise((r) => setTimeout(r, 1200 * attempt));
          }
        }
        setProgress(Math.round(((i + 1) / total) * 95));
      }
      const { data } = await api.post(`/datasets/upload/${uploadId}/complete`, null, { timeout: 600000 });
      uploadId = null;
      setProgress(100);
      done(data);
    } catch (e) {
      if (uploadId) api.delete(`/datasets/upload/${uploadId}`).catch(() => {});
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
        className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-10 text-center transition-colors sm:p-14 ${drag ? "border-[#087D8C] bg-[#DBFAF6]" : "border-[#CDEFE6] bg-white hover:border-[#43BA98]"}`}>
        <UploadCloud className="h-10 w-10 text-[#087D8C]" />
        <p className="text-base font-semibold text-[#203959]">Drag & drop your file here</p>
        <p className="text-sm text-slate-600">or <span className="text-[#087D8C] underline">browse your computer</span></p>
        <input ref={input} type="file" accept=".csv,.xlsx" className="hidden" data-testid="upload-file-input" onChange={(e) => upload(e.target.files[0])} />
        {progress !== null && (
          <div className="mt-2 w-full max-w-sm" data-testid="upload-progress">
            <Progress value={progress} className="h-2" />
            <p className="mt-2 text-xs text-slate-600">{progress < 95 ? `Uploading… ${progress}%` : "Validating and profiling…"}</p>
          </div>
        )}
      </div>
      {failure && <div data-testid="upload-error" role="alert" className="flex gap-3 rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-700"><AlertTriangle className="h-5 w-5 shrink-0" />{failure}</div>}

      {result && (
        <div className="space-y-4" data-testid="upload-result">
          <div className="px-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 text-[#23876B]" />
              <div>
                <p className="font-semibold text-[#203959]" data-testid="upload-result-name">{result.dataset_name}</p>
                <p className="font-mono text-xs text-slate-600" data-testid="upload-result-meta">{fmtBytes(result.size_bytes)} · {result.row_count.toLocaleString()} rows · {result.column_count} columns · {result.file_type.toUpperCase()}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="border-[#CDEFE6] bg-transparent" onClick={() => navigate("/dashboard/explorer")} data-testid="upload-go-explore">Explore data</Button>
              <Button variant="outline" className="border-[#CDEFE6] bg-transparent" onClick={() => navigate("/dashboard/preprocess")} data-testid="upload-go-preprocess">Preprocess</Button>
              <Button className="bg-[#087D8C] hover:bg-[#066B78]" onClick={() => navigate("/dashboard/models")} data-testid="upload-go-analyse"><ScanSearch className="mr-2 h-4 w-4" />Train a model</Button>
            </div>
          </div>
          <QualityPanel q={result.quality} />
          <PreviewTable datasetId={result.id} />
        </div>
      )}

      <div className="px-card p-5" data-testid="sample-datasets">
        <h3 className="flex items-center gap-2 font-semibold text-[#203959]"><Sparkles className="h-4 w-4 text-amber-700" />Ready-to-use sample datasets</h3>
        <p className="mt-1 text-sm text-slate-600">Curated extracts from public datasets. They're imported into your account and clearly labelled as samples.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {(samples.data || []).map((s) => (
            <div key={s.key} className="flex flex-col rounded-lg border border-[#E1F4EF] bg-white/60 p-4">
              <p className="text-sm font-medium text-[#203959]">{s.name}</p>
              <p className="mt-1 flex-1 text-xs text-slate-600">{s.description}</p>
              <Button size="sm" variant="outline" className="mt-3 border-[#CDEFE6] bg-transparent" disabled={!!importing} onClick={() => importSample(s.key)} data-testid={`import-sample-${s.key}`}>
                {importing === s.key ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Import sample
              </Button>
            </div>
          ))}
        </div>
      </div>

      <div className="px-card p-5" data-testid="datasets-list">
        <h3 className="mb-4 font-semibold text-[#203959]">Your datasets</h3>
        {loading ? <Loading /> : error ? <ErrorState message={error} onRetry={refresh} /> : datasets.length === 0 ? (
          <EmptyState icon={FileSpreadsheet} title="No datasets yet" text="Upload a file above or import a sample to get started." />
        ) : (
          <ul className="divide-y divide-[#E1F4EF]">
            {datasets.map((d) => (
              <li key={d.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between" data-testid={`dataset-row-${d.id}`}>
                <div className="min-w-0">
                  <p className="truncate text-sm text-[#203959]">{d.dataset_name} {d.is_sample && <span className="ml-2 rounded border border-[#087D8C]/40 px-1.5 text-[10px] text-[#087D8C]">SAMPLE</span>}</p>
                  <p className="font-mono text-xs text-slate-500">{fmtBytes(d.size_bytes)} · {d.row_count.toLocaleString()} rows · {d.column_count} cols · quality {d.quality_score} · {fmtDate(d.created_at)}</p>
                </div>
                <Button size="sm" variant="ghost" className="self-start text-rose-600 hover:bg-rose-50 hover:text-rose-700 sm:self-auto" onClick={() => setToDelete(d)} data-testid={`delete-dataset-${d.id}`}>
                  <Trash2 className="mr-1 h-4 w-4" />Delete
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent className="border-[#CDEFE6] bg-white" data-testid="delete-dataset-dialog">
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
