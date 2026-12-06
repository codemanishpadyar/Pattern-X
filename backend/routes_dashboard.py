import asyncio
from collections import defaultdict

import numpy as np
import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field
from starlette.concurrency import run_in_threadpool

import ml
from core import SAMPLE_DIR, SAMPLES, clean_value, current_user, db, now_iso, rate_limit
from routes_datasets import get_owned_dataset, load_frame

router = APIRouter(prefix="/api", tags=["dashboard"])


async def latest_runs(user_id: str, kind: str, dataset_id: str | None = None):
    q = {"user_id": user_id, "analysis_type": kind, "status": "completed"}
    if dataset_id:
        q["dataset_id"] = dataset_id
    live = {d["id"] for d in await db.datasets.find({"user_id": user_id, "is_deleted": False}, {"id": 1}).to_list(1000)}
    runs = await db.analysis_runs.find(q, {"_id": 0, "summary.elbow": 0, "summary.feature_deviation": 0, "summary.overall_means": 0,
                                           "summary.label_evaluation": 0}).sort("completed_at", -1).to_list(500)
    out = {}
    for r in runs:
        if r["dataset_id"] in live and r["dataset_id"] not in out:
            out[r["dataset_id"]] = r
    return list(out.values())


def trend(view: pd.DataFrame, date_col: str | None):
    if not date_col or date_col not in view.columns:
        return []
    d = pd.DataFrame({"date": view[date_col]})
    has_status = "anomaly_status" in view.columns
    if has_status:
        d["anom"] = (view["anomaly_status"] == "Anomaly Detected").astype(int)
    d = d.dropna(subset=["date"])
    if d.empty:
        return []
    span = (d["date"].max() - d["date"].min()).days
    freq = "D" if span <= 90 else "W" if span <= 540 else "MS"
    g = d.set_index("date").sort_index().resample(freq)
    out = pd.DataFrame({"records": g.size()})
    if has_status:
        out["anomalies"] = g["anom"].sum()
    out = out.fillna(0)
    return [{"period": i.strftime("%Y-%m-%d"), **{k: int(v) for k, v in r.items()}} for i, r in out.iterrows()]


def _first_date(types):
    return next((c for c, t in types.items() if t == "datetime"), None)


# ---------- Auth helpers ----------
@router.get("/auth/me")
async def me(user: dict = Depends(current_user)):
    return user


@router.post("/auth/logout")
async def logout(user: dict = Depends(current_user)):
    return {"ok": True, "message": "Session ended. Sign-out is completed by the client."}


class ProfileIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    organization: str = Field("", max_length=120)
    job_title: str = Field("", max_length=80)


@router.put("/profile")
async def update_profile(body: ProfileIn, user: dict = Depends(current_user)):
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {**{k: v.strip() for k, v in body.model_dump().items()}, "name_confirmed": True}})
    return await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0})


class SettingsIn(BaseModel):
    default_contamination: float = Field(0.05, ge=0.005, le=0.25)
    default_clusters: int = Field(4, ge=2, le=10)
    ai_insights_consent: bool = False


@router.put("/settings")
async def update_settings(body: SettingsIn, user: dict = Depends(current_user)):
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"settings": body.model_dump()}})
    return body.model_dump()


