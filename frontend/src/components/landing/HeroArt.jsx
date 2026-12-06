import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ScanSearch } from "lucide-react";

/* ---------- Animated background: connected data particles, aurora light, waves, math symbols ---------- */
function ParticleNetwork() {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    let w = 0, h = 0, raf = 0, visible = true, pts = [];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const seed = (n) => { const x = Math.sin(n * 9301 + 49297) * 233280; return x - Math.floor(x); };
    const resize = () => {
      const r = canvas.parentElement.getBoundingClientRect();
      w = r.width; h = r.height;
      canvas.width = w * dpr; canvas.height = h * dpr;
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = w < 768 ? 26 : 58;
      pts = Array.from({ length: n }, (_, i) => ({
        x: seed(i + 1) * w, y: seed(i + 101) * h, vx: (seed(i + 201) - 0.5) * 0.28, vy: (seed(i + 301) - 0.5) * 0.28,
        r: 1.2 + seed(i + 401) * 1.8, mint: seed(i + 501) > 0.6,
      }));
    };
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const max = w < 768 ? 95 : 130;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        for (let j = i + 1; j < pts.length; j++) {
          const b = pts[j], dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
          if (d < max) {
            ctx.strokeStyle = `rgba(8,125,140,${0.16 * (1 - d / max)})`;
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
      }
      for (const p of pts) {
        ctx.beginPath();
        ctx.fillStyle = p.mint ? "rgba(67,186,152,0.65)" : "rgba(8,125,140,0.5)";
        ctx.shadowColor = p.mint ? "rgba(67,186,152,0.8)" : "rgba(8,125,140,0.6)";
        ctx.shadowBlur = 8;
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      }
    };
    const step = () => {
      if (visible && !document.hidden) {
        for (const p of pts) {
          p.x += p.vx; p.y += p.vy;
          if (p.x < 0 || p.x > w) p.vx *= -1;
          if (p.y < 0 || p.y > h) p.vy *= -1;
        }
        draw();
      }
      raf = requestAnimationFrame(step);
    };
    resize();
    draw();
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0 });
    io.observe(canvas);
    window.addEventListener("resize", resize);
    if (!reduce) raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); io.disconnect(); window.removeEventListener("resize", resize); };
  }, [reduce]);
  return <canvas ref={ref} className="absolute inset-0" aria-hidden="true" />;
}

const SYMBOLS = [["σ", "8%", "70%", 0], ["Σx", "22%", "88%", -4], ["μ", "46%", "80%", -8], ["ƒ(x)", "62%", "92%", -2], ["∂", "78%", "74%", -10], ["x̄", "90%", "86%", -6], ["ρ", "34%", "95%", -12]];

export function HeroBackground() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div className="px-aurora absolute -left-32 -top-40 h-[480px] w-[480px] rounded-full bg-[#AAE7D2]/50 blur-3xl" />
      <div className="px-aurora absolute -right-24 top-10 h-[420px] w-[420px] rounded-full bg-[#DBFAF6] blur-3xl" style={{ animationDelay: "-5s" }} />
      <div className="px-aurora absolute bottom-0 left-1/3 h-[300px] w-[520px] rounded-full bg-[#087D8C]/10 blur-3xl" style={{ animationDelay: "-10s" }} />
      <div className="grid-bg absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
      <ParticleNetwork />
      {SYMBOLS.map(([t, left, top, delay]) => (
        <span key={t} className="px-symbol absolute font-mono text-lg text-[#087D8C]/40" style={{ left, top, animationDelay: `${delay}s` }}>{t}</span>
      ))}
      <svg className="absolute bottom-0 left-0 h-24 w-[200%] px-wave" viewBox="0 0 2400 100" preserveAspectRatio="none">
        <path d="M0 60 Q150 20 300 60 T600 60 T900 60 T1200 60 T1500 60 T1800 60 T2100 60 T2400 60 V100 H0 Z" fill="rgba(170,231,210,0.35)" />
        <path d="M0 75 Q150 45 300 75 T600 75 T900 75 T1200 75 T1500 75 T1800 75 T2100 75 T2400 75 V100 H0 Z" fill="rgba(219,250,246,0.9)" />
      </svg>
    </div>
  );
}

