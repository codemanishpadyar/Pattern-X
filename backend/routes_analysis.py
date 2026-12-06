import asyncio
import csv
import io
import time
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

import ml
from core import EMERGENT_KEY, current_user, db, logger, now_iso, rate_limit
from routes_datasets import get_owned_dataset, load_frame

router = APIRouter(prefix="/api/analysis", tags=["analysis"])
_tasks: set = set()


class AnomalyIn(BaseModel):
    dataset_id: str = Field(..., max_length=64)
    algorithm: Literal["iforest", "lof", "ocsvm", "dbscan_anom"] = "iforest"
    features: list[str] | None = Field(None, max_length=200)
    contamination: float = Field(0.05, ge=0.005, le=0.25)
    n_estimators: int = Field(200, ge=50, le=500)
    n_neighbors: int = Field(20, ge=5, le=100)
    kernel: Literal["rbf", "linear", "poly", "sigmoid"] = "rbf"
    gamma: Literal["scale", "auto"] = "scale"
    eps: float | None = Field(None, gt=0, le=50)
    min_samples: int | None = Field(None, ge=2, le=200)

    def algo_params(self):
        return {"iforest": {"n_estimators": self.n_estimators}, "lof": {"n_neighbors": self.n_neighbors},
                "ocsvm": {"kernel": self.kernel, "gamma": self.gamma},
                "dbscan_anom": {"eps": self.eps, "min_samples": self.min_samples}}[self.algorithm]


class ClusterIn(BaseModel):
    dataset_id: str = Field(..., max_length=64)
    algorithm: Literal["kmeans", "dbscan", "gmm"] = "kmeans"
    features: list[str] | None = Field(None, max_length=200)
    n_clusters: int | None = Field(None, ge=2, le=10)
    eps: float | None = Field(None, gt=0, le=20)
    min_samples: int | None = Field(None, ge=2, le=200)
    covariance_type: Literal["full", "tied", "diag", "spherical"] | None = None

    def algo_params(self):
        return {"kmeans": {}, "dbscan": {"eps": self.eps, "min_samples": self.min_samples},
                "gmm": {"covariance_type": self.covariance_type}}[self.algorithm]


async def get_owned_run(run_id: str, user: dict) -> dict:
    run = await db.analysis_runs.find_one({"id": run_id, "user_id": user["user_id"]}, {"_id": 0})
    if not run:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return run


async def _process(run_id: str, ds: dict):
    await db.analysis_runs.update_one({"id": run_id}, {"$set": {"status": "running", "progress": 15}})
    run = await db.analysis_runs.find_one({"id": run_id}, {"_id": 0})
    p = run["parameters"]
    try:
        df, types, _ = await load_frame(ds)
        await db.analysis_runs.update_one({"id": run_id}, {"$set": {"progress": 55}})
        t0 = time.perf_counter()
        algo_p = {k: v for k, v in (p.get("algorithm_params") or {}).items() if v is not None}
        if run["analysis_type"] == "anomaly":
            summary, records = await run_in_threadpool(ml.run_anomaly, df, types, p.get("features"), p["contamination"], run["algorithm_key"], algo_p)
            coll = db.anomaly_results
        else:
            summary, records = await run_in_threadpool(ml.run_clustering, df, types, p.get("features"), p.get("n_clusters"), run["algorithm_key"], algo_p)
            coll = db.cluster_results
        summary["execution_seconds"] = round(time.perf_counter() - t0, 2)
        await db.analysis_runs.update_one({"id": run_id}, {"$set": {"progress": 80}})
        if not await db.datasets.find_one({"id": ds["id"], "is_deleted": False}, {"_id": 1}):
            return
        for r in records:
            r["analysis_run_id"] = run_id
            r["user_id"] = run["user_id"]
        await db.analysis_runs.update_one({"id": run_id}, {"$set": {"progress": 95}})
        for i in range(0, len(records), 5000):
            await coll.insert_many(records[i:i + 5000], ordered=False)
        await db.analysis_runs.update_one({"id": run_id}, {"$set": {
            "status": "completed", "progress": 100, "summary": summary, "completed_at": now_iso()}})
    except (ml.DataError, HTTPException) as e:
        msg = str(e) if isinstance(e, ml.DataError) else e.detail
        await db.analysis_runs.update_one({"id": run_id}, {"$set": {"status": "failed", "error": msg, "completed_at": now_iso()}})
    except Exception:
        logger.exception("Analysis run %s failed", run_id)
        await db.analysis_runs.update_one({"id": run_id}, {"$set": {
            "status": "failed", "error": "The analysis failed unexpectedly. Please try again or adjust the selected features.",
            "completed_at": now_iso()}})


