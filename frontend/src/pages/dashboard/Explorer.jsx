import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, Search, Table2 } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFetch, fmtNum } from "@/lib/api";
import { ChartCard, ChartTooltip, EmptyState, ErrorState, Loading, PageHeader, Pager } from "@/components/common";
import { DatasetPicker, useDatasets } from "./Layout";
import { QualityPanel } from "./Upload";

export const NoDatasets = () => (
  <EmptyState testId="no-datasets" icon={Table2} title="No datasets yet" text="Upload a dataset or import a sample to continue."
    action={<Button asChild className="bg-[#087D8C]"><Link to="/dashboard/upload">Upload dataset</Link></Button>} />
);

function DataTable({ id }) {
  const [q, setQ] = useState({ page: 1, size: 25, search: "", sort: "", order: "asc", fcol: "", fval: "" });
  const [searchInput, setSearchInput] = useState("");
  const [fvalInput, setFvalInput] = useState("");
  useEffect(() => { const t = setTimeout(() => setQ((s) => ({ ...s, search: searchInput, page: 1 })), 400); return () => clearTimeout(t); }, [searchInput]);
  useEffect(() => { const t = setTimeout(() => setQ((s) => ({ ...s, fval: fvalInput, page: 1 })), 400); return () => clearTimeout(t); }, [fvalInput]);
  const params = new URLSearchParams({ page: q.page, page_size: q.size, order: q.order });
  if (q.search) params.set("search", q.search);
  if (q.sort) params.set("sort", q.sort);
  if (q.fcol && q.fval) { params.set("filter_col", q.fcol); params.set("filter_val", q.fval); }
  const p = useFetch(`/datasets/${id}/preview?${params}`);
  const [cols, setCols] = useState([]);
  useEffect(() => { if (p.data?.columns) setCols(p.data.columns); }, [p.data]);
  const fType = cols.find((c) => c.name === q.fcol)?.type;
  const toggleSort = (c) => setQ((s) => ({ ...s, sort: c, order: s.sort === c && s.order === "asc" ? "desc" : "asc", page: 1 }));
  return (
    <div className="px-card p-4">
      <div className="mb-4 flex flex-col gap-3 lg:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <Input data-testid="explorer-search" placeholder="Search all columns…" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} className="bg-[#F1FCFA] pl-9" maxLength={100} />
        </div>
        <Select value={q.fcol || "none"} onValueChange={(v) => { setQ((s) => ({ ...s, fcol: v === "none" ? "" : v, page: 1 })); setFvalInput(""); }}>
          <SelectTrigger data-testid="explorer-filter-column" className="bg-[#F1FCFA] lg:w-56"><SelectValue placeholder="Filter column" /></SelectTrigger>
          <SelectContent className="bg-white"><SelectItem value="none">No column filter</SelectItem>{cols.map((c) => <SelectItem key={c.name} value={c.name}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
        <Input data-testid="explorer-filter-value" disabled={!q.fcol} placeholder={fType === "numeric" ? "e.g. >100, <=5, 3" : "contains…"} value={fvalInput} onChange={(e) => setFvalInput(e.target.value)} className="bg-[#F1FCFA] lg:w-48" maxLength={100} />
        <Select value={String(q.size)} onValueChange={(v) => setQ((s) => ({ ...s, size: Number(v), page: 1 }))}>
          <SelectTrigger data-testid="explorer-page-size" className="bg-[#F1FCFA] lg:w-32"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-white">{[10, 25, 50, 100].map((n) => <SelectItem key={n} value={String(n)}>{n} / page</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {p.loading && !p.data ? <Loading /> : p.error ? <ErrorState message={p.error} onRetry={p.reload} /> : p.data.total === 0 ? (
        <p className="py-12 text-center text-sm text-slate-500" data-testid="explorer-no-results">No records match your search or filter.</p>
      ) : (
        <>
          <div className={`overflow-x-auto ${p.loading ? "opacity-60" : ""}`}>
            <table className="w-full text-left text-xs" data-testid="explorer-table">
              <thead>
                <tr>
                  <th className="border-b border-[#CDEFE6] px-2 py-2 text-slate-500">#</th>
                  {cols.map((c) => (
                    <th key={c.name} className="whitespace-nowrap border-b border-[#CDEFE6] px-2 py-2">
                      <button data-testid={`explorer-sort-${c.name}`} onClick={() => toggleSort(c.name)} className="flex items-center gap-1 text-slate-700 hover:text-[#087D8C]">
                        {c.name}{q.sort === c.name && (q.order === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.data.rows.map((r) => (
                  <tr key={r.__row} className="border-b border-[#E1F4EF] hover:bg-[#EAF9F5]">
                    <td className="px-2 py-1.5 font-mono text-slate-500">{r.__row + 1}</td>
                    {cols.map((c) => <td key={c.name} className="max-w-[220px] truncate whitespace-nowrap px-2 py-1.5 font-mono text-[#203959]">{r[c.name] === null ? <span className="text-slate-400">null</span> : typeof r[c.name] === "number" ? fmtNum(r[c.name], 4) : String(r[c.name])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager testId="explorer-pager" page={q.page} pageSize={q.size} total={p.data.total} onPage={(n) => setQ((s) => ({ ...s, page: n }))} />
        </>
      )}
    </div>
  );
}

function Stats({ id }) {
  const s = useFetch(`/datasets/${id}/statistics`);
  const [col, setCol] = useState(null);
  if (s.loading) return <Loading label="Computing statistics…" />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.reload} />;
  const { numeric, categorical, columns, quality } = s.data;
  const current = numeric.find((n) => n.column === col) || numeric[0];
  return (
    <Tabs defaultValue="columns" className="space-y-4">
      <TabsList className="flex-wrap bg-[#F3FCFA]">
        <TabsTrigger value="columns" data-testid="explorer-tab-columns">Columns & types</TabsTrigger>
        <TabsTrigger value="stats" data-testid="explorer-tab-stats">Descriptive statistics</TabsTrigger>
        <TabsTrigger value="dist" data-testid="explorer-tab-dist">Distributions</TabsTrigger>
        <TabsTrigger value="quality" data-testid="explorer-tab-quality">Data quality</TabsTrigger>
      </TabsList>
      <TabsContent value="columns">
        <div className="px-card overflow-x-auto p-4">
          <table className="w-full text-left text-sm" data-testid="explorer-columns-table">
            <thead className="text-xs uppercase text-slate-500"><tr><th className="py-2">Column</th><th>Type</th><th>Missing</th><th>Missing %</th><th>Unique</th></tr></thead>
            <tbody>{columns.map((c) => <tr key={c.name} className="border-t border-[#E1F4EF]"><td className="py-2 text-[#203959]">{c.name}</td><td className="font-mono text-[#087D8C]">{c.type}</td><td className="font-mono">{c.missing.toLocaleString()}</td><td className="font-mono">{c.missing_pct}%</td><td className="font-mono">{c.unique.toLocaleString()}</td></tr>)}</tbody>
          </table>
        </div>
      </TabsContent>
      <TabsContent value="stats">
        <div className="px-card overflow-x-auto p-4">
          {numeric.length === 0 ? <p className="text-sm text-slate-500">No numeric columns.</p> : (
            <table className="w-full text-left text-xs" data-testid="explorer-stats-table">
              <thead className="uppercase text-slate-500"><tr>{["Column", "Count", "Mean", "Std", "Min", "Q1", "Median", "Q3", "Max", "Missing"].map((h) => <th key={h} className="px-2 py-2">{h}</th>)}</tr></thead>
              <tbody>{numeric.map((n) => <tr key={n.column} className="border-t border-[#E1F4EF] font-mono"><td className="px-2 py-2 font-sans text-[#203959]">{n.column}</td>{["count", "mean", "std", "min", "q1", "median", "q3", "max", "missing"].map((k) => <td key={k} className="px-2">{fmtNum(n[k], 3)}</td>)}</tr>)}</tbody>
            </table>
          )}
          {categorical.length > 0 && (
            <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {categorical.map((c) => (
                <div key={c.column} className="rounded-lg border border-[#E1F4EF] p-3">
                  <p className="text-sm text-[#203959]">{c.column} <span className="text-xs text-slate-500">· {c.unique} unique · {c.type}</span></p>
                  <ul className="mt-2 space-y-1 text-xs">{c.top.slice(0, 5).map((t) => <li key={t.value} className="flex justify-between gap-2"><span className="truncate text-slate-700">{t.value}</span><span className="font-mono text-slate-500">{t.count.toLocaleString()}</span></li>)}</ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </TabsContent>
      <TabsContent value="dist">
        {!current ? <p className="text-sm text-slate-500">No numeric columns to plot.</p> : (
          <ChartCard testId="explorer-histogram" title={`Distribution of ${current.column}`} subtitle={`${current.count.toLocaleString()} values · median ${fmtNum(current.median)}`} data={current.histogram}>
            <Select value={current.column} onValueChange={setCol}>
              <SelectTrigger data-testid="explorer-dist-column" className="mb-3 w-64 bg-[#F1FCFA]"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-white">{numeric.map((n) => <SelectItem key={n.column} value={n.column}>{n.column}</SelectItem>)}</SelectContent>
            </Select>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={current.histogram || []} margin={{ left: -10 }}>
                <CartesianGrid vertical={false} /><XAxis dataKey="bin" tick={{ fontSize: 9 }} interval={2} /><YAxis tick={{ fontSize: 10 }} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: "#EAF9F5" }} /><Bar dataKey="count" name="Records" fill="#087D8C" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        )}
      </TabsContent>
      <TabsContent value="quality"><QualityPanel q={quality} /></TabsContent>
    </Tabs>
  );
}

export default function Explorer() {
  const { datasets, selected, loading } = useDatasets();
  if (loading) return <Loading />;
  return (
    <div className="space-y-6 fade-up" data-testid="explorer-page">
      <PageHeader title="Data Explorer" subtitle="Search, sort and filter records on the server, and review column types, statistics and distributions." actions={<DatasetPicker />} />
      {!datasets.length || !selected ? <NoDatasets /> : (<><DataTable key={`t-${selected}`} id={selected} /><Stats key={`s-${selected}`} id={selected} /></>)}
    </div>
  );
}
