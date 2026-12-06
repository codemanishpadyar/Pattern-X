# PatternX API regression tests: auth, isolation, uploads, explorer, analysis, reports, profile/settings, public endpoints
import io
import os
import subprocess
import time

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


def _token(email):
    return subprocess.check_output(["python3", "/app/scripts/clerk_token.py", email], text=True).strip()


def _session(email):
    s = requests.Session()
    s.headers["Authorization"] = f"Bearer {_token(email)}"
    return s


@pytest.fixture(scope="module")
def a():
    return _session(USER_A)


@pytest.fixture(scope="module")
def b():
    return _session(USER_B)


@pytest.fixture(scope="module")
def created(a, b):
    ids = {"a": [], "b": []}
    yield ids
    for key, s in (("a", a), ("b", b)):
        for did in ids[key]:
            s.delete(f"{API}/datasets/{did}")


def upload(s, name, content, created_list=None, ctype="text/csv"):
    for _ in range(3):
        r = s.post(f"{API}/datasets/upload", files={"file": (name, content, ctype)})
        if r.status_code != 429:
            break
        time.sleep(30)
    if r.status_code == 201 and created_list is not None:
        created_list.append(r.json()["id"])
    return r


def wait_run(s, run_id, timeout=120):
    t = time.time()
    while time.time() - t < timeout:
        r = s.get(f"{API}/analysis/{run_id}").json()
        if r["status"] in ("completed", "failed"):
            return r
        time.sleep(2)
    raise AssertionError("run timeout")


def start(s, kind, body):
    for _ in range(3):
        r = s.post(f"{API}/analysis/{kind}", json=body)
        if r.status_code != 429:
            return r
        time.sleep(30)
    return r


SMALL_CSV = "id,amount,qty,cat\n" + "\n".join(f"{i},{(i * 37) % 500 + (5000 if i == 7 else 0)},{i % 9},{'abc'[i % 3]}" for i in range(1, 61))


# ---- Public ----
def test_health_and_demo():
    assert requests.get(f"{API}/health").json()["status"] == "ok"
    d = requests.get(f"{API}/demo", timeout=120).json()
    assert d["dataset"]["rows"] > 0 and d["anomaly"]["total_records"] > 0
    assert len(d["top_anomalies"]) > 0 and len(d["scatter"]) > 0


def test_contact_validation_and_submit():
    r = requests.post(f"{API}/contact", json={"name": "", "email": "bad", "message": "x"})
    assert r.status_code == 422
    r = requests.post(f"{API}/contact", json={"name": "TEST_user", "email": "test@example.com", "message": "TEST_ hello there"})
    assert r.status_code == 201 and r.json()["ok"] is True


# ---- Auth ----
@pytest.mark.parametrize("path", ["/datasets", "/analysis", "/reports", "/dashboard/overview", "/dashboard/charts",
                                  "/analytics?dataset_id=x", "/auth/me"])
def test_protected_requires_auth(path):
    assert requests.get(f"{API}{path}").status_code == 401
    assert requests.get(f"{API}{path}", headers={"Authorization": "Bearer invalid.token.here"}).status_code == 401


def test_me(a):
    r = a.get(f"{API}/auth/me")
    assert r.status_code == 200 and r.json()["email"] == USER_A


# ---- Upload edge cases ----
def test_upload_rejections(b):
    assert upload(b, "TEST_x.txt", b"a,b\n1,2").status_code == 415
    assert upload(b, "TEST_x.exe", b"MZ\x00").status_code == 415
    r = upload(b, "TEST_empty.csv", b"")
    assert r.status_code == 422, r.text
    r = upload(b, "TEST_hdr.csv", b"a,b,c\n")
    assert r.status_code == 422, r.text
    r = upload(b, "TEST_bin.csv", bytes(range(256)) * 20)
    assert r.status_code == 422, r.text


def test_upload_oversized(b):
    big = b"a,b\n" + b"1,2\n" * (13 * 1024 * 1024 + 10)  # ~52MB
    r = upload(b, "TEST_big.csv", big)
    assert r.status_code == 413, r.status_code


def test_upload_csv_malicious_name_and_isolation(a, b, created):
    r = upload(a, "../../etc/TEST_passwd.csv", SMALL_CSV.encode(), created["a"])
    assert r.status_code == 201, r.text
    d = r.json()
    assert "/" not in d["original_filename"] and ".." not in d["original_filename"].replace("..", "", 0)[:2]
    assert d["row_count"] == 60 and d["column_count"] == 4 and "quality" in d
    did = d["id"]
    # isolation
    for path in (f"/datasets/{did}", f"/datasets/{did}/preview", f"/datasets/{did}/statistics", f"/analytics?dataset_id={did}"):
        assert b.get(f"{API}{path}").status_code == 404, path
    assert b.delete(f"{API}/datasets/{did}").status_code == 404
    assert b.post(f"{API}/analysis/anomaly-detection", json={"dataset_id": did}).status_code == 404
    assert b.post(f"{API}/reports/generate", json={"dataset_id": did, "format": "pdf"}).status_code == 404
    # report with no analysis -> 409
    assert a.post(f"{API}/reports/generate", json={"dataset_id": did, "format": "pdf"}).status_code == 409