async def _start(kind: str, algo_key: str, ds_id: str, params: dict, user: dict, source: str = "manual"):
    ds = await get_owned_dataset(ds_id, user)
    active = await db.analysis_runs.find_one({"dataset_id": ds_id, "user_id": user["user_id"], "analysis_type": kind, "algorithm_key": algo_key,
                                              "status": {"$in": ["queued", "running"]}}, {"_id": 0})
    if active:
        raise HTTPException(status_code=409, detail=f"{ml.ALGO_NAMES[algo_key]} is already running on this dataset. Please wait for it to finish.")
    run = {"id": str(uuid.uuid4()), "dataset_id": ds_id, "dataset_name": ds["dataset_name"], "user_id": user["user_id"],
           "analysis_type": kind, "algorithm": ml.ALGO_NAMES[algo_key], "algorithm_key": algo_key, "source": source, "parameters": params, "status": "queued", "progress": 5,
           "started_at": now_iso(), "completed_at": None, "error": None}
    await db.analysis_runs.insert_one(run)
    task = asyncio.create_task(_process(run["id"], ds))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    run.pop("_id", None)
    run.pop("user_id", None)
    return run


@router.post("/anomaly-detection", status_code=202, dependencies=[Depends(rate_limit("analysis", 20))])
async def start_anomaly(body: AnomalyIn, user: dict = Depends(current_user)):
    return await _start("anomaly", body.algorithm, body.dataset_id,
                        {"features": body.features, "contamination": body.contamination, "algorithm_params": body.algo_params()}, user)


@router.post("/clustering", status_code=202, dependencies=[Depends(rate_limit("analysis", 20))])
async def start_clustering(body: ClusterIn, user: dict = Depends(current_user)):
    return await _start("clustering", body.algorithm, body.dataset_id,
                        {"features": body.features, "n_clusters": body.n_clusters if body.algorithm != "dbscan" else None,
                         "algorithm_params": body.algo_params()}, user)


@router.get("")
async def list_runs(dataset_id: str | None = None, analysis_type: str | None = Query(None, pattern="^(anomaly|clustering)$"),
                    status: str | None = None, user: dict = Depends(current_user)):
    q = {"user_id": user["user_id"]}
    if dataset_id:
        q["dataset_id"] = dataset_id
    if analysis_type:
        q["analysis_type"] = analysis_type
    if status:
        q["status"] = status
    runs = await db.analysis_runs.find(q, {"_id": 0, "user_id": 0, "summary.score_histogram": 0, "summary.elbow": 0}).sort("started_at", -1).to_list(200)
    for r in runs:
        s = r.get("summary") or {}
        r["summary"] = {k: s.get(k) for k in ("total_records", "anomalies", "investigate", "anomaly_pct", "k", "silhouette", "execution_seconds", "noise_records") if k in s}
    return runs


@router.get("/{run_id}")
async def get_run(run_id: str, user: dict = Depends(current_user)):
    run = await get_owned_run(run_id, user)
    run.pop("user_id", None)
    return run


