import io
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

import ml
import preprocess
from core import current_user, now_iso, rate_limit
from routes_datasets import _store_dataset, get_owned_dataset, load_frame

router = APIRouter(prefix="/api/datasets", tags=["preprocessing"])


class PreprocessIn(BaseModel):
    features: list[str] | None = Field(None, max_length=500)
    drop_duplicates: bool = False
    fix_types: bool = False
    drop_empty_columns: bool = False
    numeric_missing: Literal["keep", "drop_rows", "mean", "median", "zero"] = "keep"
    categorical_missing: Literal["keep", "drop_rows", "mode", "constant"] = "keep"
    encoding: Literal["none", "onehot", "label"] = "none"
    scaling: Literal["none", "standard", "minmax", "robust"] = "none"


class ApplyIn(PreprocessIn):
    name: str | None = Field(None, max_length=120)


async def _run(dataset_id: str, cfg: PreprocessIn, user: dict):
    ds = await get_owned_dataset(dataset_id, user)
    df, types, _ = await load_frame(ds)
    try:
        new_df, steps, stats = await run_in_threadpool(preprocess.run, df, types, cfg.model_dump())
    except ml.DataError as e:
        raise HTTPException(status_code=422, detail=str(e))
    return ds, new_df, steps, stats


@router.get("/{dataset_id}/preprocess/overview")
async def preprocess_overview(dataset_id: str, user: dict = Depends(current_user)):
    ds = await get_owned_dataset(dataset_id, user)
    df, types, _ = await load_frame(ds)
    return {"dataset_id": ds["id"], "dataset_name": ds["dataset_name"], "rows": len(df), "columns": preprocess.column_overview(df, types),
            "duplicate_rows": int(ds.get("quality", {}).get("duplicate_rows", 0) or 0), "parent_dataset_id": ds.get("parent_dataset_id"),
            "preprocessing": ds.get("preprocessing")}


@router.post("/{dataset_id}/preprocess/preview", dependencies=[Depends(rate_limit("preprocess", 40))])
async def preprocess_preview(dataset_id: str, body: PreprocessIn, user: dict = Depends(current_user)):
    _, new_df, steps, stats = await _run(dataset_id, body, user)
    return preprocess.preview_payload(new_df, steps, stats)


@router.post("/{dataset_id}/preprocess/apply", status_code=201, dependencies=[Depends(rate_limit("upload", 15))])
async def preprocess_apply(dataset_id: str, body: ApplyIn, user: dict = Depends(current_user)):
    ds, new_df, steps, stats = await _run(dataset_id, body, user)

    def to_csv():
        buf = io.StringIO()
        new_df.to_csv(buf, index=False)
        return buf.getvalue().encode("utf-8")

    data = await run_in_threadpool(to_csv)
    prepared = await run_in_threadpool(ml.prepare, ml.parse_file(data, "csv"))
    name = (body.name or "").strip() or f"{ds['dataset_name'][:90]} – preprocessed"
    cfg = body.model_dump(exclude={"name"})
    extra = {"parent_dataset_id": ds["id"], "parent_dataset_name": ds["dataset_name"],
             "preprocessing": {"config": cfg, "steps": steps, "stats": stats, "created_at": now_iso()}}
    base = ds["original_filename"].rsplit(".", 1)[0][:80]
    return await _store_dataset(user, data, f"{base}_preprocessed.csv", "csv", is_sample=ds.get("is_sample", False), name=name,
                                description=f"Preprocessed copy of '{ds['dataset_name']}'. The original dataset is unchanged.",
                                extra=extra, frame=prepared)
