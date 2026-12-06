# PatternX multi-algorithm ML engine tests: anomaly (iforest/lof/ocsvm), clustering (kmeans/dbscan/gmm),
# compare dashboard, saved investigations, weekly schedules + cron webhook, ownership isolation.
import os
import subprocess
import time
import uuid

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL")
if not BASE_URL:
    for line in open("/app/frontend/.env"):
        if line.startswith("REACT_APP_BACKEND_URL="):
            BASE_URL = line.split("=", 1)[1].strip()
BASE_URL = BASE_URL.rstrip("/")
API = f"{BASE_URL}/api"
USER_A = "analyst+clerk_test@example.com"
USER_B = "reviewer+clerk_test@example.com"
CARD = "e49bb42a-4411-41ff-a4d5-eb529afd5e4a"
MOBILE = "97c15373-6ebb-4065-9116-26b1ecd34f1f"
RETAIL = "d49954c1-4b4b-456c-849c-0101884d7c3f"
ANOM = ["iforest", "lof", "ocsvm"]
CLUS = ["kmeans", "dbscan", "gmm"]


def _secret():
    for line in open("/app/backend/.env"):
        if line.startswith("WEBHOOK_CRON_SECRET="):
            return line.split("=", 1)[1].strip().strip('"')


def _session(email):
    tok = subprocess.check_output(["python3", "/app/scripts/clerk_token.py", email], text=True).strip()
    s = requests.Session()
    s.headers["Authorization"] = f"Bearer {tok}"
    return s


@pytest.fixture(scope="module")
def a():
    return _session(USER_A)


@pytest.fixture(scope="module")
def b():
    return _session(USER_B)


STATE = {}


def start(s, kind, body):
    path = "anomaly-detection" if kind == "anomaly" else "clustering"
    for _ in range(6):
        r = s.post(f"{API}/analysis/{path}", json=body)
        if r.status_code != 429:
            return r
        time.sleep(15)
    return r


def wait(s, run_id, timeout=240):
    t0 = time.time()
    while time.time() - t0 < timeout:
        r = s.get(f"{API}/analysis/{run_id}").json()
        if r["status"] in ("completed", "failed"):
            return r
        time.sleep(2)
    raise AssertionError(f"run {run_id} timed out")


@pytest.fixture(scope="module")
def custom_ds(a):
    csv = "id,amount,qty,region,note,score\n"
    import random
    random.seed(1)
    for i in range(300):
        amt = "" if i % 17 == 0 else f"{random.gauss(100, 20):.2f}"
        qty = "" if i % 23 == 0 else str(random.randint(1, 9))
        reg = "" if i % 29 == 0 else random.choice(["North", "South", "East", "West"])
        csv += f"{i},{amt},{qty},{reg},free text number {random.randint(0, 99999)},{random.random():.3f}\n"
    csv += "300,99999,500,North,outlier,0.5\n"
    r = a.post(f"{API}/datasets/upload", files={"file": ("TEST_ml_custom.csv", csv.encode(), "text/csv")})
    assert r.status_code == 201, r.text
    did = r.json()["id"]
    yield did
    a.delete(f"{API}/datasets/{did}")


# ---- validation ----
@pytest.mark.parametrize("path,body", [
    ("anomaly-detection", {"dataset_id": CARD, "algorithm": "xgboost"}),
    ("anomaly-detection", {"dataset_id": CARD, "algorithm": "iforest", "n_estimators": 10}),
    ("anomaly-detection", {"dataset_id": CARD, "algorithm": "ocsvm", "kernel": "bad"}),
    ("clustering", {"dataset_id": CARD, "algorithm": "spectral"}),
    ("clustering", {"dataset_id": CARD, "algorithm": "dbscan", "eps": 0}),
    ("clustering", {"dataset_id": CARD, "algorithm": "gmm", "covariance_type": "weird"}),
])
def test_invalid_params_422(a, path, body):
    r = a.post(f"{API}/analysis/{path}", json=body)
    assert r.status_code == 422, r.text