@router.get("/{run_id}/results")
async def run_results(run_id: str, page: int = Query(1, ge=1), page_size: int = Query(25, ge=5, le=100),
                      status: str | None = Query(None, pattern="^(Normal|Anomaly Detected|Requires Investigation|flagged)$"),
                      cluster: int | None = Query(None, ge=0, le=60), search: str | None = Query(None, max_length=60),
                      sort: str = Query("score_desc", pattern="^(score_desc|score_asc|row_asc|row_desc)$"),
                      review: str | None = Query(None, pattern="^(reviewed|unreviewed)$"),
                      user: dict = Depends(current_user)):
    run = await get_owned_run(run_id, user)
    if run["status"] != "completed":
        raise HTTPException(status_code=409, detail=f"This analysis is {run['status']}; results are not available yet.")
    q = {"analysis_run_id": run_id, "user_id": user["user_id"]}
    if run["analysis_type"] == "anomaly":
        coll = db.anomaly_results
        if status == "flagged":
            q["anomaly_status"] = {"$in": ["Anomaly Detected", "Requires Investigation"]}
        elif status:
            q["anomaly_status"] = status
        sort_spec = {"score_desc": [("anomaly_score", -1)], "score_asc": [("anomaly_score", 1)],
                     "row_asc": [("record_index", 1)], "row_desc": [("record_index", -1)]}[sort]
    else:
        coll = db.cluster_results
        if cluster is not None:
            q["cluster_label"] = cluster
        sort_spec = [("record_index", -1 if sort == "row_desc" else 1)]
    if search:
        s = search.strip()
        digits = s.lower().replace("row", "").strip()
        if digits.isdigit():
            q["record_index"] = int(digits) - 1
        elif run["analysis_type"] == "anomaly":
            q["top_features.feature"] = s
    if review and run["analysis_type"] == "anomaly":
        rev = await db.investigations.find({"analysis_run_id": run_id, "user_id": user["user_id"]}, {"record_index": 1}).to_list(None)
        ids = [r["record_index"] for r in rev]
        cond = {"$in": ids} if review == "reviewed" else {"$nin": ids}
        if isinstance(q.get("record_index"), int):
            q["$and"] = [{"record_index": q.pop("record_index")}, {"record_index": cond}]
        else:
            q["record_index"] = cond
    total = await coll.count_documents(q)
    items = await coll.find(q, {"_id": 0, "user_id": 0, "analysis_run_id": 0}).sort(sort_spec).skip((page - 1) * page_size).limit(page_size).to_list(page_size)
    if run["analysis_type"] == "anomaly" and items:
        revs = {r["record_index"]: r for r in await db.investigations.find(
            {"analysis_run_id": run_id, "user_id": user["user_id"], "record_index": {"$in": [i["record_index"] for i in items]}},
            {"_id": 0, "user_id": 0}).to_list(None)}
        for it in items:
            it["review"] = revs.get(it["record_index"])
    if run["analysis_type"] == "clustering" and items:
        ds = await get_owned_dataset(run["dataset_id"], user)
        df, _, _ = await load_frame(ds)
        feats = (run.get("summary") or {}).get("features", [])[:10]
        for it in items:
            if it["record_index"] in df.index:
                it["values"] = {f: ml.clean_value(df.at[it["record_index"], f]) for f in feats}
    return {"total": total, "page": page, "page_size": page_size, "items": items}


@router.get("/{run_id}/records")
async def compare_records(run_id: str, rows: str = Query(..., max_length=200), user: dict = Depends(current_user)):
    run = await get_owned_run(run_id, user)
    try:
        idx = [int(x) for x in rows.split(",") if x.strip()][:6]
    except ValueError:
        raise HTTPException(status_code=422, detail="Rows must be a comma separated list of row indexes.")
    coll = db.anomaly_results if run["analysis_type"] == "anomaly" else db.cluster_results
    items = await coll.find({"analysis_run_id": run_id, "user_id": user["user_id"], "record_index": {"$in": idx}},
                            {"_id": 0, "user_id": 0}).to_list(10)
    ds = await get_owned_dataset(run["dataset_id"], user)
    df, _, _ = await load_frame(ds)
    for it in items:
        if it["record_index"] in df.index:
            it["full_record"] = {c: ml.clean_value(v) for c, v in df.loc[it["record_index"]].items()}
    return {"items": items, "typical": (run.get("summary") or {}).get("overall_means")}


@router.get("/{run_id}/scatter")
async def cluster_scatter(run_id: str, limit: int = Query(1500, ge=100, le=3000), user: dict = Depends(current_user)):
    run = await get_owned_run(run_id, user)
    if run["analysis_type"] != "clustering" or run["status"] != "completed":
        raise HTTPException(status_code=409, detail="Scatter data is only available for completed clustering runs.")
    pts = await db.cluster_results.aggregate([
        {"$match": {"analysis_run_id": run_id, "user_id": user["user_id"]}}, {"$sample": {"size": limit}},
        {"$project": {"_id": 0, "record_index": 1, "cluster_label": 1, "pc1": 1, "pc2": 1}}]).to_list(limit)
    return {"points": pts}


