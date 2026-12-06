"""One-off codemod: dark navy theme -> Aurora Mist light theme."""
import re
import sys
from pathlib import Path

SRC = Path("/app/frontend/src")
SOLID = re.compile(r"(?<![\w:-])bg-(blue|rose|indigo|emerald|sky|red)-(500|600|700)(?![\w/-])|(?<![\w:-])bg-\[#(087D8C|203959|43BA98)\](?![\w/-])")

CLASS_MAP = [
    # surfaces
    (r"bg-\[#050b14\]/(\d+)", r"bg-white/\1"),
    (r"via-\[#050b14\]/(\d+)", r"via-white/\1"),
    (r"to-\[#050b14\]", "to-[#F1FCFA]"),
    (r"bg-\[#050b14\]", "bg-[#F1FCFA]"),
    (r"text-\[#050b14\]", "text-white"),
    (r"bg-\[#0a1324\]/(\d+)", r"bg-white/\1"),
    (r"bg-\[#0a1324\]", "bg-white"),
    (r"hover:bg-\[#0f1c35\]", "hover:bg-[#EAF9F5]"),
    (r"bg-\[#0f1c35\]", "bg-[#F3FCFA]"),
    (r"hover:bg-\[#162544\]", "hover:bg-[#DBFAF6]"),
    (r"bg-\[#162544\]", "bg-[#EAF9F5]"),
    (r"bg-\[#16223b\]", "bg-[#E1F4EF]"),
    (r"bg-\[#1e2f52\]", "bg-[#CDEFE6]"),
    (r"bg-\[#070f1d\]", "bg-white"),
    (r"hover:border-\[#2d4474\]", "hover:border-[#43BA98]"),
    (r"border-\[#2d4474\]", "border-[#AAE7D2]"),
    (r"border-\[#334155\]", "border-[#AAE7D2]"),
    (r"border-\[#1e2f52\]", "border-[#CDEFE6]"),
    (r"border-\[#16223b\]", "border-[#E1F4EF]"),
    (r"divide-\[#16223b\]", "divide-[#E1F4EF]"),
    # brand
    (r"hover:bg-blue-700", "hover:bg-[#066B78]"),
    (r"bg-blue-600/(\d+)", r"bg-[#087D8C]/\1"),
    (r"bg-blue-600", "bg-[#087D8C]"),
    (r"hover:bg-indigo-700", "hover:bg-[#1a2f4a]"),
    (r"bg-indigo-600", "bg-[#203959]"),
    (r"ring-blue-500/(\d+)", r"ring-[#087D8C]/\1"),
    (r"border-blue-500", "border-[#087D8C]"),
    (r"border-sky-500/(\d+)", r"border-[#087D8C]/\1"),
    (r"border-sky-500", "border-[#087D8C]"),
    (r"border-sky-400", "border-[#087D8C]"),
    (r"bg-sky-950/(\d+)", "bg-[#DBFAF6]"),
    (r"hover:text-sky-300", "hover:text-[#066B78]"),
    (r"text-sky-(300|400)", "text-[#087D8C]"),
    (r"text-sky-100", "text-[#203959]"),
    # text
    (r"hover:text-white", "hover:text-[#087D8C]"),
    (r"hover:text-slate-400", "hover:text-slate-700"),
    (r"text-slate-600", "text-slate-§§400"),
    (r"text-slate-200", "text-[#203959]"),
    (r"text-slate-300", "text-slate-700"),
    (r"text-slate-400", "text-slate-600"),
    (r"border-slate-600", "border-slate-300"),
    # status colours
    (r"text-emerald-(300|400)", "text-[#23876B]"),
    (r"bg-emerald-950/(\d+)", "bg-[#AAE7D2]/40"),
    (r"border-emerald-500/(\d+)", "border-[#43BA98]/60"),
    (r"hover:text-rose-(200|300)", "hover:text-rose-700"),
    (r"hover:bg-rose-950/(\d+)", "hover:bg-rose-50"),
    (r"hover:bg-rose-700", "hover:bg-rose-700"),
    (r"text-rose-(300|400)", "text-rose-600"),
    (r"text-rose-200", "text-rose-700"),
    (r"bg-rose-950/(\d+)", "bg-rose-50"),
    (r"border-rose-500/(\d+)", "border-rose-300"),
    (r"bg-rose-400", "bg-rose-500"),
    (r"text-amber-(100|200|300)", "text-amber-700"),
    (r"bg-amber-950/(\d+)", "bg-amber-50"),
    (r"border-amber-500/(\d+)", "border-amber-300"),
    (r"text-indigo-(200|300|400)", "text-indigo-600"),
    (r"hover:bg-indigo-950/(\d+)", "hover:bg-indigo-50"),
    (r"border-indigo-500/(\d+)", "border-indigo-300"),
    (r"text-red-300", "text-red-600"),
    (r"hover:text-red-50", "hover:text-red-700"),
    (r"ring-red-400", "ring-red-400"),
    (r"bg-black/80", "bg-[#203959]/40"),
]

HEX_MAP = {
    "#38bdf8": "#087D8C", "#2563eb": "#087D8C", "#60a5fa": "#087D8C", "#34d399": "#43BA98",
    "#16223b": "#E1F4EF", "#1e2f52": "#CDEFE6", "#0a1324": "#ffffff", "#050b14": "#F1FCFA",
    "#162544": "#EAF9F5", "#0f1c35": "#F3FCFA", "#2d4474": "#AAE7D2", "#334155": "#AAE7D2", "#070f1d": "#ffffff",
}

STR = re.compile(r'(["\'`])((?:(?!\1).)*?)\1', re.S)


def fix_piece(s: str) -> str:
    if SOLID.search(s):
        return s
    return re.sub(r"(?<![\w:-])text-white(?![\w/-])", "text-[#203959]", s)


def fix_string(s: str) -> str:
    for pat, rep in CLASS_MAP:
        s = re.sub(r"(?<![\w-])" + pat + r"(?![\w-])", rep, s)
    parts = re.split(r"([\"'`])", s)
    return "".join(x if x in "\"'`" else fix_piece(x) for x in parts).replace("§§", "")


def process(text: str) -> str:
    text = STR.sub(lambda m: m.group(1) + fix_string(m.group(2)) + m.group(1), text)
    for a, b in HEX_MAP.items():
        text = re.sub(re.escape(a), b, text, flags=re.I)
    return text


if __name__ == "__main__":
    files = [p for p in SRC.rglob("*") if p.suffix in (".js", ".jsx") and "components/ui" not in str(p)]
    for p in files:
        old = p.read_text()
        new = process(old)
        if new != old:
            p.write_text(new)
            print("updated", p.relative_to(SRC))
    sys.exit(0)