def test_upload_xlsx(b, created):
    import openpyxl
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["amount", "qty", "label"])
    for i in range(30):
        ws.append([i * 3.5, i % 4, "x" if i % 2 else "y"])
    buf = io.BytesIO()
    wb.save(buf)
    r = upload(b, "TEST_book.xlsx", buf.getvalue(), created["b"],
               "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    assert r.status_code == 201, r.text
    assert r.json()["row_count"] == 30 and r.json()["file_type"] == "xlsx"


# ---- Explorer ----
def test_preview_search_sort_filter(a, created):
    did = created["a"][0]
    r = a.get(f"{API}/datasets/{did}/preview", params={"page_size": 10, "sort": "amount", "order": "desc"})
    assert r.status_code == 200, r.text
    p = r.json()
    print("preview keys", list(p.keys()))
    rows = p.get("rows") or p.get("items")
    assert len(rows) == 10
    r = a.get(f"{API}/datasets/{did}/preview", params={"filter_col": "amount", "filter_val": ">1000"})
    assert r.status_code == 200 and r.json()["total"] == 1, r.text
    assert a.get(f"{API}/datasets/{did}/preview", params={"filter_col": "amount", "filter_val": ">abc"}).status_code == 422
    r = a.get(f"{API}/datasets/{did}/preview", params={"filter_col": "cat", "filter_val": "a"})
    assert r.status_code == 200 and r.json()["total"] == 20
    r = a.get(f"{API}/datasets/{did}/statistics")
    assert r.status_code == 200 and "quality" in r.json()


# ---- Analysis ----
def test_anomaly_run_flow_and_isolation(a, b, created):
    did = created["a"][0]
    r = start(a, "anomaly-detection", {"dataset_id": did, "contamination": 0.05})
    assert r.status_code == 202, r.text
    r2 = a.post(f"{API}/analysis/anomaly-detection", json={"dataset_id": did})
    assert r2.status_code == 409, r2.status_code
    run = wait_run(a, r.json()["id"])
    assert run["status"] == "completed", run.get("error")
    s = run["summary"]
    assert s["total_records"] == 60 and s["normal"] + s["anomalies"] + s["investigate"] == 60
    rid = run["id"]
    res = a.get(f"{API}/analysis/{rid}/results", params={"status": "flagged"}).json()
    assert res["total"] == s["anomalies"] + s["investigate"]
    assert all("fraud" not in (i.get("explanation") or "").lower() for i in res["items"])
    top = a.get(f"{API}/analysis/{rid}/results").json()["items"][0]
    assert top["record_index"] == 6, f"expected injected outlier row 7 top, got {top['record_reference']}"
    exp = a.get(f"{API}/analysis/{rid}/export")
    assert exp.status_code == 200 and exp.text.startswith("record_reference") and len(exp.text.splitlines()) == 61
    cmp_ = a.get(f"{API}/analysis/{rid}/records", params={"rows": "0,6"})
    assert cmp_.status_code == 200 and len(cmp_.json()["items"]) == 2
    for path in (f"/analysis/{rid}", f"/analysis/{rid}/results", f"/analysis/{rid}/export", f"/analysis/{rid}/records?rows=0"):
        assert b.get(f"{API}{path}").status_code == 404, path
    assert b.post(f"{API}/analysis/{rid}/ai-insights", json={"consent": True}).status_code == 404
    # report on this dataset; isolation on download/delete
    rep = a.post(f"{API}/reports/generate", json={"dataset_id": did, "format": "csv"})
    assert rep.status_code == 201, rep.text
    rep_id = rep.json()["id"]
    assert b.get(f"{API}/reports/{rep_id}/download").status_code == 404
    assert b.delete(f"{API}/reports/{rep_id}").status_code == 404
    assert a.get(f"{API}/reports/{rep_id}/download").status_code == 200


def test_clustering_auto_and_fixed(a, created):
    did = created["a"][0]
    run = wait_run(a, start(a, "clustering", {"dataset_id": did}).json()["id"])
    assert run["status"] == "completed", run.get("error")
    assert 2 <= run["summary"]["k"] <= 10
    run = wait_run(a, start(a, "clustering", {"dataset_id": did, "n_clusters": 3}).json()["id"])
    assert run["status"] == "completed" and run["summary"]["k"] == 3
    sc = a.get(f"{API}/analysis/{run['id']}/scatter").json()
    assert len(sc["points"]) == 60
    r = a.get(f"{API}/analysis/{run['id']}/results", params={"cluster": 1}).json()
    assert all(i["cluster_label"] == 1 for i in r["items"])
    assert a.post(f"{API}/analysis/clustering", json={"dataset_id": did, "n_clusters": 11}).status_code == 422


def test_analysis_edge_cases(b, created):
    cases = {
        "TEST_missing.csv": ("a,b,c\n" + "\n".join(f"{i},{'' if i % 4 == 0 else i * 2},{i % 3}" for i in range(40)), "completed"),
        "TEST_dupes.csv": ("a,b\n" + "1,2\n" * 20 + "\n".join(f"{i},{i * 3}" for i in range(20)), "completed"),
        "TEST_const.csv": ("a,b,k\n" + "\n".join(f"{i},{i % 7},5" for i in range(40)), "completed"),
        "TEST_text.csv": ("name,city\n" + "\n".join(f"n{i},c{i % 3}" for i in range(40)), "failed"),
        "TEST_tiny.csv": ("a,b\n" + "\n".join(f"{i},{i}" for i in range(5)), "failed"),
    }
    results = {}
    for name, (csv, expected) in cases.items():
        r = upload(b, name, csv.encode(), created["b"])
        assert r.status_code == 201, (name, r.text)
        sr = start(b, "anomaly-detection", {"dataset_id": r.json()["id"]})
        if sr.status_code != 202:
            results[name] = ("start", sr.status_code, sr.text)
            continue
        run = wait_run(b, sr.json()["id"])
        results[name] = (run["status"], run.get("error"))
    print(results)
    for name, (_, expected) in cases.items():
        got = results[name]
        assert got[0] == expected or (expected == "failed" and got[1] in (422, 400)), (name, got)
        if expected == "failed" and got[0] == "failed":
            assert "unexpectedly" not in (got[1] or ""), (name, got)


# ---- Dashboard & analytics ----
def test_overview_and_charts(a):
    o = a.get(f"{API}/dashboard/overview").json()
    ds = a.get(f"{API}/datasets").json()
    assert o["total_datasets"] == len(ds)
    assert o["total_anomalies"] >= 0 and o["total_records_analyzed"] > 0
    c = a.get(f"{API}/dashboard/charts")
    assert c.status_code == 200 and c.json()["normal_vs_anomalous"]


def test_analytics_retail_dates(a):
    ds = [d for d in a.get(f"{API}/datasets").json() if "Retail" in d["dataset_name"]]
    if not ds:
        pytest.skip("no retail sample")
    did = ds[0]["id"]
    r = a.get(f"{API}/analytics", params={"dataset_id": did})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["date_column"] and d["date_range"]
    start_d = d["date_range"][0][:10]
    r2 = a.get(f"{API}/analytics", params={"dataset_id": did, "date_from": start_d, "date_to": start_d, "status": "Normal"})
    assert r2.status_code == 200 and r2.json()["total"] <= d["total"]
    assert a.get(f"{API}/analytics", params={"dataset_id": did, "date_from": "notadate"}).status_code == 422
    assert a.get(f"{API}/analytics", params={"dataset_id": did, "x": "nonexistent"}).status_code == 422


# ---- Reports ----
@pytest.mark.parametrize("fmt", ["pdf", "xlsx"])
def test_reports_generate_download_delete(a, fmt):
    ds = a.get(f"{API}/datasets").json()
    did = next(d["id"] for d in ds if d.get("is_sample"))
    r = a.post(f"{API}/reports/generate", json={"dataset_id": did, "format": fmt}, timeout=120)
    assert r.status_code == 201, r.text
    rid = r.json()["id"]
    dl = a.get(f"{API}/reports/{rid}/download")
    assert dl.status_code == 200
    assert dl.content[:4] == (b"%PDF" if fmt == "pdf" else b"PK\x03\x04")
    assert any(x["id"] == rid for x in a.get(f"{API}/reports").json())
    assert a.delete(f"{API}/reports/{rid}").status_code == 200
    assert a.get(f"{API}/reports/{rid}/download").status_code == 404


# ---- Profile / settings ----
def test_profile_and_settings_persist(b):
    me = b.get(f"{API}/auth/me").json()
    orig_settings = me["settings"]
    r = b.put(f"{API}/profile", json={"name": "TEST_Reviewer", "organization": "TEST_Org", "job_title": "TEST_QA"})
    assert r.status_code == 200
    r = b.put(f"{API}/settings", json={"default_contamination": 0.1, "default_clusters": 6, "ai_insights_consent": True})
    assert r.status_code == 200
    me2 = b.get(f"{API}/auth/me").json()
    assert me2["organization"] == "TEST_Org" and me2["settings"]["default_clusters"] == 6
    assert b.put(f"{API}/settings", json={"default_contamination": 0.9}).status_code == 422
    b.put(f"{API}/settings", json=orig_settings)
    b.put(f"{API}/profile", json={"name": me.get("name") or "Reviewer", "organization": me.get("organization", ""),
                                  "job_title": me.get("job_title", "")})


# ---- Delete cascade ----
def test_delete_dataset_cascade(a, created):
    r = upload(a, "TEST_cascade.csv", SMALL_CSV.encode())
    did = r.json()["id"]
    run = wait_run(a, start(a, "anomaly-detection", {"dataset_id": did}).json()["id"])
    rep = a.post(f"{API}/reports/generate", json={"dataset_id": did, "format": "csv"}).json()
    assert a.delete(f"{API}/datasets/{did}").status_code == 200
    assert a.get(f"{API}/datasets/{did}").status_code == 404
    assert a.get(f"{API}/analysis/{run['id']}").status_code == 404
    assert a.get(f"{API}/reports/{rep['id']}/download").status_code == 404
