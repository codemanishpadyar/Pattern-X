import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useAuth } from "@clerk/react";
import { Bot, Minus, X, Send, Sparkles, RotateCcw, MessageCircleQuestion } from "lucide-react";
import { BACKEND_URL } from "@/lib/api";

export const WELCOME = "Hello! I'm PatternX Assistant. I can help you understand the platform, upload datasets, select machine learning algorithms and interpret your anomaly detection results. What would you like help with?";
export const SUGGESTED = [
  "How does PatternX work?", "How do I upload a dataset?", "Which algorithm should I choose?", "What is anomaly detection?",
  "What is Isolation Forest?", "How do I train my model?", "How can I understand the results?", "How do I download my report?",
];
const PAGE_NAMES = {
  "/": "Home", "/demo": "Live demo", "/dashboard": "Overview", "/dashboard/upload": "Upload", "/dashboard/explorer": "Data Explorer",
  "/dashboard/preprocess": "Preprocessing", "/dashboard/models": "Model Training", "/dashboard/anomaly": "Results",
  "/dashboard/patterns": "Pattern Discovery", "/dashboard/analytics": "Visualizations", "/dashboard/compare": "Compare",
  "/dashboard/reports": "Reports", "/dashboard/help": "Help Centre", "/dashboard/profile": "Profile", "/dashboard/settings": "Settings",
};
const PAGE_TIPS = {
  "/dashboard/upload": "How do I upload a dataset?", "/dashboard/models": "Which algorithm should I choose?",
  "/dashboard/anomaly": "Explain the results on this page", "/dashboard/preprocess": "Which preprocessing options should I use?",
  "/dashboard/analytics": "How do I read these charts?", "/dashboard/reports": "How do I download my report?",
};

/** Opens the assistant from anywhere: openAssistant() or openAssistant("question"). */
export const openAssistant = (question) => window.dispatchEvent(new CustomEvent("px-assistant", { detail: { question } }));