# ---------- Dashboard ----------
@router.get("/dashboard/overview")
async def overview(user: dict = Depends(current_user)):
    uid = user["user_id"]
    datasets = await db.datasets.find({"user_id": uid, "is_deleted": False},
                                      {"_id": 0, "id": 1, "dataset_name": 1, "row_count": 1, "upload_status": 1, "created_at": 1, "is_sample": 1}
                                      ).sort("created_at", -1).to_list(500)
    an = await latest_runs(uid, "anomaly")
    cl = await latest_runs(uid, "clustering")
    analysed = defaultdict(int)
    for r in an + cl:
        analysed[r["dataset_id"]] = max(analysed[r["dataset_id"]], r["summary"]["total_records"])
    recent = await db.analysis_runs.find({"user_id": uid}, {"_id": 0, "id": 1, "dataset_name": 1, "analysis_type": 1, "algorithm": 1,
                                                            "status": 1, "started_at": 1, "completed_at": 1, "error": 1}
                                         ).sort("started_at", -1).limit(8).to_list(8)
    an_ids, cl_ids = {r["dataset_id"] for r in an}, {r["dataset_id"] for r in cl}
    for d in datasets:
        d["anomaly_done"], d["clustering_done"] = d["id"] in an_ids, d["id"] in cl_ids
    insights = []
    for r in sorted(an + cl, key=lambda x: x["completed_at"], reverse=True)[:3]:
        for text in r["summary"].get("insights", [])[:2]:
            insights.append({"dataset_name": r["dataset_name"], "analysis_type": r["analysis_type"], "text": text, "run_id": r["id"]})
    total_runs = await db.analysis_runs.count_documents({"user_id": uid, "status": "completed"})
    has_pre = await db.datasets.count_documents({"user_id": uid, "is_deleted": False, "parent_dataset_id": {"$ne": None}}) > 0
    has_report = await db.reports.count_documents({"user_id": uid, "is_deleted": {"$ne": True}}) > 0
    return {
        "total_datasets": len(datasets), "total_records_analyzed": int(sum(analysed.values())),
        "total_analyses": total_runs,
        "onboarding": {"uploaded": len(datasets) > 0, "preprocessed": has_pre, "trained": bool(an), "reported": has_report},
        "total_anomalies": int(sum(r["summary"]["anomalies"] for r in an)),
        "total_investigate": int(sum(r["summary"]["investigate"] for r in an)),
        "patterns_discovered": int(sum(r["summary"]["k"] for r in cl)),
        "recent_activity": recent, "datasets": datasets[:10], "latest_insights": insights[:6],
    }


@router.get("/dashboard/charts")
async def charts(user: dict = Depends(current_user)):
    uid = user["user_id"]
    an = await latest_runs(uid, "anomaly")
    cl = await latest_runs(uid, "clustering")
    nva = {"Normal": 0, "Requires Investigation": 0, "Anomaly Detected": 0}
    per_dataset = []
    for r in an:
        s = r["summary"]
        nva["Normal"] += s["normal"]
        nva["Requires Investigation"] += s["investigate"]
        nva["Anomaly Detected"] += s["anomalies"]
        per_dataset.append({"dataset": r["dataset_name"][:28], "normal": s["normal"], "investigate": s["investigate"], "anomalies": s["anomalies"]})
    latest_an = an[0] if an else None
    trend_data, trend_ds = [], None
    for r in an:
        ds = await db.datasets.find_one({"id": r["dataset_id"], "user_id": uid, "is_deleted": False}, {"_id": 0})
        if ds and any(c["type"] == "datetime" for c in ds["columns"]):
            df, types, _ = await load_frame(ds)
            res = await db.anomaly_results.find({"analysis_run_id": r["id"], "user_id": uid},
                                                {"_id": 0, "record_index": 1, "anomaly_status": 1}).to_list(None)
            st = pd.DataFrame(res).set_index("record_index")
            view = df.join(st, how="inner")
            trend_data, trend_ds = await run_in_threadpool(trend, view, _first_date(types)), ds["dataset_name"]
            break
    history = defaultdict(lambda: {"anomaly": 0, "clustering": 0})
    runs = await db.analysis_runs.find({"user_id": uid}, {"_id": 0, "started_at": 1, "analysis_type": 1}).sort("started_at", -1).to_list(1000)
    for r in runs:
        history[r["started_at"][:10]][r["analysis_type"]] += 1
    latest_cl = cl[0] if cl else None
    return {
        "normal_vs_anomalous": [{"name": k, "value": v} for k, v in nva.items()] if an else [],
        "per_dataset": per_dataset,
        "anomaly_distribution": {"dataset": latest_an["dataset_name"], "bins": latest_an["summary"]["score_histogram"]} if latest_an else None,
        "trend": {"dataset": trend_ds, "points": trend_data} if trend_data else None,
        "cluster_distribution": {"dataset": latest_cl["dataset_name"], "clusters": [
            {"name": f"Cluster {p['cluster']}", "size": p["size"], "pct": p["pct"]} for p in latest_cl["summary"]["profiles"]]} if latest_cl else None,
        "history": [{"date": d, **v} for d, v in sorted(history.items())][-30:],
    }


