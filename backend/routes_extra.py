import asyncio
import hmac
import os
import uuid
from html import escape
from itertools import combinations
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sklearn.metrics import adjusted_rand_score

import ml
from core import current_user, db, logger, now_iso
from emailer import send_email, wrap
from routes_analysis import _start
from routes_datasets import get_owned_dataset

router = APIRouter(prefix="/api", tags=["extra"])
_bg: set = set()
REVIEW_STATUSES = ["Open", "Expected behaviour", "Needs action", "Dismissed"]


def _spawn(coro):
    t = asyncio.create_task(coro)
    _bg.add(t)
    t.add_done_callback(_bg.discard)


def _key(run):
    return run.get("algorithm_key") or {"Isolation Forest": "iforest", "K-Means": "kmeans"}.get(run["algorithm"], run["algorithm"])


# ---------- Algorithm comparison ----------
@router.get("/compare")
async def compare(dataset_id: str, user: dict = Depends(current_user)):
    ds = await get_owned_dataset(dataset_id, user)
    uid = user["user_id"]
    runs = await db.analysis_runs.find({"dataset_id": dataset_id, "user_id": uid, "status": "completed"}, {"_id": 0}).sort("completed_at", -1).to_list(200)
    latest = {}
    for r in runs:
        latest.setdefault((r["analysis_type"], _key(r)), r)
    anomaly, clustering = [], []
    flagged = {}
    for (kind, key), r in latest.items():
        s = r["summary"]
        base = {"run_id": r["id"], "algorithm_key": key, "algorithm": r["algorithm"], "completed_at": r["completed_at"],
                "parameters": {k: v for k, v in {**{**r["parameters"], **(r["parameters"].get("algorithm_params") or {})}, **(s.get("parameters_used") or {})}.items() if k not in ("features", "algorithm_params") and v is not None}, "execution_seconds": s.get("execution_seconds"),
                "total_records": s["total_records"], "stability": s.get("stability"), "suitability_notes": s.get("suitability_notes", []),
                "label_evaluation": s.get("label_evaluation", []), "features": s.get("features", [])}
        if kind == "anomaly":
            anomaly.append({**base, "anomalies": s["anomalies"], "investigate": s["investigate"], "anomaly_pct": s["anomaly_pct"],
                            "score_histogram": s["score_histogram"]})
            rows = await db.anomaly_results.find({"analysis_run_id": r["id"], "user_id": uid, "anomaly_status": "Anomaly Detected"},
                                                 {"_id": 0, "record_index": 1, "anomaly_score": 1}).to_list(None)
            flagged[key] = {x["record_index"]: x["anomaly_score"] for x in rows}
        else:
            clustering.append({**base, "k": s["k"], "silhouette": s["silhouette"], "noise_records": s.get("noise_records"),
                               "mean_assignment_confidence": s.get("mean_assignment_confidence"),
                               "sizes": [{"cluster": p["cluster"], "size": p["size"], "pct": p["pct"]} for p in s["profiles"]]})
    order = {"iforest": 0, "lof": 1, "ocsvm": 2, "dbscan_anom": 3, "kmeans": 0, "dbscan": 1, "gmm": 2}
    anomaly.sort(key=lambda x: order.get(x["algorithm_key"], 9))
    clustering.sort(key=lambda x: order.get(x["algorithm_key"], 9))
    overlap = [{"a": ml.ALGO_NAMES.get(a, a), "b": ml.ALGO_NAMES.get(b, b), "both": len(set(flagged[a]) & set(flagged[b])),
                "jaccard": round(len(set(flagged[a]) & set(flagged[b])) / max(len(set(flagged[a]) | set(flagged[b])), 1), 3)}
               for a, b in combinations(sorted(flagged, key=lambda k: order.get(k, 9)), 2)]
    votes = {}
    for key, rows in flagged.items():
        for idx in rows:
            votes.setdefault(idx, []).append(key)
    consensus = {n: sum(1 for v in votes.values() if len(v) == n) for n in range(1, len(flagged) + 1)}
    top = sorted([i for i, v in votes.items() if len(v) == len(flagged)], key=lambda i: -sum(flagged[k][i] for k in flagged))[:15] if len(flagged) > 1 else []
    agreement = []
    labels = {}
    for c in clustering:
        rows = await db.cluster_results.find({"analysis_run_id": c["run_id"], "user_id": uid}, {"_id": 0, "record_index": 1, "cluster_label": 1}).to_list(None)
        labels[c["algorithm_key"]] = {x["record_index"]: x["cluster_label"] for x in rows}
    for a, b in combinations(list(labels), 2):
        common = sorted(set(labels[a]) & set(labels[b]))
        if len(common) > 10:
            agreement.append({"a": ml.ALGO_NAMES[a], "b": ml.ALGO_NAMES[b], "records": len(common),
                              "ari": round(float(adjusted_rand_score([labels[a][i] for i in common], [labels[b][i] for i in common])), 3)})
    return {"dataset_name": ds["dataset_name"], "has_labels": any(a["label_evaluation"] for a in anomaly + clustering),
            "anomaly": anomaly, "clustering": clustering, "overlap": overlap,
            "consensus": [{"flagged_by": n, "records": v} for n, v in consensus.items()],
            "consensus_records": [{"record_reference": f"Row {i + 1}", "record_index": i, "scores": {ml.ALGO_NAMES[k]: flagged[k][i] for k in flagged}} for i in top],
            "cluster_agreement": agreement}