# ---- every algorithm on every dataset (different algorithms run concurrently) ----
@pytest.mark.parametrize("ds_key", ["card", "mobile", "retail", "custom"])
def test_all_algorithms_dataset(a, ds_key, custom_ds):
    did = {"card": CARD, "mobile": MOBILE, "retail": RETAIL, "custom": custom_ds}[ds_key]
    runs = {}
    params = {"iforest": {"n_estimators": 150}, "lof": {"n_neighbors": 25}, "ocsvm": {"kernel": "rbf", "gamma": "auto"}}
    for algo in ANOM:
        r = start(a, "anomaly", {"dataset_id": did, "algorithm": algo, "contamination": 0.05, **params[algo]})
        assert r.status_code == 202, f"{algo}: {r.status_code} {r.text}"
        assert r.json()["algorithm_key"] == algo
        runs[algo] = r.json()["id"]
    for algo in CLUS:
        r = start(a, "clustering", {"dataset_id": did, "algorithm": algo})
        assert r.status_code == 202, f"{algo}: {r.status_code} {r.text}"
        runs[algo] = r.json()["id"]
    errors = []
    for algo, rid in runs.items():
        run = wait(a, rid)
        if run["status"] == "failed":
            # must be graceful: a clear message, not the generic crash text
            assert run["error"] and "unexpectedly" not in run["error"], f"{ds_key}/{algo}: {run['error']}"
            errors.append(f"{algo}: {run['error']}")
            continue
        s = run["summary"]
        assert s["algorithm"] == algo and s["algorithm_name"]
        assert isinstance(s["execution_seconds"], (int, float))
        assert isinstance(s["suitability_notes"], list)
        assert "stability" in s
        if algo in ANOM:
            assert s["anomalies"] > 0
            le = s["label_evaluation"]
            if ds_key in ("card", "mobile"):
                assert le, f"{ds_key}/{algo}: label_evaluation empty"
                for k in ("precision", "recall", "f1", "roc_auc", "confusion"):
                    assert k in le[0]
                c = le[0]["confusion"]
                assert c["tp"] + c["fp"] + c["fn"] + c["tn"] == s["total_records"]
            else:
                assert le == [], f"{ds_key}/{algo}: unexpected labels {le}"
        else:
            assert s["k"] >= 1 and s["profiles"]
            if algo == "dbscan":
                assert "noise_records" in s
            if algo == "gmm":
                assert 0 < s["mean_assignment_confidence"] <= 1
            if ds_key in ("card", "mobile"):
                assert s["label_evaluation"], f"{ds_key}/{algo}: cluster label eval empty"
        STATE[(ds_key, algo)] = rid
    print(ds_key, "graceful failures:", errors)


def test_duplicate_same_algo_409(a):
    r1 = start(a, "anomaly", {"dataset_id": RETAIL, "algorithm": "lof"})
    r2 = start(a, "anomaly", {"dataset_id": RETAIL, "algorithm": "lof"})
    r3 = start(a, "anomaly", {"dataset_id": RETAIL, "algorithm": "ocsvm"})
    assert r1.status_code == 202
    assert r2.status_code == 409 and "already running" in r2.json()["detail"]
    assert r3.status_code == 202
    wait(a, r1.json()["id"])
    wait(a, r3.json()["id"])


def test_dbscan_tiny_eps_fails_gracefully(a):
    r = start(a, "clustering", {"dataset_id": CARD, "algorithm": "dbscan", "eps": 0.01, "min_samples": 5})
    assert r.status_code == 202
    run = wait(a, r.json()["id"])
    assert run["status"] == "failed"
    assert "eps" in run["error"], run["error"]


def test_dbscan_noise_cluster_filter(a):
    r = start(a, "clustering", {"dataset_id": MOBILE, "algorithm": "dbscan", "eps": 1.5, "min_samples": 10})
    run = wait(a, r.json()["id"])
    assert run["status"] == "completed", run.get("error")
    s = run["summary"]
    noise = s["noise_records"]
    res = a.get(f"{API}/analysis/{run['id']}/results", params={"cluster": 0, "page_size": 10}).json()
    assert res["total"] == noise
    assert all(i["cluster_label"] == 0 for i in res["items"])
    if noise:
        assert any(p["cluster"] == 0 and p["description"].startswith("Noise") for p in s["profiles"])


# ---- compare ----
def test_compare(a, b):
    r = a.get(f"{API}/compare", params={"dataset_id": CARD})
    assert r.status_code == 200
    d = r.json()
    assert {x["algorithm_key"] for x in d["anomaly"]} == set(ANOM)
    assert {x["algorithm_key"] for x in d["clustering"]} == set(CLUS)
    assert d["has_labels"] is True
    assert len(d["overlap"]) == 3 and all(0 <= o["jaccard"] <= 1 for o in d["overlap"])
    assert sum(c["records"] for c in d["consensus"]) > 0
    assert isinstance(d["consensus_records"], list)
    for c in d["consensus_records"]:
        assert len(c["scores"]) == 3
    assert all(-1 <= x["ari"] <= 1 for x in d["cluster_agreement"])
    rr = a.get(f"{API}/compare", params={"dataset_id": RETAIL}).json()
    assert rr["has_labels"] is False
    assert b.get(f"{API}/compare", params={"dataset_id": CARD}).status_code == 404