# ---------- Analytics ----------
def compute_analytics(view, types, features, cluster_run, p):
    num = [f for f in features if f in view.columns]
    out = {"total": int(len(view))}
    if "anomaly_status" in view.columns:
        vc = view["anomaly_status"].value_counts()
        out["status_breakdown"] = [{"name": k, "value": int(vc.get(k, 0))} for k in ("Normal", "Requires Investigation", "Anomaly Detected")]
        counts, edges = np.histogram(view["anomaly_score"].astype(float), bins=20, range=(0, 1))
        out["score_histogram"] = [{"bin": f"{edges[i]:.2f}", "count": int(counts[i])} for i in range(20)]
    if "cluster_label" in view.columns:
        vc = view["cluster_label"].value_counts().sort_index()
        out["cluster_distribution"] = [{"name": f"Cluster {int(k)}", "cluster": int(k), "value": int(v)} for k, v in vc.items()]
    out["trend"] = trend(view, p["date_col"])
    cat_col = next((c for c, t in types.items() if t in ("categorical", "boolean") and 2 <= view[c].nunique() <= 40), None)
    if cat_col:
        g = view.groupby(view[cat_col].astype(str))
        cb = pd.DataFrame({"records": g.size()})
        if "anomaly_status" in view.columns:
            cb["anomalies"] = g["anomaly_status"].apply(lambda s: int((s == "Anomaly Detected").sum()))
        cb = cb.sort_values("records", ascending=False).head(12)
        out["category_breakdown"] = {"column": cat_col, "items": [{"name": str(i)[:24], **{k: int(v) for k, v in r.items()}} for i, r in cb.iterrows()]}
    x, y, feat = p["x"] or (num[0] if num else None), p["y"] or (num[1] if len(num) > 1 else None), p["feature"] or (num[0] if num else None)
    if x and y and x in view.columns and y in view.columns:
        sv = view.sample(min(1500, len(view)), random_state=1) if len(view) else view
        cols = [c for c in ("anomaly_status", "cluster_label", "anomaly_score") if c in sv.columns]
        out["scatter"] = {"x": x, "y": y, "points": [{"x": clean_value(r[x]), "y": clean_value(r[y]), "row": int(i),
                                                       **{c: clean_value(r[c]) for c in cols}} for i, r in sv[[x, y] + cols].iterrows()
                                                      if pd.notna(r[x]) and pd.notna(r[y])]}
    if feat and feat in view.columns:
        v = view[feat].dropna().astype(float)
        if len(v):
            counts, edges = np.histogram(v, bins=20)
            out["histogram"] = {"feature": feat, "bins": [{"bin": f"{edges[i]:.3g}", "count": int(counts[i])} for i in range(len(counts))]}
    comp = []
    xs = view[num[:10]].astype(float) if num else None
    if xs is not None and len(view):
        mu, sd = xs.mean(), xs.std().replace(0, np.nan)
        if "anomaly_status" in view.columns:
            for f in num[:10]:
                a = xs.loc[view["anomaly_status"] == "Anomaly Detected", f].mean()
                n = xs.loc[view["anomaly_status"] == "Normal", f].mean()
                comp.append({"feature": f, "normal": clean_value(round((n - mu[f]) / sd[f], 3)) if pd.notna(sd[f]) else 0,
                             "anomalous": clean_value(round((a - mu[f]) / sd[f], 3)) if pd.notna(sd[f]) and pd.notna(a) else 0})
        out["feature_comparison"] = comp
        if "cluster_label" in view.columns:
            cc = []
            for f in num[:8]:
                row = {"feature": f}
                for c, grp in xs.groupby(view["cluster_label"]):
                    row[f"Cluster {int(c)}"] = clean_value(round((grp[f].mean() - mu[f]) / sd[f], 3)) if pd.notna(sd[f]) else 0
                cc.append(row)
            out["cluster_feature_comparison"] = cc
    return out


