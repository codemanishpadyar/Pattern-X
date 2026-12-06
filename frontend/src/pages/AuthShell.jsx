import { Link } from "react-router-dom";
import { ShieldCheck, ScanSearch, Network } from "lucide-react";
import { Logo } from "@/components/common";

export default function AuthShell({ children }) {
  return (
    <div className="grid min-h-screen bg-[#050b14] lg:grid-cols-2">
      <aside className="grid-bg relative hidden flex-col justify-between border-r border-[#16223b] p-12 lg:flex">
        <Link to="/" data-testid="auth-home-link"><Logo /></Link>
        <div className="max-w-md">
          <h2 className="text-3xl font-bold leading-tight text-white">Find what the averages hide.</h2>
          <p className="mt-4 text-slate-400">Your datasets stay private to your account. Every analysis runs on our servers – nothing is shared without your consent.</p>
          <ul className="mt-8 space-y-4 text-sm text-slate-300">
            <li className="flex gap-3"><ScanSearch className="h-5 w-5 text-sky-400" /> Isolation Forest anomaly detection</li>
            <li className="flex gap-3"><Network className="h-5 w-5 text-indigo-400" /> K-Means pattern discovery</li>
            <li className="flex gap-3"><ShieldCheck className="h-5 w-5 text-emerald-400" /> Per-user data isolation</li>
          </ul>
        </div>
        <p className="text-xs text-slate-600">© {new Date().getFullYear()} PatternX</p>
      </aside>
      <main className="flex flex-col items-center justify-center gap-6 px-4 py-10">
        <Link to="/" className="lg:hidden" data-testid="auth-home-link-mobile"><Logo /></Link>
        {children}
      </main>
    </div>
  );
}
