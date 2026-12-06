import os
import time
import logging
import threading
from collections import defaultdict, deque, OrderedDict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import jwt
import requests
from dotenv import load_dotenv
from fastapi import Depends, HTTPException, Request
from motor.motor_asyncio import AsyncIOMotorClient
from starlette.concurrency import run_in_threadpool

load_dotenv(Path(__file__).parent / ".env")

from clerk_auth import require_user  # noqa: E402

client = AsyncIOMotorClient(os.environ["MONGO_URL"])
db = client[os.environ["DB_NAME"]]
logger = logging.getLogger("patternx")

APP_NAME = "patternx"
MAX_UPLOAD_MB = int(os.environ.get("MAX_UPLOAD_MB", "50"))
MAX_ANALYSIS_ROWS = int(os.environ.get("MAX_ANALYSIS_ROWS", "50000"))
EMERGENT_KEY = os.environ.get("EMERGENT_LLM_KEY")
STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
SAMPLE_DIR = Path(__file__).parent / "sample_data"

SAMPLES = {
    "credit_card": {
        "file": "credit_card_transactions_sample.csv",
        "name": "Sample – Card Transactions (5,000 rows)",
        "description": "Anonymised card transactions (PCA features V1–V28, Time, Amount) with a reference 'Class' label.",
    },
    "mobile_payments": {
        "file": "mobile_payments_sample.csv",
        "name": "Sample – Mobile Payments (6,000 rows)",
        "description": "Simulated mobile money transfers with balances, transaction type and reference labels.",
    },
    "online_retail": {
        "file": "online_retail_sample.csv",
        "name": "Sample – Online Retail Orders (6,000 rows)",
        "description": "E-commerce order lines with quantity, price, country and invoice dates.",
    },
}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------- Object storage ----------
_storage_key = None
_storage_lock = threading.Lock()


def init_storage(force: bool = False):
    global _storage_key
    with _storage_lock:
        if _storage_key and not force:
            return _storage_key
        resp = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": EMERGENT_KEY}, timeout=30)
        resp.raise_for_status()
        _storage_key = resp.json()["storage_key"]
        return _storage_key


def put_object(path: str, data: bytes, content_type: str) -> dict:
    for attempt in range(2):
        resp = requests.put(f"{STORAGE_URL}/objects/{path}",
                            headers={"X-Storage-Key": init_storage(force=attempt > 0), "Content-Type": content_type},
                            data=data, timeout=120)
        if resp.status_code == 404 and attempt == 0:
            continue
        resp.raise_for_status()
        return resp.json()


def get_object(path: str) -> bytes:
    for attempt in range(2):
        resp = requests.get(f"{STORAGE_URL}/objects/{path}",
                            headers={"X-Storage-Key": init_storage(force=attempt > 0)}, timeout=120)
        if resp.status_code == 404 and attempt == 0:
            continue
        resp.raise_for_status()
        return resp.content


# ---------- Users ----------
def _fetch_clerk_profile(user_id: str) -> dict:
    try:
        r = requests.get(f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
                         headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "patternx"})
        r.raise_for_status()
        u = r.json()
        primary = next((e["email_address"] for e in u.get("email_addresses", [])
                        if e.get("id") == u.get("primary_email_address_id")), "")
        name = " ".join(x for x in [u.get("first_name"), u.get("last_name")] if x) or (primary.split("@")[0] if primary else "")
        return {"email": primary, "name": name}
    except Exception:
        logger.warning("Clerk profile lookup failed for a user")
        return {"email": "", "name": ""}


DEFAULT_SETTINGS = {"default_contamination": 0.05, "default_clusters": 4, "ai_insights_consent": False}


async def current_user(user: dict = Depends(require_user)) -> dict:
    uid = user["user_id"]
    doc = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if doc is None or not doc.get("email"):
        prof = await run_in_threadpool(_fetch_clerk_profile, uid)
        await db.users.update_one(
            {"user_id": uid},
            {"$setOnInsert": {"user_id": uid, "created_at": now_iso(), "settings": DEFAULT_SETTINGS,
                              "organization": "", "job_title": ""},
             "$set": {"email": prof["email"], **({"name": prof["name"]} if not (doc or {}).get("name") else {})}},
            upsert=True)
        doc = await db.users.find_one({"user_id": uid}, {"_id": 0})
    doc["settings"] = {**DEFAULT_SETTINGS, **(doc.get("settings") or {})}
    return doc


# ---------- Rate limiting ----------
_hits: dict = defaultdict(deque)


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "unknown")


def _caller_key(request: Request) -> str:
    # Signed-in calls are limited per account (unverified sub is fine: a forged one fails auth right after).
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        try:
            return "u:" + jwt.decode(auth[7:], options={"verify_signature": False}).get("sub", "")
        except jwt.PyJWTError:
            pass
    return "ip:" + client_ip(request)


def rate_limit(bucket: str, limit: int, window: int = 60):
    async def dep(request: Request):
        key = f"{bucket}:{_caller_key(request)}"
        q = _hits[key]
        t = time.monotonic()
        while q and t - q[0] > window:
            q.popleft()
        if len(q) >= limit:
            raise HTTPException(status_code=429, detail="Too many requests. Please wait a moment and try again.")
        q.append(t)
    return dep


# ---------- Helpers ----------
def clean_value(v):
    if v is None:
        return None
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.floating, float)):
        f = float(v)
        return None if (np.isnan(f) or np.isinf(f)) else round(f, 6)
    if isinstance(v, (np.bool_,)):
        return bool(v)
    if isinstance(v, pd.Timestamp):
        return None if pd.isna(v) else v.isoformat()
    try:
        if pd.isna(v):
            return None
    except (TypeError, ValueError):
        pass
    return v if isinstance(v, (int, str, bool)) else str(v)


class LRU:
    def __init__(self, size: int):
        self.size, self.data, self.lock = size, OrderedDict(), threading.Lock()

    def get(self, key):
        with self.lock:
            if key in self.data:
                self.data.move_to_end(key)
                return self.data[key]
        return None

    def set(self, key, value):
        with self.lock:
            self.data[key] = value
            self.data.move_to_end(key)
            while len(self.data) > self.size:
                self.data.popitem(last=False)

    def drop(self, key):
        with self.lock:
            self.data.pop(key, None)


frame_cache = LRU(6)
