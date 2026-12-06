import { createContext, useContext, useEffect, useState } from "react";
import { NavLink, useOutlet, useNavigate, Link, useLocation } from "react-router-dom";
import { useClerk, useUser, UserButton } from "@clerk/react";
import { LayoutDashboard, Upload, Table2, ScanSearch, Network, BarChart3, FileText, User, Settings, LogOut, Menu, GitCompare, Wand2, BrainCircuit, LifeBuoy, Bot } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { openAssistant } from "@/components/assistant/Assistant";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApi, useFetch } from "@/lib/api";
import { Logo } from "@/components/common";

const NAV = [
  ["Workspace", [["", "Overview", LayoutDashboard], ["upload", "Upload Dataset", Upload], ["explorer", "Data Explorer", Table2], ["preprocess", "Preprocessing", Wand2]]],
  ["Analysis", [["models", "Model Training", BrainCircuit], ["anomaly", "Anomaly Results", ScanSearch], ["patterns", "Pattern Discovery", Network],
    ["analytics", "Visualizations", BarChart3], ["compare", "Compare Algorithms", GitCompare], ["reports", "Reports", FileText]]],
  ["Account", [["help", "Help Centre", LifeBuoy], ["profile", "Profile", User], ["settings", "Settings", Settings]]],
];

const DatasetCtx = createContext(null);
export const useDatasets = () => useContext(DatasetCtx);

function SidebarNav({ onNavigate, onLogout }) {
  return (
    <nav className="flex h-full flex-col gap-0.5 overflow-y-auto p-3" aria-label="Dashboard">
      <Link to="/" className="mb-5 px-3 pt-2" data-testid="sidebar-logo"><Logo /></Link>
      {NAV.map(([group, items]) => (
        <div key={group} className="mb-3">
          <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">{group}</p>
          {items.map(([path, label, Icon]) => (
            <NavLink key={label} to={`/dashboard${path ? `/${path}` : ""}`} end={!path} onClick={onNavigate}
              data-testid={`sidebar-${path || "overview"}`}
              className={({ isActive }) => `group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-all duration-200 ${isActive ? "bg-[#DBFAF6] font-medium text-[#203959]" : "text-slate-600 hover:translate-x-0.5 hover:bg-[#F3FCFA] hover:text-[#087D8C]"}`}>
              {({ isActive }) => (<>
                {isActive && <motion.span layoutId="nav-pill" className="absolute inset-y-1.5 left-0 w-1 rounded-full bg-[#087D8C]" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                <Icon className={`h-4 w-4 transition-colors ${isActive ? "text-[#087D8C]" : ""}`} /> {label}
              </>)}
            </NavLink>
          ))}
        </div>
      ))}
      <button data-testid="sidebar-logout" onClick={onLogout} className="mt-auto flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-600 transition-colors hover:bg-rose-50 hover:text-rose-700">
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
      <SelectTrigger data-testid={testId} className={`border-[#CDEFE6] bg-white ${className}`} aria-label="Select dataset">
        <SelectValue placeholder="Select a dataset" />
      </SelectTrigger>
      <SelectContent className="border-[#CDEFE6] bg-white">
        {datasets.map((d) => <SelectItem key={d.id} value={d.id} data-testid={`dataset-option-${d.id}`}>{d.dataset_name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function FrozenOutlet() {
  const o = useOutlet();
  const [outlet] = useState(o); // keep the leaving page's content during its exit animation
  return outlet;
}

function PageTransition() {
  const { pathname } = useLocation();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2, ease: "easeOut" }}><FrozenOutlet /></motion.div>
    </AnimatePresence>
  );
}

// Asks once for the user's full name after sign-up (stored in the PatternX profile).
function FullNamePrompt() {
  const api = useApi();
  const me = useFetch("/auth/me");
  const { user } = useUser();
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!me.data || me.data.name_confirmed || localStorage.getItem(`px_name_skip_${me.data.user_id}`)) return;
    setName(user?.fullName || ""); setOpen(true);
  }, [me.data, user]);
  const save = async (e) => {
    e.preventDefault();
    const v = name.trim().replace(/\s+/g, " ");
    if (v.length < 2 || v.length > 80 || !/^[\p{L}][\p{L}\p{M} .'-]*$/u.test(v)) return setErr("Please enter your full name (letters, spaces, . ' - only).");
    setSaving(true);
    try { await api.put("/profile", { name: v, organization: me.data.organization || "", job_title: me.data.job_title || "" }); toast.success(`Welcome to PatternX, ${v.split(" ")[0]}!`); setOpen(false); }
    catch { setErr("Couldn't save your name. Please try again."); } finally { setSaving(false); }
  };
  const skip = () => { localStorage.setItem(`px_name_skip_${me.data.user_id}`, "1"); setOpen(false); };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && skip()}>
      <DialogContent className="border-[#CDEFE6] bg-white sm:max-w-md" data-testid="fullname-dialog">
        <DialogTitle className="font-display text-[#203959]">Complete your profile</DialogTitle>
        <DialogDescription>What should we call you? Your name appears on reports you generate.</DialogDescription>
        <form onSubmit={save} className="space-y-3">
          <label className="block space-y-1.5 text-sm font-medium text-[#203959]">Full name
            <Input data-testid="fullname-input" autoFocus value={name} maxLength={80} onChange={(e) => { setName(e.target.value); setErr(""); }} placeholder="e.g. Priya Sharma" className="bg-[#F3FCFA]" aria-invalid={!!err} />
          </label>
          {err && <p className="text-xs text-rose-600" role="alert" data-testid="fullname-error">{err}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={skip} data-testid="fullname-skip">Later</Button>
            <Button type="submit" disabled={saving} className="bg-[#087D8C] hover:bg-[#066B78]" data-testid="fullname-save">{saving ? "Saving…" : "Save"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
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
      <div className="min-h-screen bg-[#F1FCFA]" data-testid="dashboard-layout">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-[#E1F4EF] bg-white lg:block">
          <SidebarNav onLogout={logout} />
        </aside>
        <Sheet open={mobile} onOpenChange={setMobile}>
          <SheetContent side="left" className="w-72 border-[#E1F4EF] bg-white p-0">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <SidebarNav onNavigate={() => setMobile(false)} onLogout={logout} />
          </SheetContent>
        </Sheet>
        <div className="min-w-0 [overflow-x:clip] lg:pl-64">
          <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[#E1F4EF] bg-white/85 px-4 backdrop-blur-md sm:px-6">
            <button data-testid="mobile-sidebar-toggle" className="rounded-md p-2 text-slate-700 lg:hidden" aria-label="Open navigation" onClick={() => setMobile(true)}><Menu className="h-5 w-5" /></button>
            <p className="hidden text-sm text-slate-600 lg:block">Welcome back{user?.firstName ? `, ${user.firstName}` : ""}</p>
            <div className="flex items-center gap-3">
              <button onClick={() => openAssistant()} data-testid="header-need-help" className="flex items-center gap-2 rounded-full border border-[#AAE7D2] bg-white px-3 py-1.5 text-sm font-medium text-[#087D8C] transition-colors hover:bg-[#DBFAF6]"><Bot className="h-4 w-4" /><span className="hidden sm:inline">Need help?</span></button>
              <UserButton />
            </div>
          </header>
          <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-8"><PageTransition /></main>
          <FullNamePrompt />
        </div>
      </div>
    </DatasetCtx.Provider>
  );
}