# ---------- Saved investigations ----------
class ReviewIn(BaseModel):
    analysis_run_id: str = Field(..., max_length=64)
    record_index: int = Field(..., ge=0)
    status: Literal["Open", "Expected behaviour", "Needs action", "Dismissed"]
    notes: str = Field("", max_length=2000)


@router.put("/investigations")
async def save_review(body: ReviewIn, user: dict = Depends(current_user)):
    run = await db.analysis_runs.find_one({"id": body.analysis_run_id, "user_id": user["user_id"], "analysis_type": "anomaly"}, {"_id": 0})
    rec = run and await db.anomaly_results.find_one({"analysis_run_id": run["id"], "record_index": body.record_index, "user_id": user["user_id"]}, {"_id": 0})
    if not rec:
        raise HTTPException(status_code=404, detail="Record not found in this analysis.")
    q = {"user_id": user["user_id"], "analysis_run_id": run["id"], "record_index": body.record_index}
    doc = {"status": body.status, "notes": body.notes.strip(), "updated_at": now_iso(), "dataset_id": run["dataset_id"],
           "dataset_name": run["dataset_name"], "algorithm": run["algorithm"], "record_reference": rec["record_reference"],
           "anomaly_score": rec["anomaly_score"], "anomaly_status": rec["anomaly_status"], "reviewer": user.get("email", "")}
    await db.investigations.update_one(q, {"$set": doc, "$setOnInsert": {"id": str(uuid.uuid4()), "created_at": now_iso()}}, upsert=True)
    return await db.investigations.find_one(q, {"_id": 0, "user_id": 0})


@router.get("/investigations")
async def list_reviews(dataset_id: str | None = None, run_id: str | None = None, status: str | None = None, user: dict = Depends(current_user)):
    q = {"user_id": user["user_id"]}
    for k, v in (("dataset_id", dataset_id), ("analysis_run_id", run_id), ("status", status)):
        if v:
            q[k] = v
    items = await db.investigations.find(q, {"_id": 0, "user_id": 0}).sort("updated_at", -1).to_list(500)
    counts = {s: sum(1 for i in items if i["status"] == s) for s in REVIEW_STATUSES}
    closed = counts["Expected behaviour"] + counts["Needs action"] + counts["Dismissed"]
    return {"items": items, "counts": counts, "reviewed": closed,
            "confirmed_rate": round(counts["Needs action"] / closed, 3) if closed else None}


@router.delete("/investigations/{inv_id}")
async def delete_review(inv_id: str, user: dict = Depends(current_user)):
    res = await db.investigations.delete_one({"id": inv_id, "user_id": user["user_id"]})
    if not res.deleted_count:
        raise HTTPException(status_code=404, detail="Investigation not found.")
    return {"deleted": True}


# ---------- Weekly schedules ----------
class ScheduleIn(BaseModel):
    dataset_id: str = Field(..., max_length=64)
    algorithm: Literal["iforest", "lof", "ocsvm", "dbscan_anom"] = "iforest"
    contamination: float = Field(0.05, ge=0.005, le=0.25)
    enabled: bool = True


@router.get("/schedules")
async def list_schedules(user: dict = Depends(current_user)):
    return await db.schedules.find({"user_id": user["user_id"]}, {"_id": 0, "user_id": 0}).sort("created_at", -1).to_list(200)


@router.put("/schedules")
async def save_schedule(body: ScheduleIn, user: dict = Depends(current_user)):
    ds = await get_owned_dataset(body.dataset_id, user)
    q = {"user_id": user["user_id"], "dataset_id": ds["id"]}
    await db.schedules.update_one(q, {"$set": {"algorithm": body.algorithm, "algorithm_name": ml.ALGO_NAMES[body.algorithm],
                                               "contamination": body.contamination, "enabled": body.enabled, "dataset_name": ds["dataset_name"],
                                               "updated_at": now_iso()},
                                      "$setOnInsert": {"id": str(uuid.uuid4()), "created_at": now_iso(), "last_run_at": None, "last_status": None}}, upsert=True)
    return await db.schedules.find_one(q, {"_id": 0, "user_id": 0})


@router.delete("/schedules/{sid}")
async def delete_schedule(sid: str, user: dict = Depends(current_user)):
    res = await db.schedules.delete_one({"id": sid, "user_id": user["user_id"]})
    if not res.deleted_count:
        raise HTTPException(status_code=404, detail="Schedule not found.")
    return {"deleted": True}