# ---- investigations ----
def test_investigations_flow(a, b):
    rid = STATE.get(("card", "iforest"))
    if not rid:
        rid = next(r["id"] for r in a.get(f"{API}/analysis", params={"dataset_id": CARD, "status": "completed"}).json()
                   if r.get("algorithm_key") == "iforest")
    items = a.get(f"{API}/analysis/{rid}/results", params={"status": "Anomaly Detected", "page_size": 5}).json()["items"]
    idx0, idx1 = items[0]["record_index"], items[1]["record_index"]
    r = a.put(f"{API}/investigations", json={"analysis_run_id": rid, "record_index": idx0, "status": "Needs action", "notes": "TEST_ check"})
    assert r.status_code == 200, r.text
    inv = r.json()
    assert inv["status"] == "Needs action" and inv["notes"] == "TEST_ check" and inv["id"]
    r2 = a.put(f"{API}/investigations", json={"analysis_run_id": rid, "record_index": idx1, "status": "Dismissed"}).json()
    # upsert keeps same id
    again = a.put(f"{API}/investigations", json={"analysis_run_id": rid, "record_index": idx0, "status": "Needs action", "notes": "TEST_ updated"}).json()
    assert again["id"] == inv["id"] and again["notes"] == "TEST_ updated"
    lst = a.get(f"{API}/investigations", params={"run_id": rid}).json()
    assert lst["counts"]["Needs action"] == 1 and lst["counts"]["Dismissed"] == 1
    assert lst["reviewed"] == 2 and lst["confirmed_rate"] == 0.5
    rev = a.get(f"{API}/analysis/{rid}/results", params={"review": "reviewed"}).json()
    assert rev["total"] == 2 and all(i["review"] for i in rev["items"])
    unrev = a.get(f"{API}/analysis/{rid}/results", params={"review": "unreviewed", "page_size": 5}).json()
    assert unrev["total"] == 5000 - 2 and all(i["review"] is None for i in unrev["items"])
    assert a.put(f"{API}/investigations", json={"analysis_run_id": rid, "record_index": idx0, "status": "Bogus"}).status_code == 422
    assert b.put(f"{API}/investigations", json={"analysis_run_id": rid, "record_index": idx0, "status": "Open"}).status_code == 404
    assert b.delete(f"{API}/investigations/{inv['id']}").status_code == 404
    assert b.get(f"{API}/investigations", params={"run_id": rid}).json()["items"] == []
    for i in (inv["id"], r2["id"]):
        assert a.delete(f"{API}/investigations/{i}").status_code == 200
    assert a.get(f"{API}/investigations", params={"run_id": rid}).json()["items"] == []


# ---- schedules ----
def test_schedule_crud_and_run_now(a, b, custom_ds):
    r = a.put(f"{API}/schedules", json={"dataset_id": custom_ds, "algorithm": "lof", "contamination": 0.05, "enabled": True})
    assert r.status_code == 200, r.text
    sch = r.json()
    assert sch["algorithm_name"] == "Local Outlier Factor" and sch["enabled"] is True
    assert any(x["id"] == sch["id"] for x in a.get(f"{API}/schedules").json())
    assert b.put(f"{API}/schedules", json={"dataset_id": custom_ds}).status_code == 404
    assert b.post(f"{API}/schedules/{sch['id']}/run-now").status_code == 404
    assert a.post(f"{API}/schedules/{sch['id']}/run-now").status_code == 202
    status = None
    for _ in range(60):
        time.sleep(3)
        cur = next(x for x in a.get(f"{API}/schedules").json() if x["id"] == sch["id"])
        if cur["last_status"]:
            status = cur["last_status"]
            break
    assert status == "completed, email sent", status
    runs = a.get(f"{API}/analysis", params={"dataset_id": custom_ds, "analysis_type": "anomaly"}).json()
    assert runs[0]["source"] == "scheduled" and runs[0]["algorithm_key"] == "lof"
    upd = a.put(f"{API}/schedules", json={"dataset_id": custom_ds, "algorithm": "lof", "enabled": False}).json()
    assert upd["id"] == sch["id"] and upd["enabled"] is False
    assert b.delete(f"{API}/schedules/{sch['id']}").status_code == 404
    assert a.delete(f"{API}/schedules/{sch['id']}").status_code == 200
    assert a.delete(f"{API}/schedules/{sch['id']}").status_code == 404


# ---- cron webhook ----
def test_cron_webhook(a):
    url = f"{API}/cron/weekly-reanalysis"
    assert requests.post(url, json={}).status_code == 401
    assert requests.post(url, json={}, headers={"Authorization": "Bearer wrong"}).status_code == 401
    hid = f"TEST_{uuid.uuid4()}"
    h = {"Authorization": f"Bearer {_secret()}", "X-Webhook-Id": hid}
    before = {x["id"]: x["last_run_at"] for x in a.get(f"{API}/schedules").json()}
    r = requests.post(url, json={"run_id": hid}, headers=h)
    assert r.status_code == 200 and r.json()["accepted"] is True
    changed = None
    for _ in range(40):
        time.sleep(3)
        now = {x["id"]: (x["last_run_at"], x["last_status"]) for x in a.get(f"{API}/schedules").json()}
        changed = [k for k, v in now.items() if v[0] != before.get(k)]
        if changed:
            break
    assert changed, "cron did not re-run enabled schedule"
    stamp = {x["id"]: x["last_run_at"] for x in a.get(f"{API}/schedules").json()}
    r2 = requests.post(url, json={"run_id": hid}, headers=h)
    assert r2.status_code == 200
    time.sleep(12)
    assert {x["id"]: x["last_run_at"] for x in a.get(f"{API}/schedules").json()} == stamp, "duplicate webhook re-ran"
