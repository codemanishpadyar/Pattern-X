import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApi, useFetch, errMsg } from "@/lib/api";
import { ErrorState, Loading, PageHeader } from "@/components/common";

export default function Settings() {
  const api = useApi();
  const me = useFetch("/auth/me");
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (me.data) setS(me.data.settings); }, [me.data]);
  if (me.loading || (!s && !me.error)) return <Loading />;
  if (me.error) return <ErrorState message={me.error} onRetry={me.reload} />;
  const save = async () => {
    setBusy(true);
    try { await api.put("/settings", s); toast.success("Settings saved."); }
    catch (e) { toast.error(errMsg(e)); }
    finally { setBusy(false); }
  };
  return (
    <div className="max-w-3xl space-y-6 fade-up" data-testid="settings-page">
      <PageHeader title="Settings" subtitle="Defaults used when you start a new analysis, and privacy preferences." />
      <div className="px-card space-y-8 p-6">
        <div>
          <h3 className="font-semibold text-[#203959]">Default anomaly sensitivity</h3>
          <p className="text-sm text-slate-600">Expected share of anomalies: <span className="font-mono text-[#203959]" data-testid="settings-contamination-value">{(s.default_contamination * 100).toFixed(1)}%</span></p>
          <Slider data-testid="settings-contamination" className="mt-4 max-w-md" min={0.005} max={0.25} step={0.005} value={[s.default_contamination]} onValueChange={([v]) => setS({ ...s, default_contamination: v })} aria-label="Default anomaly sensitivity" />
        </div>
        <div>
          <h3 className="mb-3 font-semibold text-[#203959]">Default number of clusters</h3>
          <Select value={String(s.default_clusters)} onValueChange={(v) => setS({ ...s, default_clusters: Number(v) })}>
            <SelectTrigger data-testid="settings-clusters" className="max-w-xs bg-[#F1FCFA]"><SelectValue /></SelectTrigger>
            <SelectContent className="bg-white">{[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <SelectItem key={n} value={String(n)}>{n} clusters</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="flex items-start justify-between gap-6 border-t border-[#E1F4EF] pt-6">
          <div>
            <h3 className="font-semibold text-[#203959]">Allow AI-written explanations</h3>
            <p className="mt-1 text-sm text-slate-600">When on, the "Explain with AI" button sends only aggregated result summaries (never raw records) to an external AI model without asking each time. When off, you're asked for consent every time.</p>
          </div>
          <Switch data-testid="settings-ai-consent" checked={s.ai_insights_consent} onCheckedChange={(v) => setS({ ...s, ai_insights_consent: v })} aria-label="Allow AI explanations" />
        </div>
        <Button data-testid="settings-save" onClick={save} disabled={busy} className="bg-[#087D8C] hover:bg-[#066B78]">{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Save settings</Button>
      </div>
    </div>
  );
}