@router.post("/schedules/{sid}/run-now", status_code=202)
async def run_schedule_now(sid: str, user: dict = Depends(current_user)):
    sch = await db.schedules.find_one({"id": sid, "user_id": user["user_id"]}, {"_id": 0})
    if not sch:
        raise HTTPException(status_code=404, detail="Schedule not found.")
    _spawn(_execute_schedule(sch))
    return {"accepted": True}


def _summary_email(sch, run, prev):
    s = run["summary"]
    delta = ""
    if prev:
        d = s["anomalies"] - prev["summary"]["anomalies"]
        delta = f"<p>Compared with the previous run: <b>{'+' if d >= 0 else ''}{d}</b> anomalies.</p>"
    items = "".join(f"<li><b>{escape(x['record_reference'])}</b> (score {x['anomaly_score']:.3f}): {escape(x['explanation'][:220])}</li>" for x in run["top"])
    return wrap("Weekly anomaly summary", (
        f"<p>Your weekly re-analysis of <b>{escape(sch['dataset_name'])}</b> with {escape(run['algorithm'])} has finished.</p>"
        f"<p>{s['total_records']:,} records analysed · <b>{s['anomalies']:,}</b> Anomaly Detected ({s['anomaly_pct']}%) · "
        f"{s['investigate']:,} Requires Investigation.</p>{delta}"
        f"<p>Highest-scoring records:</p><ul>{items or '<li>None</li>'}</ul>"
        f"<p>These records show unusual behaviour that requires human review – they are not confirmed fraud or wrongdoing. "
        f"Sign in to PatternX to investigate them.</p>"))


async def _execute_schedule(sch):
    uid = sch["user_id"]
    try:
        prev = await db.analysis_runs.find_one({"dataset_id": sch["dataset_id"], "user_id": uid, "analysis_type": "anomaly", "status": "completed"},
                                               {"_id": 0, "summary.anomalies": 1}, sort=[("completed_at", -1)])
        run = await _start("anomaly", sch["algorithm"], sch["dataset_id"],
                           {"features": None, "contamination": sch["contamination"], "algorithm_params": {}}, {"user_id": uid}, source="scheduled")
        for _ in range(300):
            await asyncio.sleep(2)
            run = await db.analysis_runs.find_one({"id": run["id"]}, {"_id": 0})
            if run["status"] in ("completed", "failed"):
                break
        status = run["status"]
        user = await db.users.find_one({"user_id": uid}, {"_id": 0, "email": 1})
        if status == "completed" and user and user.get("email"):
            run["top"] = await db.anomaly_results.find({"analysis_run_id": run["id"], "user_id": uid, "anomaly_status": "Anomaly Detected"},
                                                       {"_id": 0}).sort("anomaly_score", -1).limit(5).to_list(5)
            sent = await send_email(to=user["email"], subject=f"PatternX weekly summary – {sch['dataset_name'][:60]}", html=_summary_email(sch, run, prev))
            status = "completed, email sent" if sent else "completed, email failed"
    except HTTPException as e:
        status = f"failed: {e.detail}"
    except Exception:
        logger.exception("Scheduled re-analysis failed")
        status = "failed"
    await db.schedules.update_one({"id": sch["id"]}, {"$set": {"last_run_at": now_iso(), "last_status": status}})


async def _run_all_schedules():
    for sch in await db.schedules.find({"enabled": True}, {"_id": 0}).to_list(1000):
        if await db.datasets.find_one({"id": sch["dataset_id"], "is_deleted": False}, {"_id": 1}):
            await _execute_schedule(sch)


@router.post("/cron/weekly-reanalysis")
async def cron_weekly(request: Request):
    # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
    secret = os.environ.get("WEBHOOK_CRON_SECRET", "")
    auth = request.headers.get("authorization", "")
    if not secret or not auth.startswith("Bearer ") or not hmac.compare_digest(auth[7:], secret):
        raise HTTPException(status_code=401, detail="Unauthorized")
    try:
        env = await request.json()
    except ValueError:
        env = {}
    if not isinstance(env, dict):
        env = {}
    run_id = request.headers.get("x-webhook-id") or (env or {}).get("run_id") or str(uuid.uuid4())
    res = await db.cron_runs.update_one({"run_id": run_id}, {"$setOnInsert": {"run_id": run_id, "received_at": now_iso()}}, upsert=True)
    if res.upserted_id is not None:
        _spawn(_run_all_schedules())
    return {"accepted": True}


# ---------- Contact alert ----------
async def notify_contact(msg: dict):
    to = os.environ.get("CONTACT_ALERT_EMAIL")
    if not to:
        return
    html = wrap("New contact message", (
        f"<p><b>Name:</b> {escape(msg['name'])}<br/><b>Email:</b> {escape(msg['email'])}</p>"
        f"<p style='white-space:pre-wrap'>{escape(msg['message'])}</p>"))
    await send_email(to=to, subject="New PatternX contact form message", html=html, reply_to=msg["email"])
