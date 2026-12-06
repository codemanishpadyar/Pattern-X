import io
import os
import re

import pandas as pd
import shutil
import time
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

import ml
from core import (APP_NAME, MAX_UPLOAD_MB, SAMPLE_DIR, SAMPLES, current_user, db, frame_cache, get_object, logger,
                  now_iso, put_object, rate_limit)

router = APIRouter(prefix="/api/datasets", tags=["datasets"])
CONTENT_TYPES = {"csv": "text/csv", "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}
PUBLIC_FIELDS = {"_id": 0, "storage_path": 0, "user_id": 0}


def safe_name(filename: str) -> str:
    base = re.split(r"[\\/]", filename or "dataset")[-1]
    base = re.sub(r"[^\w.\- ()–]", "_", base).strip(" .")[:120]
    return base or "dataset"


async def get_owned_dataset(dataset_id: str, user: dict) -> dict:
    ds = await db.datasets.find_one({"id": dataset_id, "user_id": user["user_id"], "is_deleted": False}, {"_id": 0})
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    return ds


def _load_frame_sync(ds: dict):
    cached = frame_cache.get(ds["id"])
    if cached:
        return cached
    data = get_object(ds["storage_path"])
    df = ml.parse_file(data, ds["file_type"])
    prepared = ml.prepare(df)
    frame_cache.set(ds["id"], prepared)
    return prepared


async def load_frame(ds: dict):
    try:
        return await run_in_threadpool(_load_frame_sync, ds)
    except ml.DataError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except Exception:
        logger.exception("Dataset load failed for dataset %s", ds["id"])
        raise HTTPException(status_code=503, detail="We couldn't load this dataset from storage right now. Please try again.")


async def _store_dataset(user, data: bytes, filename: str, ext: str, is_sample=False, name=None, description="", extra=None, frame=None):
    try:
        if frame is not None:
            df, types, invalid = frame
        else:
            df = await run_in_threadpool(ml.parse_file, data, ext)
            df, types, invalid = await run_in_threadpool(ml.prepare, df)
    except ml.DataError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except Exception:
        logger.exception("Unexpected parse failure")
        raise HTTPException(status_code=422, detail="We couldn't read this file. Please check it is a valid CSV or XLSX dataset.")
    ds_id = str(uuid.uuid4())
    path = f"{APP_NAME}/datasets/{user['user_id']}/{ds_id}.{ext}"
    try:
        res = await run_in_threadpool(put_object, path, data, CONTENT_TYPES[ext])
    except Exception:
        logger.exception("Storage upload failed")
        raise HTTPException(status_code=503, detail="File storage is temporarily unavailable. Please try again shortly.")
    quality = ml.quality_summary(df, types, invalid)
    doc = {
        "id": ds_id, "user_id": user["user_id"], "dataset_name": name or filename, "original_filename": filename,
        "description": description, "storage_path": res.get("path", path), "file_type": ext, "size_bytes": len(data),
        "row_count": len(df), "column_count": len(df.columns), "columns": ml.column_meta(df, types),
        "quality": quality, "upload_status": "ready", "is_sample": is_sample, "is_deleted": False, "created_at": now_iso(),
        "parent_dataset_id": None, "preprocessing": None, **(extra or {}),
    }
    await db.datasets.insert_one(doc)
    frame_cache.set(ds_id, (df, types, invalid))
    doc.pop("_id", None)
    return {k: v for k, v in doc.items() if k not in ("storage_path", "user_id")}


@router.post("/upload", status_code=201, dependencies=[Depends(rate_limit("upload", 15))])
async def upload_dataset(file: UploadFile = File(...), user: dict = Depends(current_user)):
    filename = safe_name(file.filename)
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in CONTENT_TYPES:
        raise HTTPException(status_code=415, detail="Unsupported file type. Please upload a .csv or .xlsx file.")
    limit = MAX_UPLOAD_MB * 1024 * 1024
    chunks, size = [], 0
    while chunk := await file.read(1024 * 1024):
        size += len(chunk)
        if size > limit:
            raise HTTPException(status_code=413, detail=f"File is larger than the {MAX_UPLOAD_MB} MB limit.")
        chunks.append(chunk)
    return await _store_dataset(user, b"".join(chunks), filename, ext)


# ---------- Chunked upload (large files) ----------
UPLOAD_TMP = Path(os.environ.get("UPLOAD_TMP_DIR", "/tmp/patternx_uploads"))
CHUNK_MAX = 8 * 1024 * 1024


class UploadInitIn(BaseModel):
    filename: str = Field(..., min_length=1, max_length=255)
    size: int = Field(..., gt=0)


def _upload_dir(upload_id: str) -> Path:
    return UPLOAD_TMP / re.sub(r"[^a-f0-9-]", "", upload_id)


async def _owned_upload(upload_id: str, user: dict) -> dict:
    up = await db.upload_sessions.find_one({"id": upload_id, "user_id": user["user_id"]}, {"_id": 0})
    if not up:
        raise HTTPException(status_code=404, detail="Upload session not found or expired. Please start the upload again.")
    return up


@router.post("/upload/init", status_code=201, dependencies=[Depends(rate_limit("upload", 30))])
async def upload_init(body: UploadInitIn, user: dict = Depends(current_user)):
    filename = safe_name(body.filename)
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in CONTENT_TYPES:
        raise HTTPException(status_code=415, detail="Unsupported file type. Please upload a .csv or .xlsx file.")
    if body.size > MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"File is larger than the {MAX_UPLOAD_MB} MB limit.")
    # Clean up this user's stale sessions (older than 6h)
    stale = await db.upload_sessions.find({"user_id": user["user_id"], "created_ts": {"$lt": time.time() - 6 * 3600}}, {"id": 1}).to_list(50)
    for st in stale:
        shutil.rmtree(_upload_dir(st["id"]), ignore_errors=True)
    await db.upload_sessions.delete_many({"id": {"$in": [x["id"] for x in stale]}})
    up = {"id": str(uuid.uuid4()), "user_id": user["user_id"], "filename": filename, "ext": ext, "size": body.size,
          "received": 0, "next_index": 0, "created_ts": time.time(), "created_at": now_iso()}
    await db.upload_sessions.insert_one(up)
    _upload_dir(up["id"]).mkdir(parents=True, exist_ok=True)
    return {"upload_id": up["id"], "chunk_size": 5 * 1024 * 1024, "max_mb": MAX_UPLOAD_MB}


