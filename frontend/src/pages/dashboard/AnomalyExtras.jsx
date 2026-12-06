import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CalendarClock, ClipboardCheck, Loader2, Target, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApi, useFetch, errMsg, fmtDate } from "@/lib/api";

export const REVIEW_STATUSES = ["Open", "Expected behaviour", "Needs action", "Dismissed"];
export const REVIEW_BADGE = {
  Open: "border-[#087D8C]/40 text-[#087D8C]", "Expected behaviour": "border-[#43BA98]/60 text-[#23876B]",
  "Needs action": "border-rose-300 text-rose-600", Dismissed: "border-slate-300 text-slate-600",
};
const pct = (v) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`);

export function LabelAccuracyPanel({ evals }) {
  return (
    <div className="px-card p-5" data-testid="label-accuracy-panel">
      <h3 className="mb-3 flex items-center gap-2 font-semibold text-[#203959]"><Target className="h-4 w-4 text-[#087D8C]" />Label accuracy</h3>
      {!evals?.length ? (
        <p className="text-sm text-slate-600" data-testid="label-accuracy-none">No verified label column (e.g. Class, isFraud, label) in this dataset, so no accuracy figures are shown. Use the stability check and human review instead.</p>
      ) : evals.map((l) => (
        <div key={l.column} className="space-y-3" data-testid={`label-eval-${l.column}`}>
          <p className="text-xs text-slate-600">Compared with verified column <b className="text-[#203959]">'{l.column}'</b> ({l.labelled_positive} positive, base rate {pct(l.base_rate)}). The label was not used for training.</p>
          {l.confusion ? (
            <>
              <div className="grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-6">
                {[["Precision", l.precision], ["Recall", l.recall], ["F1", l.f1], ["ROC-AUC", l.roc_auc], ["PR-AUC", l.pr_auc], ["Prec@k", l.precision_at_k]].map(([n, v]) => (
                  <div key={n} className="rounded-lg border border-[#E1F4EF] p-2"><p className="text-slate-500">{n}</p><p className="font-mono text-[#203959]">{n.includes("AUC") ? (v ?? "—") : pct(v)}</p></div>
                ))}
              </div>
              <table className="w-full text-center text-xs" data-testid="confusion-matrix">
                <thead><tr className="text-slate-500"><th /><th className="py-1">Flagged</th><th>Not flagged</th></tr></thead>
                <tbody>
                  <tr><td className="py-1 text-left text-slate-600">Labelled positive</td><td className="font-mono text-[#23876B]">{l.confusion.tp}</td><td className="font-mono text-rose-600">{l.confusion.fn}</td></tr>
                  <tr><td className="py-1 text-left text-slate-600">Labelled negative</td><td className="font-mono text-amber-700">{l.confusion.fp}</td><td className="font-mono text-slate-700">{l.confusion.tn}</td></tr>
                </tbody>
              </table>
              <p className="text-[11px] text-slate-500">Including "Requires Investigation", recall is {pct(l.recall_incl_investigate)}. Labels describe past outcomes; a flag is still not proof of wrongdoing.</p>
            </>
          ) : <p className="text-xs text-slate-600">Recall {l.recall_pct}% · precision {l.precision_pct}% (older run – re-run for full metrics).</p>}
        </div>
      ))}
    </div>
  );
}

export function HumanReviewPanel({ runId, refreshKey }) {
  const r = useFetch(`/investigations?run_id=${runId}`, [refreshKey]);
  const d = r.data;
  return (
    <div className="px-card p-5" data-testid="human-review-panel">
      <h3 className="mb-3 flex items-center gap-2 font-semibold text-[#203959]"><ClipboardCheck className="h-4 w-4 text-[#23876B]" />Human review</h3>
      {!d ? <p className="text-sm text-slate-500">Loading…</p> : (
        <>
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            {REVIEW_STATUSES.map((s) => <div key={s} className="rounded-lg border border-[#E1F4EF] p-2"><p className="text-slate-500">{s}</p><p className="font-mono text-[#203959]" data-testid={`review-count-${s}`}>{d.counts[s]}</p></div>)}
          </div>
          <p className="mt-3 text-xs text-slate-600">{d.reviewed ? `${(d.confirmed_rate * 100).toFixed(0)}% of ${d.reviewed} closed reviews needed action – an analyst-confirmed hit rate for this run.` : "Open a flagged record and record your decision to build an analyst-validated hit rate."}</p>
          <ul className="mt-3 max-h-48 space-y-2 overflow-y-auto text-xs">
            {d.items.slice(0, 20).map((i) => <li key={i.id} className="flex justify-between gap-2 border-t border-[#E1F4EF] pt-2"><span className="text-[#203959]">{i.record_reference}{i.notes && <span className="block text-slate-500">{i.notes}</span>}</span><span className={`h-fit rounded border px-1.5 ${REVIEW_BADGE[i.status]}`}>{i.status}</span></li>)}
          </ul>
        </>
      )}
    </div>
  );
}

export function ReviewEditor({ runId, item, onSaved }) {
  const api = useApi();
  const [status, setStatus] = useState(item.review?.status || "Open");
  const [notes, setNotes] = useState(item.review?.notes || "");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setStatus(item.review?.status || "Open"); setNotes(item.review?.notes || ""); }, [item.record_index, item.review]);
  const save = async () => {
    setBusy(true);
    try {
      const { data } = await api.put("/investigations", { analysis_run_id: runId, record_index: item.record_index, status, notes });
      toast.success("Investigation saved.");
      onSaved?.(data);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-lg border border-[#CDEFE6] p-4" data-testid="review-editor">
      <h4 className="mb-3 text-sm font-semibold text-[#203959]">Investigation</h4>
      <Select value={status} onValueChange={setStatus}>
        <SelectTrigger data-testid="review-status-select" className="bg-[#F1FCFA]"><SelectValue /></SelectTrigger>
        <SelectContent className="bg-white">{REVIEW_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
      </Select>
      <Textarea data-testid="review-notes" className="mt-3 bg-[#F1FCFA]" rows={3} maxLength={2000} placeholder="Notes for follow-up…" value={notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="mt-3 flex items-center justify-between">
        <span className="text-[11px] text-slate-500">{item.review ? `Last updated ${fmtDate(item.review.updated_at)}` : "Not reviewed yet"}</span>
        <Button size="sm" data-testid="review-save" className="bg-[#087D8C] hover:bg-[#066B78]" disabled={busy} onClick={save}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save review</Button>
      </div>
    </div>
  );
}

export function ScheduleCard({ datasetId, algorithm, contamination }) {
  const api = useApi();
  const list = useFetch("/schedules");
  const sch = (list.data || []).find((s) => s.dataset_id === datasetId);
  const [busy, setBusy] = useState(false);
  const save = async (enabled) => {
    setBusy(true);
    try { await api.put("/schedules", { dataset_id: datasetId, algorithm: sch && enabled === sch.enabled ? sch.algorithm : algorithm, contamination, enabled }); toast.success(enabled ? "Weekly re-analysis is on." : "Weekly re-analysis paused."); list.reload(); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const runNow = async () => {
    try { await api.post(`/schedules/${sch.id}/run-now`); toast.info("Re-analysis started – a summary email follows when it finishes."); setTimeout(list.reload, 8000); }
    catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="px-card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between" data-testid="schedule-card">
      <div className="flex gap-3">
        <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-[#087D8C]" />
        <div>
          <p className="font-semibold text-[#203959]">Weekly re-analysis</p>
          <p className="text-xs text-slate-600">{sch?.enabled ? `Runs ${sch.algorithm_name} every Monday 08:00 UTC and emails you a summary.` : "Re-run detection every Monday 08:00 UTC and email a concise anomaly summary to your account email."}
            {sch?.last_run_at && ` Last run ${fmtDate(sch.last_run_at)} – ${sch.last_status}.`}</p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        {sch?.enabled && <Button size="sm" variant="outline" data-testid="schedule-run-now" className="border-[#CDEFE6] bg-transparent" onClick={runNow}><Play className="mr-1 h-3.5 w-3.5" />Run now</Button>}
        <Switch data-testid="schedule-toggle" disabled={busy || list.loading} checked={!!sch?.enabled} onCheckedChange={save} aria-label="Weekly re-analysis" />
      </div>
    </div>
  );
}