@router.get("/analytics")
async def analytics(dataset_id: str, status: str | None = Query(None, pattern="^(Normal|Anomaly Detected|Requires Investigation)$"),
                    cluster: int | None = Query(None, ge=1, le=10), date_from: str | None = None, date_to: str | None = None,
                    x: str | None = None, y: str | None = None, feature: str | None = None,
                    user: dict = Depends(current_user)):
    uid = user["user_id"]
    ds = await get_owned_dataset(dataset_id, user)
    df, types, _ = await load_frame(ds)
    an = await latest_runs(uid, "anomaly", dataset_id)
    cl = await latest_runs(uid, "clustering", dataset_id)
    view = df
    if an:
        res = await db.anomaly_results.find({"analysis_run_id": an[0]["id"], "user_id": uid},
                                            {"_id": 0, "record_index": 1, "anomaly_status": 1, "anomaly_score": 1}).to_list(None)
        view = view.join(pd.DataFrame(res).set_index("record_index"), how="inner")
    if cl:
        res = await db.cluster_results.find({"analysis_run_id": cl[0]["id"], "user_id": uid},
                                            {"_id": 0, "record_index": 1, "cluster_label": 1}).to_list(None)
        view = view.join(pd.DataFrame(res).set_index("record_index"), how="inner")
    date_col = _first_date(types)
    try:
        if status and "anomaly_status" in view.columns:
            view = view[view["anomaly_status"] == status]
        if cluster and "cluster_label" in view.columns:
            view = view[view["cluster_label"] == cluster]
        if date_col and date_from:
            view = view[view[date_col] >= pd.Timestamp(date_from)]
        if date_col and date_to:
            view = view[view[date_col] < pd.Timestamp(date_to) + pd.Timedelta(days=1)]
    except (ValueError, TypeError):
        raise HTTPException(status_code=422, detail="Dates must use the YYYY-MM-DD format.")
    feats = [c["name"] for c in ml.candidate_features(df, types) if c["type"] == "numeric" and c["default"]]
    for f in (x, y, feature):
        if f and f not in feats:
            raise HTTPException(status_code=422, detail=f"'{f}' is not a numeric column in this dataset.")
    data = await run_in_threadpool(compute_analytics, view, types, feats, cl[0] if cl else None,
                                   {"x": x, "y": y, "feature": feature, "date_col": date_col})
    dates = df[date_col].dropna() if date_col else None
    return {**data, "dataset_name": ds["dataset_name"], "numeric_columns": feats, "date_column": date_col,
            "date_range": [clean_value(dates.min()), clean_value(dates.max())] if dates is not None and len(dates) else None,
            "anomaly_run": {"id": an[0]["id"], "completed_at": an[0]["completed_at"]} if an else None,
            "cluster_run": {"id": cl[0]["id"], "k": cl[0]["summary"]["k"]} if cl else None}


# ---------- Public: contact & demo ----------
class ContactIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    email: EmailStr
    message: str = Field(..., min_length=5, max_length=2000)


@router.post("/contact", status_code=201, dependencies=[Depends(rate_limit("contact", 5))])
async def contact(body: ContactIn):
    await db.contact_messages.insert_one({**body.model_dump(), "created_at": now_iso()})
    from routes_extra import _spawn, notify_contact
    _spawn(notify_contact(body.model_dump()))
    return {"ok": True, "message": "Thanks! Your message has been received."}


_demo_cache: dict = {}
_demo_lock = asyncio.Lock()


def _build_demo():
    df = ml.parse_file((SAMPLE_DIR / SAMPLES["credit_card"]["file"]).read_bytes(), "csv")
    df, types, invalid = ml.prepare(df)
    a_sum, a_rec = ml.run_isolation_forest(df, types, None, 0.03)
    c_sum, c_rec = ml.run_kmeans(df, types, ["Amount", "Time", "V1", "V2", "V3", "V4", "V14", "V17"], 4)
    status = {r["record_index"]: r["anomaly_status"] for r in a_rec}
    rng = np.random.RandomState(7)
    pick = rng.choice(len(c_rec), 900, replace=False)
    flagged = sorted([r for r in a_rec if r["anomaly_status"] != "Normal"], key=lambda r: -r["anomaly_score"])
    return {
        "dataset": {"name": SAMPLES["credit_card"]["name"], "description": SAMPLES["credit_card"]["description"],
                    "rows": len(df), "columns": len(df.columns), "quality": ml.quality_summary(df, types, invalid)},
        "anomaly": a_sum, "top_anomalies": [{k: r[k] for k in ("record_reference", "anomaly_score", "anomaly_status", "explanation", "top_features")} for r in flagged[:25]],
        "clustering": c_sum,
        "scatter": [{"pc1": c_rec[i]["pc1"], "pc2": c_rec[i]["pc2"], "cluster": c_rec[i]["cluster_label"],
                     "status": status.get(c_rec[i]["record_index"], "Normal")} for i in pick],
    }


@router.get("/demo", dependencies=[Depends(rate_limit("demo", 30))])
async def demo():
    async with _demo_lock:
        if "data" not in _demo_cache:
            _demo_cache["data"] = await run_in_threadpool(_build_demo)
    return _demo_cache["data"]