@router.put("/upload/{upload_id}/chunk")
async def upload_chunk(upload_id: str, request: Request, index: int = Query(..., ge=0), user: dict = Depends(current_user)):
    up = await _owned_upload(upload_id, user)
    if index != up["next_index"]:
        if index < up["next_index"]:
            return {"received": up["received"], "next_index": up["next_index"]}  # duplicate retry – already stored
        raise HTTPException(status_code=409, detail="Chunks arrived out of order. Please restart the upload.")
    data = await request.body()
    if not data or len(data) > CHUNK_MAX:
        raise HTTPException(status_code=413, detail="Invalid chunk size.")
    if up["received"] + len(data) > up["size"] or up["received"] + len(data) > MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"File is larger than declared or exceeds the {MAX_UPLOAD_MB} MB limit.")
    if index == 0:
        head = data[:8]
        if up["ext"] == "xlsx" and not head.startswith(b"PK"):
            raise HTTPException(status_code=422, detail="This doesn't look like a valid Excel .xlsx workbook.")
        if up["ext"] == "csv" and b"\x00" in data[:8192]:
            raise HTTPException(status_code=422, detail="This file looks binary, not a text CSV.")
    with open(_upload_dir(upload_id) / "data.part", "ab") as fh:
        fh.write(data)
    await db.upload_sessions.update_one({"id": upload_id}, {"$inc": {"received": len(data), "next_index": 1}})
    return {"received": up["received"] + len(data), "next_index": index + 1}


