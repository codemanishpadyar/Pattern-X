import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useClerk, useUser } from "@clerk/react";
import { KeyRound, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApi, useFetch, errMsg, fmtDate } from "@/lib/api";
import { ErrorState, Loading, PageHeader } from "@/components/common";

export default function Profile() {
  const api = useApi();
  const me = useFetch("/auth/me");
  const { user } = useUser();
  const clerk = useClerk();
  const [form, setForm] = useState({ name: "", organization: "", job_title: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (me.data) setForm({ name: me.data.name || "", organization: me.data.organization || "", job_title: me.data.job_title || "" }); }, [me.data]);
  if (me.loading) return <Loading />;
  if (me.error) return <ErrorState message={me.error} onRetry={me.reload} />;
  const save = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error("Please enter your name.");
    setBusy(true);
    try { await api.put("/profile", form); toast.success("Profile saved."); me.reload(); }
    catch (err) { toast.error(errMsg(err)); }
    finally { setBusy(false); }
  };
  return (
    <div className="max-w-3xl space-y-6 fade-up" data-testid="profile-page">
      <PageHeader title="Profile" subtitle="Manage how you appear in PatternX." />
      <form onSubmit={save} className="px-card grid gap-4 p-6" data-testid="profile-form">
        <div className="flex items-center gap-4">
          {user?.imageUrl && <img src={user.imageUrl} alt="" className="h-14 w-14 rounded-full border border-[#CDEFE6]" />}
          <div><p className="font-semibold text-[#203959]" data-testid="profile-email">{me.data.email || user?.primaryEmailAddress?.emailAddress}</p><p className="text-xs text-slate-500">Member since {fmtDate(me.data.created_at)}</p></div>
        </div>
        {[["name", "Full name", 80], ["organization", "Organization", 120], ["job_title", "Job title", 80]].map(([k, l, m]) => (
          <label key={k} className="grid gap-1.5 text-sm text-slate-700">{l}
            <Input data-testid={`profile-${k}`} value={form[k]} maxLength={m} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="bg-[#F1FCFA]" />
          </label>
        ))}
        <Button data-testid="profile-save" type="submit" disabled={busy} className="justify-self-start bg-[#087D8C] hover:bg-[#066B78]">{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Save profile</Button>
      </form>
      <div className="px-card flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div><h3 className="font-semibold text-[#203959]">Email & password</h3><p className="text-sm text-slate-600">Change your password, email address or active sessions in the secure account panel.</p></div>
        <Button data-testid="profile-manage-account" variant="outline" className="border-[#CDEFE6] bg-transparent" onClick={() => clerk.openUserProfile()}><KeyRound className="mr-2 h-4 w-4" />Manage account</Button>
      </div>
    </div>
  );
}