def _safe_cell(v):
    if isinstance(v, str) and v[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + v
    return v


@router.get("/{run_id}/export")
async def export_results(run_id: str, status: str | None = None, user: dict = Depends(current_user)):
    run = await get_owned_run(run_id, user)
    if run["status"] != "completed":
        raise HTTPException(status_code=409, detail="Only completed analyses can be exported.")
    q = {"analysis_run_id": run_id, "user_id": user["user_id"]}
    if run["analysis_type"] == "anomaly":
        if status == "flagged":
            q["anomaly_status"] = {"$in": ["Anomaly Detected", "Requires Investigation"]}
        items = await db.anomaly_results.find(q, {"_id": 0}).sort("anomaly_score", -1).to_list(None)
        feats = list(items[0]["values"].keys()) if items else []
        header = ["record_reference", "anomaly_score", "anomaly_status", "explanation"] + feats
        rows = [[i["record_reference"], i["anomaly_score"], i["anomaly_status"], i["explanation"]] + [i["values"].get(f) for f in feats] for i in items]
    else:
        items = await db.cluster_results.find(q, {"_id": 0}).sort("record_index", 1).to_list(None)
        header = ["record_reference", "cluster_label", "pc1", "pc2"]
        rows = [[i["record_reference"], i["cluster_label"], i["pc1"], i["pc2"]] for i in items]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    for r in rows:
        w.writerow([_safe_cell(v) for v in r])
    name = f"patternx_{run['analysis_type']}_{run_id[:8]}.csv"
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="{name}"'})


class AiIn(BaseModel):
    consent: bool


@router.post("/{run_id}/ai-insights", dependencies=[Depends(rate_limit("ai", 10))])
async def ai_insights(run_id: str, body: AiIn, user: dict = Depends(current_user)):
    if not body.consent:
        raise HTTPException(status_code=400, detail="Your consent is required before results are sent to the AI service.")
    run = await get_owned_run(run_id, user)
    if run["status"] != "completed":
        raise HTTPException(status_code=409, detail="AI explanations are available once the analysis has completed.")
    s = run["summary"]
    if run["analysis_type"] == "anomaly":
        facts = {k: s.get(k) for k in ("total_records", "normal", "anomalies", "investigate", "anomaly_pct", "features", "feature_deviation", "label_evaluation")}
    else:
        facts = {"k": s["k"], "silhouette": s["silhouette"], "features": s["features"],
                 "profiles": [{k: p[k] for k in ("cluster", "size", "pct", "traits")} for p in s["profiles"]]}
    from emergentintegrations.llm.chat import LlmChat, StreamDone, TextDelta, UserMessage
    chat = LlmChat(api_key=EMERGENT_KEY, session_id=f"insight-{run_id}",
                   system_message=("You explain machine-learning analysis results to business users in plain English. "
                                   "Use only the numbers provided. Never claim fraud or wrongdoing; use phrases like "
                                   "'unusual behaviour' and 'requires investigation'. Reply with 4-6 short bullet points starting with '- '.")
                   ).with_model("openai", "gpt-5.4")
    prompt = f"Algorithm: {run['algorithm']}. Aggregated results (no raw records): {facts}"
    text = ""
    try:
        async for ev in chat.stream_message(UserMessage(text=prompt)):
            if isinstance(ev, TextDelta):
                text += ev.content
            elif isinstance(ev, StreamDone):
                break
    except Exception:
        logger.exception("AI insight generation failed")
        raise HTTPException(status_code=502, detail="The AI service is unavailable right now. The rule-based insights are still valid.")
    bullets = [b.strip(" -•*").strip() for b in text.splitlines() if b.strip().startswith(("-", "•", "*"))]
    bullets = [b for b in bullets if b and "fraud" not in b.lower()][:6]
    if not bullets:
        raise HTTPException(status_code=502, detail="The AI response could not be validated. Please try again.")
    ai = {"bullets": bullets, "model": "gpt-5.4", "generated_at": now_iso()}
    await db.analysis_runs.update_one({"id": run_id}, {"$set": {"ai_insights": ai}})
    return ai