@router.post("/upload/{upload_id}/complete", status_code=201)
async def upload_complete(upload_id: str, user: dict = Depends(current_user)):
    up = await _owned_upload(upload_id, user)
    path = _upload_dir(upload_id) / "data.part"
    try:
        if up["received"] != up["size"] or not path.exists():
            raise HTTPException(status_code=400, detail="The upload is incomplete. Please try again.")
        data = await run_in_threadpool(path.read_bytes)
        return await _store_dataset(user, data, up["filename"], up["ext"])
    finally:
        shutil.rmtree(_upload_dir(upload_id), ignore_errors=True)
        await db.upload_sessions.delete_one({"id": upload_id})


@router.delete("/upload/{upload_id}")
async def upload_cancel(upload_id: str, user: dict = Depends(current_user)):
    await _owned_upload(upload_id, user)
    shutil.rmtree(_upload_dir(upload_id), ignore_errors=True)
    await db.upload_sessions.delete_one({"id": upload_id})
    return {"cancelled": True}


@router.get("/samples")
async def list_samples():
    return [{"key": k, "name": v["name"], "description": v["description"]} for k, v in SAMPLES.items()]


class SampleIn(BaseModel):
    key: str = Field(..., max_length=40)


@router.post("/samples/import", status_code=201, dependencies=[Depends(rate_limit("upload", 15))])
async def import_sample(body: SampleIn, user: dict = Depends(current_user)):
    s = SAMPLES.get(body.key)
    if not s:
        raise HTTPException(status_code=404, detail="Sample dataset not found.")
    data = (SAMPLE_DIR / s["file"]).read_bytes()
    return await _store_dataset(user, data, s["file"], "csv", is_sample=True, name=s["name"], description=s["description"])


@router.get("")
async def list_datasets(user: dict = Depends(current_user)):
    items = await db.datasets.find({"user_id": user["user_id"], "is_deleted": False},
                                   {**PUBLIC_FIELDS, "columns": 0}).sort("created_at", -1).to_list(500)
    for d in items:
        d["quality_score"] = (d.pop("quality", {}) or {}).get("quality_score")
    return items


@router.get("/{dataset_id}")
async def get_dataset(dataset_id: str, user: dict = Depends(current_user)):
    ds = await get_owned_dataset(dataset_id, user)
    ds.pop("storage_path", None)
    ds.pop("user_id", None)
    runs = await db.analysis_runs.find({"dataset_id": dataset_id, "user_id": user["user_id"]},
                                       {"_id": 0, "id": 1, "analysis_type": 1, "status": 1, "completed_at": 1}).sort("started_at", -1).to_list(50)
    ds["analysis_runs"] = runs
    return ds


@router.delete("/{dataset_id}")
async def delete_dataset(dataset_id: str, user: dict = Depends(current_user)):
    await get_owned_dataset(dataset_id, user)
    uid = user["user_id"]
    run_ids = [r["id"] for r in await db.analysis_runs.find({"dataset_id": dataset_id, "user_id": uid}, {"id": 1}).to_list(1000)]
    await db.anomaly_results.delete_many({"analysis_run_id": {"$in": run_ids}})
    await db.cluster_results.delete_many({"analysis_run_id": {"$in": run_ids}})
    await db.analysis_runs.delete_many({"dataset_id": dataset_id, "user_id": uid})
    await db.investigations.delete_many({"dataset_id": dataset_id, "user_id": uid})
    await db.schedules.delete_many({"dataset_id": dataset_id, "user_id": uid})
    await db.reports.update_many({"dataset_id": dataset_id, "user_id": uid}, {"$set": {"is_deleted": True}})
    await db.datasets.update_one({"id": dataset_id, "user_id": uid}, {"$set": {"is_deleted": True, "upload_status": "deleted"}})
    frame_cache.drop(dataset_id)
    return {"deleted": True, "id": dataset_id}


