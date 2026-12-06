import { createContext, useContext, useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate, Link } from "react-router-dom";
import { useClerk, useUser, UserButton } from "@clerk/react";
import { LayoutDashboard, Upload, Table2, ScanSearch, Network, BarChart3, FileText, User, Settings, LogOut, Menu, GitCompare } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApi, useFetch } from "@/lib/api";
import { Logo } from "@/components/common";

const NAV = [
  ["", "Overview", LayoutDashboard], ["upload", "Upload Dataset", Upload], ["explorer", "Data Explorer", Table2],
  ["anomaly", "Anomaly Detection", ScanSearch], ["patterns", "Pattern Discovery", Network], ["analytics", "Analytics", BarChart3], ["compare", "Compare Algorithms", GitCompare],
  ["reports", "Reports", FileText], ["profile", "Profile", User], ["settings", "Settings", Settings],
];

const DatasetCtx = createContext(null);
export const useDatasets = () => useContext(DatasetCtx);

function SidebarNav({ onNavigate, onLogout }) {
  return (
    <nav className="flex h-full flex-col gap-1 p-3" aria-label="Dashboard">
      <Link to="/" className="mb-6 px-3 pt-2" data-testid="sidebar-logo"><Logo /></Link>
      {NAV.map(([path, label, Icon]) => (
        <NavLink key={label} to={`/dashboard${path ? `/${path}` : ""}`} end={!path} onClick={onNavigate}
          data-testid={`sidebar-${path || "overview"}`}
          className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${isActive ? "bg-blue-600/15 text-white ring-1 ring-inset ring-blue-500/40" : "text-slate-400 hover:bg-[#0f1c35] hover:text-white"}`}>
          <Icon className="h-4 w-4" /> {label}
        </NavLink>
      ))}
      <button data-testid="sidebar-logout" onClick={onLogout} className="mt-auto flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-400 transition-colors hover:bg-rose-950/40 hover:text-rose-300">
        <LogOut className="h-4 w-4" /> Logout
      </button>
    </nav>
  );
}

export function DatasetPicker({ testId = "dataset-picker", className = "w-full sm:w-72" }) {
  const { datasets, selected, setSelected } = useDatasets();
  if (!datasets.length) return null;
  return (
    <Select value={selected || ""} onValueChange={setSelected}>
      <SelectTrigger data-testid={testId} className={`border-[#1e2f52] bg-[#0a1324] ${className}`} aria-label="Select dataset">
        <SelectValue placeholder="Select a dataset" />
      </SelectTrigger>
      <SelectContent className="border-[#1e2f52] bg-[#0a1324]">
        {datasets.map((d) => <SelectItem key={d.id} value={d.id} data-testid={`dataset-option-${d.id}`}>{d.dataset_name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export default function DashboardLayout() {
  const [mobile, setMobile] = useState(false);
  const { signOut } = useClerk();
  const { user } = useUser();
  const api = useApi();
  const navigate = useNavigate();
  const ds = useFetch("/datasets");
  const [selected, setSelectedState] = useState(() => localStorage.getItem("px_dataset"));
  const datasets = ds.data || [];

  useEffect(() => {
    if (ds.data && (!selected || !ds.data.some((d) => d.id === selected))) {
      setSelectedState(ds.data[0]?.id || null);
    }
  }, [ds.data, selected]);
  const setSelected = (id) => { setSelectedState(id); localStorage.setItem("px_dataset", id); };

  const logout = async () => {
    try { await api.post("/auth/logout"); } catch {}
    localStorage.removeItem("px_dataset");
    await signOut({ redirectUrl: "/" });
    navigate("/");
  };

  return (
    <DatasetCtx.Provider value={{ datasets, loading: ds.loading, error: ds.error, refresh: ds.reload, selected, setSelected }}>
      <div className="min-h-screen bg-[#050b14]" data-testid="dashboard-layout">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-[#16223b] bg-[#070f1d] lg:block">
          <SidebarNav onLogout={logout} />
        </aside>
        <Sheet open={mobile} onOpenChange={setMobile}>
          <SheetContent side="left" className="w-72 border-[#16223b] bg-[#070f1d] p-0">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <SidebarNav onNavigate={() => setMobile(false)} onLogout={logout} />
          </SheetContent>
        </Sheet>
        <div className="min-w-0 [overflow-x:clip] lg:pl-64">
          <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[#16223b] bg-[#050b14]/85 px-4 backdrop-blur-md sm:px-6">
            <button data-testid="mobile-sidebar-toggle" className="rounded-md p-2 text-slate-300 lg:hidden" aria-label="Open navigation" onClick={() => setMobile(true)}><Menu className="h-5 w-5" /></button>
            <p className="hidden text-sm text-slate-400 lg:block">Welcome back{user?.firstName ? `, ${user.firstName}` : ""}</p>
            <div className="flex items-center gap-3"><UserButton /></div>
          </header>
          <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-8"><Outlet /></main>
        </div>
      </div>
    </DatasetCtx.Provider>
  );
}
