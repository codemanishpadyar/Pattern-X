import asyncio
import logging
import os
import sys
from contextlib import suppress
from pathlib import Path

ROOT_DIR = Path(__file__).parent
sys.path.insert(0, str(ROOT_DIR))

from fastapi import FastAPI, HTTPException, Request  # noqa: E402
from fastapi.exceptions import RequestValidationError  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from pymongo import ASCENDING, DESCENDING, IndexModel  # noqa: E402
from starlette.middleware.cors import CORSMiddleware  # noqa: E402

from core import client, db, init_storage, logger, now_iso  # noqa: E402

try:  # launched as `backend.server` (the default)
    from backend.clerk_auth import clerk_router, require_user  # noqa: F401
except ModuleNotFoundError:  # launched from inside backend/ as `server`
    from clerk_auth import clerk_router, require_user  # noqa: F401

import routes_analysis  # noqa: E402
import routes_dashboard  # noqa: E402
import routes_datasets  # noqa: E402
import routes_reports  # noqa: E402
import routes_extra  # noqa: E402
import routes_preprocess  # noqa: E402
import routes_assistant  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")

INDEXES: dict[str, list[IndexModel]] = {
    "users": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True)],
    "datasets": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                 IndexModel([("user_id", ASCENDING), ("is_deleted", ASCENDING), ("created_at", DESCENDING)], name="user_list")],
    "analysis_runs": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                      IndexModel([("user_id", ASCENDING), ("started_at", DESCENDING)], name="user_started"),
                      IndexModel([("dataset_id", ASCENDING), ("analysis_type", ASCENDING), ("status", ASCENDING)], name="ds_type_status")],
    "anomaly_results": [IndexModel([("analysis_run_id", ASCENDING), ("anomaly_score", DESCENDING)], name="run_score"),
                        IndexModel([("analysis_run_id", ASCENDING), ("record_index", ASCENDING)], name="run_record", unique=True),
                        IndexModel([("analysis_run_id", ASCENDING), ("anomaly_status", ASCENDING)], name="run_status")],
    "cluster_results": [IndexModel([("analysis_run_id", ASCENDING), ("record_index", ASCENDING)], name="run_record", unique=True),
                        IndexModel([("analysis_run_id", ASCENDING), ("cluster_label", ASCENDING)], name="run_cluster")],
    "investigations": [IndexModel([("user_id", ASCENDING), ("analysis_run_id", ASCENDING), ("record_index", ASCENDING)], name="user_run_record", unique=True),
                       IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "schedules": [IndexModel([("user_id", ASCENDING), ("dataset_id", ASCENDING)], name="user_dataset", unique=True)],
    "cron_runs": [IndexModel([("run_id", ASCENDING)], name="run_id", unique=True)],
    "chat_messages": [IndexModel([("user_id", ASCENDING), ("session_id", ASCENDING), ("created_at", ASCENDING)], name="user_session")],
    "upload_sessions": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                        IndexModel([("user_id", ASCENDING), ("created_ts", ASCENDING)], name="user_created")],
    "reports": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created")],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)


app = FastAPI(title="PatternX API", docs_url=None, redoc_url=None)
app.include_router(clerk_router)
for mod in (routes_datasets, routes_preprocess, routes_analysis, routes_dashboard, routes_reports, routes_extra, routes_assistant):
    app.include_router(mod.router)


@app.get("/api/health")
async def health():
    return {"status": "ok"}


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    if request.url.path.startswith("/api/") and not request.url.path.startswith("/api/__clerk"):
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    errs = [f"{'.'.join(str(p) for p in e['loc'][1:])}: {e['msg']}" for e in exc.errors()][:5]
    return JSONResponse(status_code=422, content={"detail": "Invalid input – " + "; ".join(errs)})


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    if isinstance(exc, HTTPException):
        raise exc
    logger.exception("Unhandled error on %s", request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Something went wrong on our side. Please try again."})


app.add_middleware(
    CORSMiddleware,
    allow_credentials=False,
    allow_origins=os.environ["CORS_ORIGINS"].split(","),
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.on_event("startup")
async def startup():
    app.state.index_task = asyncio.create_task(ensure_indexes())
    await db.analysis_runs.update_many({"status": {"$in": ["queued", "running"]}},
                                       {"$set": {"status": "failed", "completed_at": now_iso(),
                                                 "error": "The analysis was interrupted by a server restart. Please run it again."}})
    try:
        init_storage()
    except Exception as e:
        logger.error("Storage init failed: %s", e)


@app.on_event("shutdown")
async def shutdown():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
