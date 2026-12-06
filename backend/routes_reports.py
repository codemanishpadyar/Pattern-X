import io
import re
import uuid
from datetime import datetime

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402
from fastapi import APIRouter, Depends, HTTPException  # noqa: E402
from fastapi.responses import Response  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402
from reportlab.lib import colors  # noqa: E402
from reportlab.lib.pagesizes import A4  # noqa: E402
from reportlab.lib.styles import getSampleStyleSheet  # noqa: E402
from reportlab.lib.units import cm  # noqa: E402
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle  # noqa: E402
from xml.sax.saxutils import escape  # noqa: E402
from starlette.concurrency import run_in_threadpool  # noqa: E402

from core import APP_NAME, current_user, db, get_object, logger, now_iso, put_object, rate_limit  # noqa: E402
from routes_analysis import _safe_cell  # noqa: E402
from routes_dashboard import latest_runs  # noqa: E402
from routes_datasets import get_owned_dataset  # noqa: E402

router = APIRouter(prefix="/api/reports", tags=["reports"])
MIME = {"pdf": "application/pdf", "csv": "text/csv",
        "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}
NAVY, BLUE = colors.HexColor("#203959"), colors.HexColor("#087D8C")


class ReportIn(BaseModel):
    dataset_id: str = Field(..., max_length=64)
    format: str = Field("pdf", pattern="^(pdf|csv|xlsx)$")
    anomaly_run_id: str | None = Field(None, max_length=64)
    cluster_run_id: str | None = Field(None, max_length=64)


def _chart(fn):
    fig, ax = plt.subplots(figsize=(6.4, 2.8), dpi=110)
    fn(ax)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    fig.tight_layout()
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    plt.close(fig)
    buf.seek(0)
    return Image(buf, width=16 * cm, height=7 * cm)


def _table(rows, widths=None):
    t = Table(rows, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), NAVY), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                           ("FONTSIZE", (0, 0), (-1, -1), 8), ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#cbd5e1")),
                           ("VALIGN", (0, 0), (-1, -1), "TOP"),
                           ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#EEFBF8")])]))
    return t