// Minimal, XSS-safe markdown: **bold**, `code`, bullet and numbered lists, paragraphs.
function inline(text) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) =>
    p.startsWith("**") && p.endsWith("**") ? <strong key={i} className="font-semibold text-[#203959]">{p.slice(2, -2)}</strong> :
      p.startsWith("`") && p.endsWith("`") ? <code key={i} className="rounded bg-[#DBFAF6] px-1 text-[12px]">{p.slice(1, -1)}</code> : <Fragment key={i}>{p}</Fragment>);
}
function Markdown({ text }) {
  const blocks = [];
  let list = null;
  text.split("\n").forEach((raw) => {
    const line = raw.trimEnd();
    const m = line.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/);
    if (m) {
      const type = m[1] ? "ol" : "ul";
      if (!list || list.type !== type) { list = { type, items: [] }; blocks.push(list); }
      list.items.push(m[2]);
    } else {
      list = null;
      if (line.trim()) blocks.push({ type: "p", text: line.replace(/^#+\s*/, "") });
    }
  });
  return (
    <div className="space-y-2">
      {blocks.map((b, i) => b.type === "p" ? <p key={i}>{inline(b.text)}</p> :
        b.type === "ul" ? <ul key={i} className="list-disc space-y-1 pl-4">{b.items.map((t, j) => <li key={j}>{inline(t)}</li>)}</ul> :
          <ol key={i} className="list-decimal space-y-1 pl-4">{b.items.map((t, j) => <li key={j}>{inline(t)}</li>)}</ol>)}
    </div>
  );
}

const newSession = () => (window.crypto?.randomUUID ? window.crypto.randomUUID() : `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

export default function Assistant() {
  const { isSignedIn, getToken } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState(() => localStorage.getItem("px_chat_session") || newSession());
  const loadedFor = useRef(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const path = location.pathname.replace(/\/$/, "") || "/";
  const pageName = PAGE_NAMES[path] || "PatternX";
  const tip = PAGE_TIPS[path];

  useEffect(() => { localStorage.setItem("px_chat_session", session); }, [session]);

  // Restore a signed-in user's stored conversation once per session.
  useEffect(() => {
    if (!open || !isSignedIn || loadedFor.current === session) return;
    loadedFor.current = session;
    (async () => {
      try {
        const t = await getToken();
        const r = await fetch(`${BACKEND_URL}/api/assistant/history?session_id=${encodeURIComponent(session)}`, { headers: { Authorization: `Bearer ${t}` } });
        if (r.ok) { const d = await r.json(); if (d.messages?.length) setMessages(d.messages.map((m) => ({ role: m.role, content: m.content }))); }
      } catch { /* history is optional */ }
    })();
  }, [open, isSignedIn, session, getToken]);

  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }); }, [messages, busy]);
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 150); }, [open]);

  const send = useCallback(async (text) => {
    const q = (text ?? input).trim();
    if (!q || busy) return;
    setInput("");
    const history = messages.slice(-8).map((m) => ({ role: m.role, content: m.content.slice(0, 3500) }));
    setMessages((m) => [...m, { role: "user", content: q }, { role: "assistant", content: "", pending: true }]);
    setBusy(true);
    const patch = (fn) => setMessages((m) => { const c = [...m]; c[c.length - 1] = fn(c[c.length - 1]); return c; });
    try {
      const headers = { "Content-Type": "application/json" };
      let url = `${BACKEND_URL}/api/assistant/public-chat`;
      let body = { message: q.slice(0, 1000), page: path, history };
      if (isSignedIn) {
        headers.Authorization = `Bearer ${await getToken()}`;
        url = `${BACKEND_URL}/api/assistant/chat`;
        body = { message: q.slice(0, 2000), page: path, session_id: session, dataset_id: path.startsWith("/dashboard") ? localStorage.getItem("px_dataset") : null };
      }
      const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
      if (!res.ok) {
        const msg = res.status === 429 ? "You're sending messages quickly – please wait a moment and try again." : res.status === 401 ? "Your session has expired. Please sign in again." : "Sorry, I couldn't answer just now. Please try again.";
        patch((last) => ({ ...last, content: msg, pending: false, error: true }));
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop();
        for (const p of parts) {
          const line = p.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          try {
            const ev = JSON.parse(line.slice(6));
            if (ev.delta) patch((last) => ({ ...last, content: last.content + ev.delta, pending: false }));
          } catch { /* ignore partial frame */ }
        }
      }
      patch((last) => ({ ...last, pending: false, content: last.content || "Sorry, I couldn't answer that. Try rephrasing, or open the Help Centre." }));
    } catch {
      patch((last) => ({ ...last, pending: false, error: true, content: "Network problem – check your connection and try again." }));
    } finally {
      setBusy(false);
    }
  }, [input, busy, messages, isSignedIn, getToken, path, session]);

  useEffect(() => {
    const h = (e) => { setOpen(true); if (e.detail?.question) setTimeout(() => send(e.detail.question), 200); };
    window.addEventListener("px-assistant", h);
    return () => window.removeEventListener("px-assistant", h);
  }, [send]);

  const reset = async () => {
    if (isSignedIn) {
      try { const t = await getToken(); await fetch(`${BACKEND_URL}/api/assistant/history?session_id=${encodeURIComponent(session)}`, { method: "DELETE", headers: { Authorization: `Bearer ${t}` } }); } catch { /* ignore */ }
    }
    setMessages([]); setSession(newSession()); loadedFor.current = null;
  };
  const close = () => { setOpen(false); reset(); };
  const showSuggestions = messages.length === 0;

  return (
    <>
      <AnimatePresence>
        {!open && (
          <motion.button key="launcher" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }}
            onClick={() => setOpen(true)} data-testid="assistant-launcher" aria-label="Open PatternX Assistant"
            className="px-glow fixed bottom-5 right-5 z-50 flex h-14 items-center gap-2 rounded-full bg-[#087D8C] pl-4 pr-5 text-white shadow-xl shadow-[#087D8C]/30 hover:bg-[#066B78]">
            <span className="relative flex h-6 w-6 items-center justify-center"><span className="px-pulse-ring absolute inset-0 rounded-full bg-[#43BA98]" /><Bot className="relative h-5 w-5" /></span>
            <span className="hidden text-sm font-semibold sm:inline">Need help?</span>
          </motion.button>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {open && (
          <motion.section key="panel" role="dialog" aria-label="PatternX Assistant" data-testid="assistant-panel"
            initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 24, scale: 0.98 }} transition={{ duration: 0.22 }}
            className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-white sm:inset-auto sm:bottom-5 sm:right-5 sm:h-[min(640px,calc(100vh-40px))] sm:w-[400px] sm:rounded-2xl sm:border sm:border-[#CDEFE6] sm:shadow-2xl sm:shadow-[#203959]/20">
            <header className="flex items-center gap-3 bg-[#203959] px-4 py-3 text-white">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#087D8C]"><Bot className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white">PatternX Assistant</p>
                <p className="flex items-center gap-1.5 truncate text-[11px] text-[#AAE7D2]"><span className="h-1.5 w-1.5 rounded-full bg-[#43BA98]" />Helping on: {pageName}</p>
              </div>
              <button onClick={reset} className="rounded-lg p-2 text-[#AAE7D2] hover:bg-white/10 hover:text-white" aria-label="Start a new conversation" title="New conversation" data-testid="assistant-reset"><RotateCcw className="h-4 w-4" /></button>
              <button onClick={() => setOpen(false)} className="rounded-lg p-2 text-[#AAE7D2] hover:bg-white/10 hover:text-white" aria-label="Minimize assistant" title="Minimize" data-testid="assistant-minimize"><Minus className="h-4 w-4" /></button>
              <button onClick={close} className="rounded-lg p-2 text-[#AAE7D2] hover:bg-white/10 hover:text-white" aria-label="Close assistant and clear conversation" title="Close" data-testid="assistant-close"><X className="h-4 w-4" /></button>
            </header>
            <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto bg-[#F3FCFA] px-4 py-4" data-testid="assistant-messages" aria-live="polite">
              <div className="flex gap-2">
                <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#087D8C] text-white"><Sparkles className="h-3.5 w-3.5" /></span>
                <div className="max-w-[85%] rounded-2xl rounded-tl-sm border border-[#E1F4EF] bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-700 shadow-sm" data-testid="assistant-welcome">{WELCOME}</div>
              </div>
              {messages.map((m, i) => m.role === "user" ? (
                <div key={i} className="flex justify-end"><div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-[#087D8C] px-3.5 py-2.5 text-sm text-white shadow-sm" data-testid="assistant-user-msg">{m.content}</div></div>
              ) : (
                <div key={i} className="flex gap-2">
                  <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#087D8C] text-white"><Sparkles className="h-3.5 w-3.5" /></span>
                  <div className={`max-w-[85%] rounded-2xl rounded-tl-sm border px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${m.error ? "border-rose-200 bg-rose-50 text-rose-700" : "border-[#E1F4EF] bg-white text-slate-700"}`} data-testid="assistant-bot-msg">
                    {m.pending && !m.content ? <span className="px-typing flex gap-1 py-1" data-testid="assistant-typing" aria-label="Assistant is typing"><span className="h-2 w-2 rounded-full bg-[#43BA98]" /><span className="h-2 w-2 rounded-full bg-[#43BA98]" /><span className="h-2 w-2 rounded-full bg-[#43BA98]" /></span> : <Markdown text={m.content} />}
                  </div>
                </div>
              ))}
              {showSuggestions && (
                <div className="pt-1" data-testid="assistant-suggestions">
                  <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500"><MessageCircleQuestion className="h-3.5 w-3.5" />Suggested questions</p>
                  <div className="flex flex-wrap gap-2">
                    {(tip ? [tip, ...SUGGESTED.filter((s) => s !== tip)] : SUGGESTED).map((s, i) => (
                      <button key={s} onClick={() => send(s)} data-testid={`assistant-suggestion-${i}`}
                        className="rounded-full border border-[#AAE7D2] bg-white px-3 py-1.5 text-left text-xs text-[#203959] transition-colors hover:border-[#087D8C] hover:bg-[#DBFAF6]">{s}</button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <form className="flex items-end gap-2 border-t border-[#E1F4EF] bg-white p-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
              <textarea ref={inputRef} rows={1} value={input} maxLength={isSignedIn ? 2000 : 1000} onChange={(e) => setInput(e.target.value)} data-testid="assistant-input"
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                placeholder="Ask about uploading, algorithms or results…" aria-label="Your question"
                className="max-h-28 min-h-[42px] flex-1 resize-none rounded-xl border border-[#CDEFE6] bg-[#F3FCFA] px-3 py-2.5 text-sm text-[#203959] outline-none placeholder:text-slate-400 focus:border-[#087D8C]" />
              <button type="submit" disabled={busy || !input.trim()} data-testid="assistant-send" aria-label="Send"
                className="flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-[#087D8C] text-white transition-colors hover:bg-[#066B78] disabled:opacity-40"><Send className="h-4 w-4" /></button>
            </form>
            <p className="bg-white px-4 pb-2 text-center text-[10px] text-slate-400">AI answers can be imperfect. The assistant can't change your data.</p>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
