import { useState } from "react";
import { AlertTriangle, Inbox, Loader2, RefreshCw, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export const COLORS = {
  normal: "#34d399", investigate: "#fbbf24", anomaly: "#f43f5e",
  series: ["#38bdf8", "#818cf8", "#34d399", "#fbbf24", "#f472b6", "#2dd4bf", "#a3e635", "#fb923c", "#60a5fa", "#e879f9"],
};
export const STATUS_COLOR = { Normal: COLORS.normal, "Requires Investigation": COLORS.investigate, "Anomaly Detected": COLORS.anomaly };

const BADGE = {
  Normal: "bg-emerald-950/70 border-emerald-500/40 text-emerald-300",
  "Anomaly Detected": "bg-rose-950/70 border-rose-500/40 text-rose-300",
  "Requires Investigation": "bg-amber-950/70 border-amber-500/40 text-amber-300",
  completed: "bg-emerald-950/70 border-emerald-500/40 text-emerald-300",
  ready: "bg-emerald-950/70 border-emerald-500/40 text-emerald-300",
  running: "bg-sky-950/70 border-sky-500/40 text-sky-300",
  queued: "bg-sky-950/70 border-sky-500/40 text-sky-300",
  failed: "bg-rose-950/70 border-rose-500/40 text-rose-300",
};

export const StatusBadge = ({ status, testId }) => (
  <span data-testid={testId} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${BADGE[status] || "border-slate-600 text-slate-300"}`}>
    <span className="h-1.5 w-1.5 rounded-full bg-current" />
    {status}
  </span>
);

export const Loading = ({ label = "Loading…", testId = "loading-state" }) => (
  <div data-testid={testId} className="flex items-center justify-center gap-3 py-16 text-slate-400" role="status">
    <Loader2 className="h-5 w-5 animate-spin text-sky-400" /> {label}
  </div>
);

export const ErrorState = ({ message, onRetry, testId = "error-state" }) => (
  <div data-testid={testId} className="px-card flex flex-col items-center gap-3 p-8 text-center" role="alert">
    <AlertTriangle className="h-8 w-8 text-rose-400" />
    <p className="max-w-md text-sm text-slate-300">{message}</p>
    {onRetry && (
      <Button data-testid={`${testId}-retry`} variant="outline" size="sm" onClick={onRetry} className="border-[#1e2f52] bg-transparent">
        <RefreshCw className="mr-2 h-4 w-4" /> Try again
      </Button>
    )}
  </div>
);

export const EmptyState = ({ icon: Icon = Inbox, title, text, action, testId = "empty-state" }) => (
  <div data-testid={testId} className="px-card flex flex-col items-center gap-3 border-dashed p-10 text-center">
    <div className="rounded-full border border-[#1e2f52] bg-[#0f1c35] p-3"><Icon className="h-6 w-6 text-sky-400" /></div>
    <h3 className="text-base font-semibold text-white">{title}</h3>
    {text && <p className="max-w-md text-sm text-slate-400">{text}</p>}
    {action}
  </div>
);

export const PageHeader = ({ title, subtitle, actions }) => (
  <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div>
      <h1 data-testid="page-title" className="text-2xl font-bold tracking-tight text-white sm:text-3xl">{title}</h1>
      {subtitle && <p className="mt-1 max-w-2xl text-sm text-slate-400">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

export const StatCard = ({ icon: Icon, label, value, hint, accent = "text-sky-400", testId }) => (
  <div data-testid={testId} className="px-card p-5">
    <div className="flex items-center justify-between">
      <span className="text-xs font-medium uppercase tracking-wider text-slate-400">{label}</span>
      {Icon && <Icon className={`h-4 w-4 ${accent}`} />}
    </div>
    <div className="mt-3 font-mono text-2xl font-semibold text-white sm:text-3xl" data-testid={testId && `${testId}-value`}>{value}</div>
    {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
  </div>
);

export const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-[#334155] bg-[#0a1324] px-3 py-2 text-xs shadow-xl">
      {label !== undefined && <div className="mb-1 font-medium text-white">{label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-slate-300">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color || p.payload?.fill }} />
          {p.name}: <span className="font-mono text-white">{typeof p.value === "number" ? p.value.toLocaleString(undefined, { maximumFractionDigits: 4 }) : p.value}</span>
        </div>
      ))}
    </div>
  );
};

export const ChartCard = ({ title, subtitle, children, data, testId, className = "", empty }) => {
  const [open, setOpen] = useState(false);
  const rows = Array.isArray(data) ? data.slice(0, 200) : [];
  const cols = rows.length ? Object.keys(rows[0]).filter((k) => typeof rows[0][k] !== "object") : [];
  return (
    <div data-testid={testId} className={`px-card flex flex-col p-5 ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white sm:text-base">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {rows.length > 0 && (
          <button data-testid={testId && `${testId}-details`} onClick={() => setOpen(true)} aria-label={`View ${title} details`}
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-[#162544] hover:text-white">
            <Maximize2 className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="min-h-[16rem] flex-1">{empty ? <div className="flex h-64 items-center justify-center text-center text-sm text-slate-500">{empty}</div> : children}</div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-auto border-[#1e2f52] bg-[#0a1324]" data-testid="chart-details-dialog">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>Underlying values for this chart{data?.length > 200 ? " (first 200 rows)" : ""}.</DialogDescription>
          </DialogHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr>{cols.map((c) => <th key={c} className="border-b border-[#1e2f52] px-2 py-2 font-medium text-slate-400">{c}</th>)}</tr></thead>
              <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-[#16223b]">{cols.map((c) => <td key={c} className="px-2 py-1.5 font-mono text-slate-200">{typeof r[c] === "number" ? r[c].toLocaleString(undefined, { maximumFractionDigits: 4 }) : String(r[c] ?? "—")}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export const Pager = ({ page, pageSize, total, onPage, testId = "pager" }) => {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div data-testid={testId} className="flex items-center justify-between gap-3 px-1 py-3 text-xs text-slate-400">
      <span>{total.toLocaleString()} records · page {page} of {pages}</span>
      <div className="flex gap-2">
        <Button data-testid={`${testId}-prev`} size="sm" variant="outline" className="h-8 border-[#1e2f52] bg-transparent" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <Button data-testid={`${testId}-next`} size="sm" variant="outline" className="h-8 border-[#1e2f52] bg-transparent" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
};

export const Logo = ({ className = "" }) => (
  <span className={`inline-flex items-center gap-2 font-display text-lg font-extrabold tracking-wide text-white ${className}`}>
    <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#2563eb" />
      <path d="M8 9l16 14M24 9L8 23" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <circle cx="24" cy="9" r="3.2" fill="#f43f5e" stroke="#0a1324" strokeWidth="1.5" />
    </svg>
    <span>Pattern<span className="text-sky-400">X</span></span>
  </span>
);