/* ---------- Anomaly-detection storyboard: points → clusters → outliers → scan → flagged ---------- */
const rnd = (n) => { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
const gauss = (n) => (rnd(n) + rnd(n + 0.5) + rnd(n + 0.25) - 1.5) * 1.3;
const CLUSTERS = [[105, 100, 30, 22], [290, 88, 26, 20], [205, 212, 34, 18]];
const POINTS = CLUSTERS.flatMap(([cx, cy, sx, sy], c) => Array.from({ length: 20 }, (_, i) => {
  const k = c * 100 + i;
  return { id: k, sx: 20 + rnd(k + 7) * 360, sy: 20 + rnd(k + 13) * 240, x: cx + gauss(k) * sx * 0.4, y: cy + gauss(k + 50) * sy * 0.4 };
}));
const OUTLIERS = [{ id: "o1", x: 40, y: 250, s: 0.81 }, { id: "o2", x: 345, y: 232, s: 0.94 }, { id: "o3", x: 355, y: 40, s: 0.77 }];
const PHASES = ["Loading data points", "Learning normal patterns", "New records arriving", "Scanning for unusual records", "Unusual pattern detected"];
const DURATIONS = [1300, 1900, 1100, 2300, 3600];

export function AnomalyScanner() {
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState(reduce ? 4 : 0);
  const [cycle, setCycle] = useState(0);
  useEffect(() => {
    if (reduce) { setPhase(4); return undefined; }
    const t = setTimeout(() => {
      if (phase === 4) { setPhase(0); setCycle((c) => c + 1); } else setPhase(phase + 1);
    }, DURATIONS[phase]);
    return () => clearTimeout(t);
  }, [phase, reduce]);
  const flagged = phase >= 4;
  const top = OUTLIERS[1];
  return (
    <div className="relative" role="img" aria-label="Animation: data points form clusters, a scan highlights three unusual points outside the clusters">
      <div className="absolute -inset-6 rounded-[2rem] bg-[#087D8C]/10 blur-3xl" />
      <div className="relative overflow-hidden rounded-2xl border border-[#CDEFE6] bg-white/90 p-5 shadow-2xl shadow-[#203959]/10 backdrop-blur-xl" data-testid="hero-scanner">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">PatternX · how it works</p>
            <p className="font-display text-sm font-semibold text-[#203959]">Anomaly detection, step by step</p>
          </div>
          <AnimatePresence mode="wait">
            <motion.span key={phase} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium ${flagged ? "border-rose-200 bg-rose-50 text-rose-600" : "border-[#AAE7D2] bg-[#F3FCFA] text-[#087D8C]"}`} data-testid="hero-scanner-phase">
              {phase === 3 ? <ScanSearch className="h-3 w-3" /> : <span className={`h-1.5 w-1.5 rounded-full ${flagged ? "bg-rose-500" : "bg-[#43BA98]"}`} />}{PHASES[phase]}
            </motion.span>
          </AnimatePresence>
        </div>
        <svg viewBox="0 0 400 290" className="h-auto w-full rounded-xl bg-gradient-to-br from-[#F3FCFA] to-white">
          <defs>
            <linearGradient id="scan" x1="0" x2="1"><stop offset="0" stopColor="#43BA98" stopOpacity="0" /><stop offset="0.85" stopColor="#43BA98" stopOpacity="0.35" /><stop offset="1" stopColor="#087D8C" stopOpacity="0.9" /></linearGradient>
          </defs>
          {[58, 116, 174, 232].map((y) => <line key={y} x1="0" x2="400" y1={y} y2={y} stroke="#E1F4EF" strokeWidth="1" />)}
          {CLUSTERS.map(([cx, cy, sx, sy], i) => (
            <motion.ellipse key={`${cycle}-c${i}`} cx={cx} cy={cy} rx={sx + 14} ry={sy + 14} fill="rgba(170,231,210,0.18)" stroke="#43BA98" strokeDasharray="4 4" strokeWidth="1.2"
              initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: phase >= 1 ? 1 : 0, scale: phase >= 1 ? 1 : 0.6 }} transition={{ duration: 0.8, delay: phase === 1 ? 0.6 + i * 0.15 : 0 }} style={{ transformOrigin: `${cx}px ${cy}px` }} />
          ))}
          {POINTS.map((p, i) => (
            <motion.circle key={`${cycle}-${p.id}`} r="3.4" fill="#087D8C"
              initial={{ cx: p.sx, cy: p.sy, opacity: 0 }}
              animate={phase >= 1 ? { cx: p.x, cy: p.y, opacity: 0.85 } : { cx: p.sx, cy: p.sy, opacity: 0.7 }}
              transition={phase >= 1 ? { duration: 1.2, delay: (i % 20) * 0.015, ease: [0.22, 1, 0.36, 1] } : { duration: 0.4, delay: i * 0.015 }} />
          ))}
          {OUTLIERS.map((o, i) => {
            const show = phase >= 2;
            const hit = phase >= 4;
            return (
              <g key={`${cycle}-${o.id}`}>
                {hit && !reduce && <motion.circle cx={o.x} cy={o.y} r="6" fill="none" stroke="#E5484D" strokeWidth="1.5" initial={{ r: 6, opacity: 0.8 }} animate={{ r: 16, opacity: 0 }} transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.2 }} />}
                <motion.circle cx={o.x} cy={o.y} initial={{ r: 0, opacity: 0 }}
                  animate={{ r: show ? (hit ? 5.5 : 4) : 0, opacity: show ? 1 : 0, fill: hit ? "#E5484D" : "#087D8C" }}
                  transition={{ duration: 0.5, delay: phase === 2 ? i * 0.25 : phase === 4 ? (o.x / 400) * 0.2 : 0 }} />
              </g>
            );
          })}
          {phase === 3 && !reduce && (
            <motion.g initial={{ x: -60 }} animate={{ x: 400 }} transition={{ duration: 2.1, ease: "easeInOut" }}>
              <rect x="0" y="0" width="60" height="290" fill="url(#scan)" />
              <line x1="60" x2="60" y1="0" y2="290" stroke="#087D8C" strokeWidth="1.5" />
            </motion.g>
          )}
          <AnimatePresence>
            {flagged && (
              <motion.g key={`label-${cycle}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, delay: 0.3 }}>
                <line x1={top.x - 4} y1={top.y - 6} x2={top.x - 30} y2={top.y - 40} stroke="#203959" strokeWidth="1" />
                <rect x={top.x - 178} y={top.y - 74} width="150" height="40" rx="8" fill="#203959" />
                <text x={top.x - 168} y={top.y - 57} fill="#AAE7D2" fontSize="9" fontFamily="JetBrains Mono, monospace">UNUSUAL PATTERN</text>
                <text x={top.x - 168} y={top.y - 43} fill="#ffffff" fontSize="10" fontFamily="IBM Plex Sans, sans-serif">score {top.s} · needs review</text>
              </motion.g>
            )}
          </AnimatePresence>
        </svg>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[["Normal groups", phase >= 1 ? "3" : "–", "text-[#087D8C]"], ["Records", phase >= 2 ? "63" : "60", "text-[#203959]"], ["Unusual", flagged ? "3" : "–", "text-rose-600"]].map(([l, v, c]) => (
            <div key={l} className="rounded-lg border border-[#E1F4EF] bg-white p-2"><p className="text-[10px] uppercase tracking-wider text-slate-500">{l}</p><p className={`font-mono text-base ${c}`}>{v}</p></div>
          ))}
        </div>
        <p className="mt-2 text-center text-[10px] text-slate-400">Illustration of the method – real results come from your own data.</p>
      </div>
    </div>
  );
}