@router.get("/{dataset_id}/preview")
async def dataset_preview(dataset_id: str, page: int = Query(1, ge=1), page_size: int = Query(25, ge=5, le=100),
                          search: str | None = Query(None, max_length=100), sort: str | None = None,
                          order: str = Query("asc", pattern="^(asc|desc)$"), filter_col: str | None = None,
                          filter_val: str | None = Query(None, max_length=100), user: dict = Depends(current_user)):
    ds = await get_owned_dataset(dataset_id, user)
    df, types, _ = await load_frame(ds)
    try:
        return await run_in_threadpool(ml.preview, df, types, page, page_size, search, sort, order, filter_col, filter_val)
    except ml.DataError as e:
        raise HTTPException(status_code=422, detail=str(e))


@router.get("/{dataset_id}/statistics")
async def dataset_statistics(dataset_id: str, user: dict = Depends(current_user)):
    ds = await get_owned_dataset(dataset_id, user)
    df, types, _ = await load_frame(ds)
    stats = await run_in_threadpool(ml.describe, df, types)
    return {"columns": ds["columns"], "quality": ds["quality"], **stats}


@router.get("/{dataset_id}/features")
async def dataset_features(dataset_id: str, user: dict = Depends(current_user)):
    ds = await get_owned_dataset(dataset_id, user)
    df, types, _ = await load_frame(ds)
    return {"features": ml.candidate_features(df, types),
            "date_columns": [c for c, t in types.items() if t == "datetime"]}


@router.get("/{dataset_id}/correlation")
async def dataset_correlation(dataset_id: str, user: dict = Depends(current_user)):
    ds = await get_owned_dataset(dataset_id, user)
    df, types, _ = await load_frame(ds)
    return await run_in_threadpool(ml.correlation, df, types)


@router.get("/{dataset_id}/download", dependencies=[Depends(rate_limit("download", 30))])
async def dataset_download(dataset_id: str, format: str = Query("csv", pattern="^(csv|xlsx)$"), user: dict = Depends(current_user)):
    """Download the dataset's actual stored data (for preprocessed copies: the processed values)."""
    ds = await get_owned_dataset(dataset_id, user)
    df, _, _ = await load_frame(ds)
    if ds.get("parent_dataset_id"):
        base = "PatternX_Preprocessed_Dataset"
    else:
        base = "PatternX_" + (re.sub(r"[^A-Za-z0-9]+", "_", ds["dataset_name"]).strip("_")[:60] or "Dataset")

    def build():
        if format == "csv":
            # UTF-8 BOM so Excel detects the encoding; values written exactly as processed.
            return df.to_csv(index=False, date_format="%Y-%m-%d %H:%M:%S").encode("utf-8-sig")
        if len(df) > 1_048_575 or len(df.columns) > 16_384:
            raise ml.DataError("This dataset is larger than an Excel sheet allows. Please download it as CSV instead.")
        buf = io.BytesIO()
        out = df.copy()
        for c in out.select_dtypes(include=["datetimetz"]).columns:
            out[c] = out[c].dt.tz_localize(None)
        with pd.ExcelWriter(buf, engine="openpyxl") as xw:
            out.to_excel(xw, index=False, sheet_name="Data")
        return buf.getvalue()

    try:
        data = await run_in_threadpool(build)
    except ml.DataError as e:
        raise HTTPException(status_code=422, detail=str(e))
    ctype = "text/csv; charset=utf-8" if format == "csv" else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    logger.info("Dataset %s downloaded as %s by %s", ds["id"], format, user["user_id"])
    return Response(content=data, media_type=ctype, headers={
        "Content-Disposition": f'attachment; filename="{base}.{format}"', "X-Row-Count": str(len(df)),
        "Access-Control-Expose-Headers": "Content-Disposition, X-Row-Count"})
