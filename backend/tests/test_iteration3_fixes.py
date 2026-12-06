# Regression tests for iteration-2 fixes: clustering label eval skips all-zero labels, DBSCAN noise wording,
# compare parameters_used, cron empty body, review+search combined filter.
import os
import requests
import pytest
from pymongo import MongoClient

from test_ml_engine import API, CARD, MOBILE, RETAIL, USER_A, USER_B, _secret, _session, start, wait  # noqa

ST = {}


@pytest.fixture(scope="module")
def a():
    return _session(USER_A)


def _mongo():
    env = dict(l.strip().split("=", 1) for l in open("/app/backend/.env") if "=" in l)
    return MongoClient(env["MONGO_URL"].strip('"'))[env["DB_NAME"].strip('"')]


# ---- clustering runs (DBSCAN auto + GMM auto on Mobile) ----
def test_mobile_dbscan_and_gmm_auto(a):
    r1 = start(a, "clustering", {"dataset_id": MOBILE, "algorithm": "dbscan"})
    r2 = start(a, "clustering", {"dataset_id": MOBILE, "algorithm": "gmm"})
    assert r1.status_code == 202 and r2.status_code == 202, (r1.text, r2.text)
    d, g = wait(a, r1.json()["id"]), wait(a, r2.json()["id"])
    assert d["status"] == "completed", d.get("error")
    assert g["status"] == "completed", g.get("error")
    ST["dbscan"], ST["gmm"] = d, g


def test_cluster_label_eval_skips_all_zero(a):
    for k in ("dbscan", "gmm"):
        cols = [x["column"] for x in ST[k]["summary"]["label_evaluation"]]
        assert "isFraud" in cols, (k, cols)
        assert "isFlaggedFraud" not in cols, (k, cols)


def test_dbscan_noise_description(a):
    s = ST["dbscan"]["summary"]
    noise = [p for p in s["profiles"] if p["cluster"] == 0]
    if not s["noise_records"]:
        pytest.skip("no noise records")
    desc = noise[0]["description"]
    print(desc)
    assert desc.startswith("Noise: DBSCAN left ")
    assert desc.count("records") == 1, desc
    assert "sparse records (" in desc


def test_compare_parameters_used(a):
    d = a.get(f"{API}/compare", params={"dataset_id": MOBILE}).json()
    cl = {c["algorithm_key"]: c for c in d["clustering"]}
    assert cl["dbscan"]["run_id"] == ST["dbscan"]["id"]
    p = cl["dbscan"]["parameters"]
    assert isinstance(p.get("eps"), (int, float)) and p["eps"] > 0, p
    assert isinstance(p.get("min_samples"), int), p
    assert p["eps"] == ST["dbscan"]["summary"]["parameters_used"]["eps"]
    assert cl["gmm"]["parameters"].get("covariance_type") in ("full", "diag", "tied", "spherical"), cl["gmm"]["parameters"]


# ---- cron empty body (reuses an already-processed webhook id so no schedules are re-run) ----
def test_cron_empty_body_200():
    db = _mongo()
    prev = db.cron_runs.find_one({}, {"_id": 0, "run_id": 1}, sort=[("received_at", -1)])
    hid = prev["run_id"] if prev else None
    h = {"Authorization": f"Bearer {_secret()}"}
    if hid:
        h["X-Webhook-Id"] = hid
    url = f"{API}/cron/weekly-reanalysis"
    r = requests.post(url, headers=h)
    assert r.status_code == 200, r.text
    r2 = requests.post(url, headers={**h, "Content-Type": "text/plain"}, data="not json")
    assert r2.status_code == 200, r2.text
    assert requests.post(url).status_code == 401


# ---- review filter combined with Row search ----
def test_review_plus_search(a):
    rid = next(r["id"] for r in a.get(f"{API}/analysis", params={"dataset_id": CARD, "status": "completed", "analysis_type": "anomaly"}).json()
               if r.get("algorithm_key") == "iforest")
    items = a.get(f"{API}/analysis/{rid}/results", params={"page_size": 5}).json()["items"]
    reviewed_idx = None
    lst = a.get(f"{API}/investigations", params={"run_id": rid}).json()["items"]
    existing = {i["record_index"] for i in lst}
    cand = [i["record_index"] for i in items if i["record_index"] not in existing]
    idx, other = cand[0], cand[1]
    inv = a.put(f"{API}/investigations", json={"analysis_run_id": rid, "record_index": idx, "status": "Open", "notes": "TEST_ combo"}).json()
    try:
        r = a.get(f"{API}/analysis/{rid}/results", params={"review": "reviewed", "search": f"Row {idx + 1}"}).json()
        assert r["total"] == 1 and r["items"][0]["record_index"] == idx, r
        r = a.get(f"{API}/analysis/{rid}/results", params={"review": "reviewed", "search": f"Row {other + 1}"}).json()
        assert r["total"] == 0, r
        r = a.get(f"{API}/analysis/{rid}/results", params={"review": "unreviewed", "search": f"Row {other + 1}"}).json()
        assert r["total"] == 1 and r["items"][0]["record_index"] == other, r
        r = a.get(f"{API}/analysis/{rid}/results", params={"review": "unreviewed", "search": f"Row {idx + 1}"}).json()
        assert r["total"] == 0, r
    finally:
        assert a.delete(f"{API}/investigations/{inv['id']}").status_code == 200