def build_pdf(ctx):
    ss = getSampleStyleSheet()
    h1, h2, body = ss["Title"], ss["Heading2"], ss["BodyText"]
    small = ss["BodyText"].clone("small", fontSize=7.5, leading=9)
    P = lambda t, s=body: Paragraph(escape(str(t)), s)  # noqa: E731
    ds, q, a, c = ctx["dataset"], ctx["dataset"]["quality"], ctx["anomaly"], ctx["cluster"]
    el = [P("PatternX Analysis Report", h1), P(f"Dataset: {ds['dataset_name']}"),
          P(f"Generated: {ctx['generated']} UTC · Records: {ds['row_count']:,} · Columns: {ds['column_count']}"), Spacer(1, 10),
          P("Data quality summary", h2),
          _table([["Quality score", "Missing values", "Duplicate rows", "Empty columns"],
                  [f"{q['quality_score']}/100", f"{q['total_missing']:,} ({q['missing_pct']}%)", f"{q['duplicate_rows']:,}", str(len(q['empty_columns']))]])]
    el += [P("• " + i, small) for i in q["issues"][:8]]
    pp = ds.get("preprocessing")
    el += [P("Preprocessing", h2)]
    if pp:
        el += [P(f"This dataset is a preprocessed copy of '{ds.get('parent_dataset_name', 'the original upload')}'. The original is unchanged.", small)]
        el += [P("• " + st, small) for st in pp.get("steps", [])]
    else:
        el += [P("No saved preprocessing was applied to this dataset.", small)]
    if a:
        el += [P("Automatic handling during training: " + a["summary"].get("missing_strategy", ""), small)]
    if a:
        s = a["summary"]
        el += [P(f"Anomaly detection ({a['algorithm']})", h2),
               P(f"Analysed {s['total_records']:,} records on {a['completed_at'][:16].replace('T', ' ')} using {len(s['features'])} numeric "
                 f"and {len(s['categorical_features'])} categorical features (expected anomaly share {s['contamination']})."),
               _table([["Normal", "Requires Investigation", "Anomaly Detected", "Anomaly %"],
                       [f"{s['normal']:,}", f"{s['investigate']:,}", f"{s['anomalies']:,}", f"{s['anomaly_pct']}%"]]), Spacer(1, 6)]

        def hist(ax):
            bins = [b["bin"] for b in s["score_histogram"]]
            ax.bar(bins, [b["normal"] for b in s["score_histogram"]], color="#43BA98", label="Normal")
            ax.bar(bins, [b["investigate"] for b in s["score_histogram"]], bottom=[b["normal"] for b in s["score_histogram"]], color="#fbbf24", label="Requires Investigation")
            ax.bar(bins, [b["anomaly"] for b in s["score_histogram"]], bottom=[b["normal"] + b["investigate"] for b in s["score_histogram"]], color="#f43f5e", label="Anomaly Detected")
            ax.set_title("Anomaly score distribution", fontsize=9)
            ax.tick_params(labelsize=6, axis="x", rotation=60)
            ax.legend(fontsize=6)
        el.append(_chart(hist))
        fd = s.get("feature_deviation") or []
        if fd:
            def dev(ax):
                names = [f["feature"][:14] for f in fd[:8]]
                xs = range(len(names))
                ax.bar([x - 0.2 for x in xs], [f["normal_mean_deviation"] for f in fd[:8]], width=0.4, color="#43BA98", label="Normal")
                ax.bar([x + 0.2 for x in xs], [f["anomalous_mean_deviation"] for f in fd[:8]], width=0.4, color="#f43f5e", label="Anomalous")
                ax.set_xticks(list(xs))
                ax.set_xticklabels(names, fontsize=6, rotation=30)
                ax.set_title("Normal vs anomalous – average deviation from typical values", fontsize=9)
                ax.legend(fontsize=6)
            el.append(_chart(dev))
        el.append(P("Interpretation: the anomaly score runs from 0 (typical) to 1 (most unusual in this dataset). Records marked "
                    "'Anomaly Detected' crossed the model threshold; 'Requires Investigation' records are just below it. "
                    "Each flagged record should be reviewed by a person before any decision is made.", small))
        rows = [["Record", "Score", "Status", "Explanation"]] + [
            [r["record_reference"], f"{r['anomaly_score']:.3f}", r["anomaly_status"], P(r["explanation"][:400], small)] for r in ctx["top"][:25]]
        el += [P("Top flagged records", h2), _table(rows, [2 * cm, 1.5 * cm, 3.2 * cm, 10.3 * cm])]
    if c:
        s = c["summary"]
        el += [P(f"Pattern discovery ({c['algorithm']})", h2),
               P(f"{s['k']} clusters over {s['total_records']:,} records · silhouette {s['silhouette']}.")]
        el.append(_chart(lambda ax: (ax.bar([f"Cluster {p['cluster']}" for p in s["profiles"]], [p["size"] for p in s["profiles"]], color="#087D8C"),
                                     ax.set_title("Records per cluster", fontsize=9), ax.tick_params(labelsize=7))))
        el.append(_table([["Cluster", "Records", "Share", "Description"]] + [
            [str(p["cluster"]), f"{p['size']:,}", f"{p['pct']}%", P(p["description"], small)] for p in s["profiles"]],
            [1.6 * cm, 2 * cm, 1.6 * cm, 11.8 * cm]))
    el += [P("Key insights", h2)] + [P("• " + i, small) for i in ctx["insights"]]
    el += [Spacer(1, 10), P("Flagged records indicate unusual behaviour requiring human investigation. They are not a determination of wrongdoing.", small)]
    buf = io.BytesIO()
    SimpleDocTemplate(buf, pagesize=A4, leftMargin=1.8 * cm, rightMargin=1.8 * cm, topMargin=1.5 * cm, bottomMargin=1.5 * cm,
                      title="PatternX Report").build(el)
    return buf.getvalue()


def _frames(ctx):
    ds, q, a, c = ctx["dataset"], ctx["dataset"]["quality"], ctx["anomaly"], ctx["cluster"]
    summary = [("Dataset", ds["dataset_name"]), ("Generated (UTC)", ctx["generated"]), ("Records", ds["row_count"]),
               ("Columns", ds["column_count"]), ("Quality score", q["quality_score"]), ("Missing values", q["total_missing"]),
               ("Duplicate rows", q["duplicate_rows"])]
    if a:
        s = a["summary"]
        summary += [("Anomaly algorithm", a["algorithm"]), ("Execution seconds", s.get("execution_seconds")), ("Anomaly analysis date", a["completed_at"]), ("Records analysed", s["total_records"]), ("Normal", s["normal"]),
                    ("Requires Investigation", s["investigate"]), ("Anomaly Detected", s["anomalies"]), ("Anomaly %", s["anomaly_pct"])]
    if c:
        summary += [("Clustering algorithm", c["algorithm"]), ("Clusters", c["summary"]["k"]), ("Silhouette", c["summary"]["silhouette"])]
    frames = {"Summary": pd.DataFrame(summary, columns=["Metric", "Value"]),
              "Data Quality": pd.DataFrame([{"Column": x["name"], "Type": x["type"], "Missing": x["missing"], "Missing %": x["missing_pct"],
                                             "Unique": x["unique"]} for x in ds["columns"]]),
              "Insights": pd.DataFrame({"Insight": ctx["insights"]})}
    if a:
        frames["Anomalies"] = pd.DataFrame([{"Record": r["record_reference"], "Score": r["anomaly_score"], "Status": r["anomaly_status"],
                                             "Explanation": r["explanation"], **r["values"]} for r in ctx["top"]])
    if c:
        frames["Clusters"] = pd.DataFrame([{"Cluster": p["cluster"], "Records": p["size"], "Share %": p["pct"], "Description": p["description"]}
                                           for p in c["summary"]["profiles"]])
    return {k: v.map(_safe_cell) for k, v in frames.items()}


