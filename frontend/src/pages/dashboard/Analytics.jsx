import { useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, RotateCcw, CalendarDays } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, Legend, ScatterChart, Scatter, ZAxis, Cell, ReferenceLine } from "recharts";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFetch } from "@/lib/api";
import { ChartCard, ChartTooltip, COLORS, EmptyState, ErrorState, Loading, PageHeader, STATUS_COLOR } from "@/components/common";
import { StatusDonut } from "@/components/charts";
import { DatasetPicker, useDatasets } from "./Layout";
import { NoDatasets } from "./Explorer";
import InfoTip from "@/components/InfoTip";

const Pick = ({ value, onChange, options, testId, placeholder, allLabel }) => (
  <Select value={value || "all"} onValueChange={(v) => onChange(v === "all" ? "" : v)}>
    <SelectTrigger data-testid={testId} className="bg-[#F1FCFA]"><SelectValue placeholder={placeholder} /></SelectTrigger>
    <SelectContent className="bg-white">{allLabel && <SelectItem value="all">{allLabel}</SelectItem>}{options.map(([v, l]) => <SelectItem key={v} value={String(v)}>{l}</SelectItem>)}</SelectContent>
  </Select>
);

const EMPTY = { status: "", cluster: "", date_from: "", date_to: "", x: "", y: "", feature: "" };

const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromISO = (s) => (s ? new Date(`${s.slice(0, 10)}T00:00:00`) : undefined);

