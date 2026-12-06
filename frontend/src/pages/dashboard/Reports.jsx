import { useState } from "react";
import { toast } from "sonner";
import { Download, FileText, Loader2, Trash2, FileSpreadsheet, FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApi, useFetch, errMsg, fmtBytes, fmtDate, downloadBlob } from "@/lib/api";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { EmptyState, ErrorState, Loading, PageHeader } from "@/components/common";
import { DatasetPicker, useDatasets } from "./Layout";
import { NoDatasets } from "./Explorer";

const FORMATS = [["pdf", "PDF report", FileText], ["xlsx", "Excel workbook", FileSpreadsheet], ["csv", "CSV export", FileDown]];

export default function Reports() {
  const api = useApi();
  const { datasets, selected, loading } = useDatasets();
  const list = useFetch("/reports");
  const runs = useFetch(selected ? `/analysis?dataset_id=${selected}&status=completed` : null);
  const [format, setFormat] = useState("pdf");
  const [aRun, setARun] = useState("latest");
  const [cRun, setCRun] = useState("latest");
  const [busy, setBusy] = useState(false);
  const [dl, setDl] = useState(null);
  const [toDelete, setToDelete] = useState(null);

  if (loading) return <Loading />;
  const anomalyRuns = (runs.data || []).filter((r) => r.analysis_type === "anomaly");
  const clusterRuns = (runs.data || []).filter((r) => r.analysis_type === "clustering");
  const canGenerate = anomalyRuns.length + clusterRuns.length > 0;

  const generate = async () => {
    setBusy(true);
    try {
      const body = { dataset_id: selected, format, anomaly_run_id: aRun === "latest" ? null : aRun, cluster_run_id: cRun === "latest" ? null : cRun };
      const { data } = await api.post("/reports/generate", body);
      toast.success(`Report "${data.report_name}" generated.`);
      list.reload();
      await downloadBlob(api, `/reports/${data.id}/download`, data.report_name);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const download = async (r) => {
    setDl(r.id);
    try { await downloadBlob(api, `/reports/${r.id}/download`, r.report_name); }
    catch (e) { toast.error(errMsg(e)); }
    finally { setDl(null); }
  };
  const remove = async () => {
    const r = toDelete; setToDelete(null);
    try { await api.delete(`/reports/${r.id}`); toast.success("Report removed."); list.reload(); }
    catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="space-y-6 fade-up" data-testid="reports-page">
      <PageHeader title="Reports" subtitle="Generate downloadable reports with data quality, anomaly results, clustering summary, insights and charts." actions={<DatasetPicker />} />
      {!datasets.length ? <NoDatasets /> : (
        <div className="px-card p-5" data-testid="report-generator">
          <h3 className="mb-4 font-semibold text-[#203959]">Generate a report</h3>
          <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Report format">
            {FORMATS.map(([v, l, Icon]) => (
              <button key={v} role="radio" aria-checked={format === v} data-testid={`report-format-${v}`} onClick={() => setFormat(v)}
                className={`flex items-center gap-3 rounded-lg border p-4 text-left text-sm transition-colors ${format === v ? "border-[#087D8C] bg-[#087D8C]/10 text-[#203959]" : "border-[#CDEFE6] text-slate-700 hover:border-[#43BA98]"}`}>
                <Icon className="h-5 w-5 text-[#087D8C]" />{l}
              </button>
            ))}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Select value={aRun} onValueChange={setARun}>
              <SelectTrigger data-testid="report-anomaly-run" className="bg-[#F1FCFA]"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-white"><SelectItem value="latest">Anomaly run: latest</SelectItem>{anomalyRuns.map((r) => <SelectItem key={r.id} value={r.id}>Anomaly run · {fmtDate(r.completed_at)}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={cRun} onValueChange={setCRun}>
              <SelectTrigger data-testid="report-cluster-run" className="bg-[#F1FCFA]"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-white"><SelectItem value="latest">Clustering run: latest</SelectItem>{clusterRuns.map((r) => <SelectItem key={r.id} value={r.id}>Clustering run · {fmtDate(r.completed_at)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {!runs.loading && !canGenerate && <p className="mt-4 text-sm text-amber-700" data-testid="report-needs-analysis">Run anomaly detection or pattern discovery on this dataset first.</p>}
          <Button data-testid="report-generate-btn" className="mt-5 bg-[#087D8C] hover:bg-[#066B78]" disabled={busy || !canGenerate || !selected} onClick={generate}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}Generate & download
          </Button>
        </div>
      )}
      <div className="px-card p-5" data-testid="reports-list">
        <h3 className="mb-4 font-semibold text-[#203959]">Your reports</h3>
        {list.loading ? <Loading /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : list.data.length === 0 ? (
          <EmptyState testId="reports-empty" icon={FileText} title="No reports yet" text="Generated reports appear here and can be downloaded again at any time." />
        ) : (
          <ul className="divide-y divide-[#E1F4EF]">
            {list.data.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between" data-testid={`report-row-${r.id}`}>
                <div className="min-w-0">
                  <p className="truncate text-sm text-[#203959]">{r.report_name}</p>
                  <p className="font-mono text-xs text-slate-500">{r.format.toUpperCase()} · {fmtBytes(r.size_bytes)} · {r.dataset_name} · {fmtDate(r.created_at)}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" className="border-[#CDEFE6] bg-transparent" onClick={() => download(r)} disabled={dl === r.id} data-testid={`report-download-${r.id}`}>
                    {dl === r.id ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Download className="mr-1 h-4 w-4" />}Download
                  </Button>
                  <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50" onClick={() => setToDelete(r)} data-testid={`report-delete-${r.id}`} aria-label="Delete report"><Trash2 className="h-4 w-4" /></Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent className="border-[#CDEFE6] bg-white" data-testid="delete-report-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this report?</AlertDialogTitle>
            <AlertDialogDescription>"{toDelete?.report_name}" will be removed from your reports list.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="delete-report-cancel">Cancel</AlertDialogCancel>
            <AlertDialogAction data-testid="delete-report-confirm" className="bg-rose-600 hover:bg-rose-700" onClick={remove}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