def build_csv(ctx):
    buf = io.StringIO()
    for name, df in _frames(ctx).items():
        buf.write(f"# {name}\n")
        df.to_csv(buf, index=False)
        buf.write("\n")
    return buf.getvalue().encode("utf-8-sig")


def build_xlsx(ctx):
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as w:
        for name, df in _frames(ctx).items():
            df.to_excel(w, sheet_name=name, index=False)
            ws = w.sheets[name]
            for col in ws.columns:
                ws.column_dimensions[col[0].column_letter].width = min(60, max(12, max(len(str(c.value or "")) for c in col[:50]) + 2))
    return buf.getvalue()


async def _pick_run(run_id, kind, ds_id, user):
    if run_id:
        r = await db.analysis_runs.find_one({"id": run_id, "user_id": user["user_id"], "dataset_id": ds_id,
                                             "analysis_type": kind, "status": "completed"}, {"_id": 0})
        if not r:
            raise HTTPException(status_code=404, detail="Selected analysis not found for this dataset.")
        return r
    runs = await latest_runs(user["user_id"], kind, ds_id)
    return runs[0] if runs else None


@router.post("/generate", status_code=201, dependencies=[Depends(rate_limit("report", 15))])
async def generate(body: ReportIn, user: dict = Depends(current_user)):
    ds = await get_owned_dataset(body.dataset_id, user)
    a = await _pick_run(body.anomaly_run_id, "anomaly", ds["id"], user)
    c = await _pick_run(body.cluster_run_id, "clustering", ds["id"], user)
    if not a and not c:
        raise HTTPException(status_code=409, detail="Run anomaly detection or pattern discovery on this dataset before generating a report.")
    top = []
    if a:
        top = await db.anomaly_results.find({"analysis_run_id": a["id"], "user_id": user["user_id"],
                                             "anomaly_status": {"$ne": "Normal"}}, {"_id": 0}).sort("anomaly_score", -1).limit(500).to_list(500)
    insights = (a["summary"]["insights"] if a else []) + (c["summary"]["insights"] if c else [])
    ctx = {"dataset": ds, "anomaly": a, "cluster": c, "top": top, "insights": insights,
           "generated": datetime.utcnow().strftime("%Y-%m-%d %H:%M")}
    try:
        data = await run_in_threadpool({"pdf": build_pdf, "csv": build_csv, "xlsx": build_xlsx}[body.format], ctx)
    except Exception:
        logger.exception("Report build failed")
        raise HTTPException(status_code=500, detail="We couldn't build the report. Please try again.")
    rid = str(uuid.uuid4())
    path = f"{APP_NAME}/reports/{user['user_id']}/{rid}.{body.format}"
    try:
        res = await run_in_threadpool(put_object, path, data, MIME[body.format])
    except Exception:
        logger.exception("Report storage failed")
        raise HTTPException(status_code=503, detail="File storage is temporarily unavailable. Please try again shortly.")
    stem = re.sub(r"_+", "_", "".join(ch if ch.isalnum() else "_" for ch in ds["dataset_name"]))[:40].strip("_")
    doc = {"id": rid, "user_id": user["user_id"], "dataset_id": ds["id"], "dataset_name": ds["dataset_name"],
           "analysis_run_id": a["id"] if a else None, "cluster_run_id": c["id"] if c else None,
           "report_name": f"PatternX_{stem}_{datetime.utcnow().strftime('%Y%m%d_%H%M')}.{body.format}",
           "format": body.format, "storage_reference": res.get("path", path), "size_bytes": len(data),
           "is_deleted": False, "created_at": now_iso()}
    await db.reports.insert_one(doc)
    return {k: v for k, v in doc.items() if k not in ("_id", "storage_reference", "user_id")}


@router.get("")
async def list_reports(user: dict = Depends(current_user)):
    return await db.reports.find({"user_id": user["user_id"], "is_deleted": False},
                                 {"_id": 0, "storage_reference": 0, "user_id": 0}).sort("created_at", -1).to_list(500)


@router.get("/{report_id}/download")
async def download(report_id: str, user: dict = Depends(current_user)):
    r = await db.reports.find_one({"id": report_id, "user_id": user["user_id"], "is_deleted": False}, {"_id": 0})
    if not r:
        raise HTTPException(status_code=404, detail="Report not found.")
    try:
        data = await run_in_threadpool(get_object, r["storage_reference"])
    except Exception:
        logger.exception("Report download failed")
        raise HTTPException(status_code=503, detail="The report file couldn't be retrieved right now. Please try again.")
    return Response(content=data, media_type=MIME[r["format"]],
                    headers={"Content-Disposition": f'attachment; filename="{r["report_name"]}"'})


@router.delete("/{report_id}")
async def delete_report(report_id: str, user: dict = Depends(current_user)):
    res = await db.reports.update_one({"id": report_id, "user_id": user["user_id"], "is_deleted": False}, {"$set": {"is_deleted": True}})
    if not res.matched_count:
        raise HTTPException(status_code=404, detail="Report not found.")
    return {"deleted": True}
