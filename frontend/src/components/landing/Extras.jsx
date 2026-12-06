import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Loader2, Mail, Send } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { publicApi, errMsg } from "@/lib/api";
import { ErrorState, Loading, Logo } from "@/components/common";
import { ScoreHistogram, ClusterScatter, ClusterBars, useDemo } from "@/components/charts";
import { Section } from "@/components/landing/Sections";
import { scrollTo } from "@/components/landing/Hero";

export function DashboardPreview() {
  const { data, error, loading, reload } = useDemo();
  return (
    <Section id="preview" eyebrow="Sample dashboard preview" title="A live look at real results on a labelled sample dataset."
      text="These charts are computed by PatternX on the bundled sample dataset – the same engine that runs on your own uploads." className="bg-white/40">
      <div className="px-card p-4 sm:p-6" data-testid="dashboard-preview">
        {loading && <Loading label="Running the sample analysis…" />}
        {error && <ErrorState message={error} onRetry={reload} />}
        {data && (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="rounded-full border border-[#087D8C]/40 bg-[#DBFAF6] px-2.5 py-0.5 text-[#087D8C]">SAMPLE DATA</span>
              {data.dataset.name} · {data.anomaly.anomalies} anomalies · {data.clustering.k} clusters
            </div>
            <Tabs defaultValue="scores">
              <TabsList className="bg-[#F3FCFA]">
                <TabsTrigger data-testid="preview-tab-scores" value="scores">Anomaly scores</TabsTrigger>
                <TabsTrigger data-testid="preview-tab-scatter" value="scatter">Cluster map</TabsTrigger>
                <TabsTrigger data-testid="preview-tab-clusters" value="clusters">Cluster sizes</TabsTrigger>
              </TabsList>
              <TabsContent value="scores"><ScoreHistogram bins={data.anomaly.score_histogram} height={300} /></TabsContent>
              <TabsContent value="scatter"><ClusterScatter points={data.scatter} colorBy="status" height={300} /></TabsContent>
              <TabsContent value="clusters"><ClusterBars profiles={data.clustering.profiles} height={300} /></TabsContent>
            </Tabs>
            <div className="mt-4 text-right"><Link to="/demo" data-testid="preview-open-demo" className="text-sm text-[#087D8C] hover:text-[#066B78]">Open the full demo →</Link></div>
          </>
        )}
      </div>
    </Section>
  );
}

const FAQS = [
  ["What file formats are supported?", "CSV (comma, semicolon, tab or pipe separated) and Excel .xlsx files up to 50 MB and 300,000 rows. The first sheet of a workbook is used."],
  ["Does PatternX tell me if something is fraud?", "No. PatternX flags records as 'Anomaly Detected' or 'Requires Investigation'. These are statistically unusual and deserve a human look – they are never a determination of wrongdoing."],
  ["How are anomalies explained?", "For every flagged record, PatternX lists the features that deviate most from the dataset's median, measured in robust spread units, and mentions rare category values."],
  ["Who can see my data?", "Only you. Every dataset, analysis and report is tied to your account and checked on every request. Files are kept in private storage."],
  ["Is my data sent to an AI service?", "Not by default. Insights are rule-based from computed statistics. If you opt in, only aggregated summary numbers (never raw records) are sent to generate an AI-written explanation, clearly labelled as such."],
  ["How large can a dataset be for analysis?", "Very large files are analysed on a random sample of up to 50,000 rows to keep results fast; PatternX tells you when sampling was applied."],
];

export function FAQ() {
  return (
    <Section id="faq" eyebrow="Frequently asked questions" title="Answers before you upload.">
      <Accordion type="single" collapsible className="max-w-3xl">
        {FAQS.map(([q, a], i) => (
          <AccordionItem key={q} value={`f${i}`} className="border-[#CDEFE6]">
            <AccordionTrigger data-testid={`faq-item-${i}`} className="text-left text-base text-[#203959] hover:no-underline">{q}</AccordionTrigger>
            <AccordionContent className="text-sm text-slate-600">{a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </Section>
  );
}

export function Contact() {
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !/^\S+@\S+\.\S+$/.test(form.email) || form.message.trim().length < 5) {
      return toast.error("Please enter your name, a valid email and a message of at least 5 characters.");
    }
    setBusy(true);
    try {
      const { data } = await publicApi.post("/contact", form);
      toast.success(data.message);
      setForm({ name: "", email: "", message: "" });
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section id="contact" eyebrow="Contact" title="Questions about your data? Talk to us." className="bg-white/40">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr]">
        <div className="space-y-4 text-slate-600">
          <p>Tell us about your use case, dataset size or deployment needs and we'll get back to you.</p>
          <p className="flex items-center gap-2 text-slate-700"><Mail className="h-4 w-4 text-[#087D8C]" /> Messages are stored securely and reviewed by our team.</p>
        </div>
        <form onSubmit={submit} className="px-card grid gap-4 p-6" data-testid="contact-form" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm text-slate-700">Name
              <Input data-testid="contact-name" value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} className="bg-[#F1FCFA]" />
            </label>
            <label className="grid gap-1.5 text-sm text-slate-700">Email
              <Input data-testid="contact-email" type="email" value={form.email} maxLength={120} onChange={(e) => setForm({ ...form, email: e.target.value })} className="bg-[#F1FCFA]" />
            </label>
          </div>
          <label className="grid gap-1.5 text-sm text-slate-700">Message
            <Textarea data-testid="contact-message" rows={5} value={form.message} maxLength={2000} onChange={(e) => setForm({ ...form, message: e.target.value })} className="bg-[#F1FCFA]" />
          </label>
          <Button data-testid="contact-submit" type="submit" disabled={busy} className="justify-self-start rounded-full bg-[#087D8C] hover:bg-[#066B78]">
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />} Send message
          </Button>
        </form>
      </div>
    </Section>
  );
}

export function Footer() {
  const cols = [
    ["Product", [["Features", "features"], ["How it works", "how"], ["ML capabilities", "ml"], ["Preview", "preview"]]],
    ["Company", [["About", "about"], ["Benefits", "benefits"], ["FAQ", "faq"], ["Contact", "contact"]]],
  ];
  return (
    <footer className="border-t border-[#E1F4EF] bg-[#F1FCFA]">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-4 lg:px-8">
        <div className="md:col-span-2">
          <Logo />
          <p className="mt-4 max-w-sm text-sm text-slate-500">AI-powered anomaly detection and pattern discovery for structured data.</p>
        </div>
        {cols.map(([h, links]) => (
          <div key={h}>
            <h4 className="text-sm font-semibold text-[#203959]">{h}</h4>
            <ul className="mt-4 space-y-2 text-sm">
              {links.map(([l, id]) => <li key={id}><button data-testid={`footer-link-${id}`} onClick={() => scrollTo(id)} className="text-slate-600 hover:text-[#087D8C]">{l}</button></li>)}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-[#E1F4EF] py-5 text-center text-xs text-slate-400">
        © {new Date().getFullYear()} PatternX ·{" "}
        <Link to="/demo" className="hover:text-slate-700" data-testid="footer-demo">Demo</Link> ·{" "}
        <Link to="/sign-in" className="hover:text-slate-700" data-testid="footer-sign-in">Sign in</Link>
      </div>
    </footer>
  );
}