function DatePick({ value, onChange, range, disabled, label, testId }) {
  const [open, setOpen] = useState(false);
  const min = fromISO(range?.[0]), max = fromISO(range?.[1]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button data-testid={testId} variant="outline" disabled={disabled} className="justify-start border-[#CDEFE6] bg-[#F1FCFA] font-normal text-slate-700">
          <CalendarDays className="mr-2 h-4 w-4 text-slate-500" />{value || label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto border-[#CDEFE6] bg-white p-0" align="start">
        <Calendar mode="single" selected={fromISO(value)} defaultMonth={fromISO(value) || min} fromDate={min} toDate={max}
          onSelect={(d) => { onChange(d ? toISO(d) : ""); setOpen(false); }} />
        {value && <button className="w-full border-t border-[#CDEFE6] py-2 text-xs text-[#087D8C]" onClick={() => { onChange(""); setOpen(false); }}>Clear date</button>}
      </PopoverContent>
    </Popover>
  );
}

function Charts({ id }) {
  const [f, setF] = useState(EMPTY);
  const params = new URLSearchParams({ dataset_id: id });
  Object.entries(f).forEach(([k, v]) => v && params.set(k, v));
  const a = useFetch(`/analytics?${params}`);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  if (a.loading && !a.data) return <Loading label="Computing analytics…" />;
  if (a.error && !a.data) return <ErrorState message={a.error} onRetry={a.reload} />;
  const d = a.data;
  const scatterGroups = {};
  (d.scatter?.points || []).forEach((p) => {
    const k = p.anomaly_status || (p.cluster_label ? `Cluster ${p.cluster_label}` : "Records");
    (scatterGroups[k] = scatterGroups[k] || []).push(p);
  });
  const clusterKeys = d.cluster_feature_comparison?.[0] ? Object.keys(d.cluster_feature_comparison[0]).filter((k) => k !== "feature") : [];
  return (
    <div className={`space-y-6 ${a.loading ? "opacity-70" : ""}`}>
      <div className="px-card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8" data-testid="analytics-filters">
        <Pick testId="filter-status" value={f.status} onChange={set("status")} allLabel="All statuses" placeholder="Status"
          options={d.anomaly_run ? ["Normal", "Requires Investigation", "Anomaly Detected"].map((s) => [s, s]) : []} />
        <Pick testId="filter-cluster" value={f.cluster} onChange={set("cluster")} allLabel="All clusters" placeholder="Cluster"
          options={d.cluster_run ? Array.from({ length: d.cluster_run.k }, (_, i) => [i + 1, `Cluster ${i + 1}`]) : []} />
        <DatePick testId="filter-date-from" label="From date" disabled={!d.date_column} value={f.date_from} range={d.date_range} onChange={set("date_from")} />
        <DatePick testId="filter-date-to" label="To date" disabled={!d.date_column} value={f.date_to} range={d.date_range} onChange={set("date_to")} />
        <Pick testId="filter-x" value={f.x || d.scatter?.x} onChange={set("x")} placeholder="X axis" options={d.numeric_columns.map((c) => [c, `X: ${c}`])} />
        <Pick testId="filter-y" value={f.y || d.scatter?.y} onChange={set("y")} placeholder="Y axis" options={d.numeric_columns.map((c) => [c, `Y: ${c}`])} />
        <Pick testId="filter-feature" value={f.feature || d.histogram?.feature} onChange={set("feature")} placeholder="Histogram" options={d.numeric_columns.map((c) => [c, `Hist: ${c}`])} />
        <Button data-testid="filter-reset" variant="outline" className="border-[#CDEFE6] bg-transparent" onClick={() => setF(EMPTY)}><RotateCcw className="mr-2 h-4 w-4" />Reset</Button>
      </div>
      <p className="text-xs text-slate-500" data-testid="analytics-count">{d.total.toLocaleString()} records match the current filters{d.date_column ? ` · date column: ${d.date_column}` : " · no date column in this dataset"}{!d.anomaly_run && " · run anomaly detection to enable status charts"}{!d.cluster_run && " · run pattern discovery to enable cluster charts"}</p>
      {d.total === 0 ? <EmptyState testId="analytics-empty-filter" title="No records match" text="Try widening the filters or press Reset." /> : (
        <>
          <div className="grid gap-6 lg:grid-cols-3">
            <ChartCard testId="analytics-status-donut" title="Anomaly status" data={d.status_breakdown} empty={!d.status_breakdown && "Run anomaly detection on this dataset."}>
              {d.status_breakdown && <StatusDonut data={d.status_breakdown} />}
            </ChartCard>
            <ChartCard testId="analytics-trend" className="lg:col-span-2" title="Trend over time" subtitle={d.date_column} data={d.trend} empty={!d.trend.length && "This dataset has no usable date column."}>
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={d.trend} margin={{ left: -10, right: 10 }}>
                  <CartesianGrid vertical={false} /><XAxis dataKey="period" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} />
                  <Tooltip content={<ChartTooltip />} /><Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line dataKey="records" name="Records" stroke={COLORS.series[0]} dot={false} strokeWidth={2} />
                  {d.trend[0]?.anomalies !== undefined && <Line dataKey="anomalies" name="Anomalies" stroke={COLORS.anomaly} dot={false} strokeWidth={2} />}
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <ChartCard testId="analytics-scatter" title={d.scatter ? `${d.scatter.x} vs ${d.scatter.y}` : "Scatter plot"} subtitle="Up to 1,500 sampled records, coloured by status or cluster" data={d.scatter?.points} empty={!d.scatter && "Needs at least two numeric columns."}>
              <ResponsiveContainer width="100%" height={300}>
                <ScatterChart margin={{ left: -5, right: 10 }}>
                  <CartesianGrid /><XAxis type="number" dataKey="x" name={d.scatter?.x} tick={{ fontSize: 10 }} /><YAxis type="number" dataKey="y" name={d.scatter?.y} tick={{ fontSize: 10 }} />
                  <ZAxis range={[16, 16]} /><Tooltip content={<ChartTooltip />} /><Legend wrapperStyle={{ fontSize: 11 }} />
                  {Object.entries(scatterGroups).map(([k, pts], i) => <Scatter key={k} name={k} data={pts} fill={STATUS_COLOR[k] || COLORS.series[i % 10]} fillOpacity={0.7} />)}
                </ScatterChart>
              </ResponsiveContainer>
            </ChartCard>
            <ChartCard testId="analytics-histogram" title={`Histogram · ${d.histogram?.feature || ""}`} data={d.histogram?.bins} empty={!d.histogram && "No numeric data for the histogram."}>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={d.histogram?.bins || []} margin={{ left: -10 }}>
                  <CartesianGrid vertical={false} /><XAxis dataKey="bin" tick={{ fontSize: 9 }} interval={2} /><YAxis tick={{ fontSize: 10 }} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} /><Bar dataKey="count" name="Records" fill={COLORS.series[0]} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <ChartCard testId="analytics-category" className="lg:col-span-2" title={`By ${d.category_breakdown?.column || "category"}`} data={d.category_breakdown?.items} empty={!d.category_breakdown && "No suitable category column in this dataset."}>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={d.category_breakdown?.items || []} margin={{ left: -10 }}>
                  <CartesianGrid vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} /><Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="records" name="Records" fill={COLORS.series[0]} />{d.anomaly_run && <Bar dataKey="anomalies" name="Anomalies" fill={COLORS.anomaly} />}
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
            <ChartCard testId="analytics-clusters" title="Cluster distribution" data={d.cluster_distribution} empty={!d.cluster_distribution && "Run pattern discovery on this dataset."}>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={d.cluster_distribution || []} margin={{ left: -10 }}>
                  <CartesianGrid vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} />
                  <Bar dataKey="value" name="Records" radius={[4, 4, 0, 0]}>{(d.cluster_distribution || []).map((c) => <Cell key={c.cluster} fill={COLORS.series[(c.cluster - 1) % 10]} />)}</Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <ChartCard testId="analytics-score-dist" title="Anomaly score distribution" data={d.score_histogram} empty={!d.score_histogram && "Run anomaly detection on this dataset."}>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={d.score_histogram || []} margin={{ left: -10 }}>
                  <CartesianGrid vertical={false} /><XAxis dataKey="bin" tick={{ fontSize: 9 }} interval={3} /><YAxis tick={{ fontSize: 10 }} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} /><Bar dataKey="count" name="Records" fill={COLORS.series[1]} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
            <ChartCard testId="analytics-feature-compare" className="lg:col-span-2" title={d.feature_comparison?.length ? "Feature comparison: normal vs anomalous" : "Feature comparison by cluster"}
              subtitle="Group mean relative to the overall mean, in standard deviations" data={d.feature_comparison?.length ? d.feature_comparison : d.cluster_feature_comparison}
              empty={!d.feature_comparison?.length && !d.cluster_feature_comparison?.length && "Run an analysis to compare features."}>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={d.feature_comparison?.length ? d.feature_comparison : d.cluster_feature_comparison || []} margin={{ left: -10 }}>
                  <CartesianGrid vertical={false} /><XAxis dataKey="feature" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} />
                  <ReferenceLine y={0} stroke="#AAE7D2" /><Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} /><Legend wrapperStyle={{ fontSize: 11 }} />
                  {d.feature_comparison?.length ? (<><Bar dataKey="normal" name="Normal" fill={COLORS.normal} /><Bar dataKey="anomalous" name="Anomalous" fill={COLORS.anomaly} /></>)
                    : clusterKeys.map((k, i) => <Bar key={k} dataKey={k} fill={COLORS.series[i % 10]} />)}
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>
        </>
      )}
    </div>
  );
}

function heatColor(r) {
  // -1 navy  ·  0 white  ·  +1 teal  (Aurora Mist diverging scale)
  const a = Math.min(1, Math.abs(r));
  const [R, G, B] = r >= 0 ? [8, 125, 140] : [32, 57, 89];
  return `rgba(${R}, ${G}, ${B}, ${0.08 + a * 0.85})`;
}

function CorrelationHeatmap({ id }) {
  const c = useFetch(`/datasets/${id}/correlation`);
  const [hover, setHover] = useState(null);
  return (
    <div className="px-card p-5" data-testid="analytics-correlation">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="font-semibold text-[#203959]">Correlation heatmap <InfoTip term="correlation" /></h3>
          <p className="text-xs text-slate-500">{c.data?.note || "Pearson correlation between numeric columns"}</p></div>
        {hover && <p className="rounded-lg bg-[#F3FCFA] px-3 py-1.5 font-mono text-xs text-[#203959]" data-testid="heatmap-hover">{hover.a} × {hover.b}: <b>{hover.r.toFixed(3)}</b></p>}
      </div>
      {c.loading ? <Loading /> : c.error ? <ErrorState message={c.error} onRetry={c.reload} /> : !c.data.columns.length ? <p className="py-8 text-center text-sm text-slate-500">{c.data.note}</p> : (
        <div className="grid gap-6 xl:grid-cols-[1fr_260px]">
          <div className="overflow-x-auto">
            <table className="border-separate border-spacing-0.5 text-[10px]" role="grid" aria-label="Correlation matrix">
              <thead><tr><th />{c.data.columns.map((col) => <th key={col} className="h-24 w-9 align-bottom font-normal text-slate-500"><div className="w-9 origin-bottom-left translate-x-4 -rotate-45 whitespace-nowrap text-left">{col.slice(0, 14)}</div></th>)}</tr></thead>
              <tbody>{c.data.matrix.map((row, i) => (
                <tr key={c.data.columns[i]}><th className="whitespace-nowrap pr-2 text-right font-normal text-slate-500">{c.data.columns[i].slice(0, 16)}</th>
                  {row.map((r, j) => (
                    <td key={j} onMouseEnter={() => setHover({ a: c.data.columns[i], b: c.data.columns[j], r })} onMouseLeave={() => setHover(null)}
                      title={`${c.data.columns[i]} × ${c.data.columns[j]}: ${r}`} style={{ background: heatColor(r) }}
                      className={`h-9 w-9 cursor-default rounded text-center font-mono transition-transform hover:scale-110 ${Math.abs(r) > 0.55 ? "text-white" : "text-[#203959]"}`}>{r.toFixed(1)}</td>
                  ))}
                </tr>
              ))}</tbody>
            </table>
            <div className="mt-3 flex items-center gap-2 text-[10px] text-slate-500"><span>-1</span><div className="h-2 w-40 rounded-full" style={{ background: "linear-gradient(90deg, rgba(32,57,89,0.93), rgba(255,255,255,1), rgba(8,125,140,0.93))" }} /><span>+1</span></div>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Strongest relationships</p>
            <ul className="space-y-2">{c.data.top_pairs.map((p) => (
              <li key={`${p.a}-${p.b}`} className="rounded-lg border border-[#E1F4EF] p-2 text-xs"><span className="text-[#203959]">{p.a} ↔ {p.b}</span>
                <span className={`float-right font-mono ${p.r >= 0 ? "text-[#087D8C]" : "text-[#203959]"}`}>{p.r > 0 ? "+" : ""}{p.r}</span></li>
            ))}</ul>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Analytics() {
  const { datasets, selected, loading } = useDatasets();
  if (loading) return <Loading />;
  return (
    <div className="space-y-6 fade-up" data-testid="analytics-page">
      <PageHeader title="Data Visualization & Analytics" subtitle="Interactive charts built from your dataset and its latest completed analyses. Filters update every chart."
        actions={<><DatasetPicker /><Button asChild variant="outline" className="border-[#CDEFE6] bg-transparent"><Link to="/dashboard/models"><BarChart3 className="mr-2 h-4 w-4" />Run analysis</Link></Button></>} />
      {!datasets.length || !selected ? <NoDatasets /> : <><Charts key={selected} id={selected} /><CorrelationHeatmap key={`c-${selected}`} id={selected} /></>}
    </div>
  );
}
