import csv
import io
import re
import warnings

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.ensemble import IsolationForest
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

from core import clean_value

warnings.filterwarnings("ignore", category=UserWarning)

MAX_ROWS = 300_000
LABEL_NAMES = {"class", "label", "target", "isfraud", "is_fraud", "isflaggedfraud", "fraud", "outcome", "y"}
MISSING_STRATEGY = ("Missing numeric values are replaced with the column median; missing categories are "
                    "treated as their own 'Missing' group. Infinite values are treated as missing.")
NOT_WRONGDOING = "This is an unusual pattern that may warrant review; it does not confirm any wrongdoing."


class DataError(ValueError):
    pass


# ---------- Parsing ----------
def _clean_columns(cols):
    seen, out = {}, []
    for i, c in enumerate(cols):
        name = re.sub(r"[\x00-\x1f\x7f]", "", str(c)).strip()[:80]
        if not name or name.lower().startswith("unnamed:"):
            name = f"column_{i + 1}"
        base, n = name, 1
        while name in seen:
            n += 1
            name = f"{base}_{n}"
        seen[name] = True
        out.append(name)
    return out


def parse_file(data: bytes, ext: str) -> pd.DataFrame:
    if not data:
        raise DataError("The file is empty.")
    if ext == "csv":
        if b"\x00" in data[:8192]:
            raise DataError("This file looks binary, not a text CSV. Please export your data as CSV or XLSX.")
        text = None
        for enc in ("utf-8-sig", "latin-1"):
            try:
                text = data.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        try:
            delim = csv.Sniffer().sniff(text[:8192], delimiters=",;\t|").delimiter
        except csv.Error:
            delim = ","
        try:
            df = pd.read_csv(io.StringIO(text), sep=delim, low_memory=False)
        except pd.errors.EmptyDataError:
            raise DataError("The file is empty – no header or rows were found.")
        except pd.errors.ParserError:
            raise DataError("We couldn't read this CSV: some rows have a different number of columns than the header.")
    else:
        if not data.startswith(b"PK"):
            raise DataError("This doesn't look like a valid Excel .xlsx workbook.")
        try:
            df = pd.read_excel(io.BytesIO(data), engine="openpyxl")
        except Exception:
            raise DataError("We couldn't open this Excel file. Make sure it is a valid, unprotected .xlsx workbook.")
    if df.shape[1] == 0:
        raise DataError("No columns were found in the file.")
    if len(df) == 0:
        raise DataError("The file has a header but no data rows.")
    if len(df) > MAX_ROWS:
        raise DataError(f"The file has {len(df):,} rows; the limit is {MAX_ROWS:,}. Please upload a smaller extract.")
    df.columns = _clean_columns(df.columns)
    return df.reset_index(drop=True)


def prepare(df: pd.DataFrame):
    """Infer column types, coerce values, and count invalid entries."""
    types, invalid = {}, {}
    for c in list(df.columns):
        s = df[c]
        nn = s.dropna()
        if nn.empty:
            types[c] = "empty"
            continue
        if pd.api.types.is_bool_dtype(s):
            types[c] = "boolean"
            continue
        if pd.api.types.is_numeric_dtype(s):
            arr = pd.to_numeric(s, errors="coerce").astype(float)
            inf = int(np.isinf(arr).sum())
            if inf:
                invalid[c] = inf
                arr = arr.replace([np.inf, -np.inf], np.nan)
            df[c] = arr
            types[c] = "numeric"
            continue
        if pd.api.types.is_datetime64_any_dtype(s):
            types[c] = "datetime"
            continue
        st = nn.astype(str).str.strip()
        st = st[st != ""]
        if st.empty:
            types[c] = "empty"
            df[c] = np.nan
            continue
        ratio = pd.to_numeric(st.str.replace(",", "", regex=False), errors="coerce").notna().mean()
        if ratio >= 0.9:
            conv = pd.to_numeric(s.astype(str).str.strip().str.replace(",", "", regex=False), errors="coerce").astype(float)
            bad = int(conv.isna().sum() - s.isna().sum() - (s.astype(str).str.strip() == "").sum())
            if bad > 0:
                invalid[c] = bad
            df[c] = conv
            types[c] = "numeric"
            continue
        if ratio < 0.5:
            try:
                head = pd.to_datetime(st.head(500), errors="coerce", format="mixed")
                if head.notna().mean() >= 0.9:
                    conv = pd.to_datetime(s, errors="coerce", format="mixed")
                    if getattr(conv.dt, "tz", None) is not None:
                        conv = conv.dt.tz_localize(None)
                    bad = int(conv.isna().sum() - s.isna().sum())
                    if bad > 0:
                        invalid[c] = bad
                    df[c] = conv
                    types[c] = "datetime"
                    continue
            except (ValueError, TypeError, OverflowError):
                pass
        nun = st.nunique()
        df[c] = s.where(s.isna(), s.astype(str))
        types[c] = "categorical" if nun <= max(30, 0.05 * len(st)) and nun < len(st) * 0.5 else "text"
    return df, types, invalid


def column_meta(df, types):
    n = len(df)
    return [{"name": c, "type": types[c], "missing": int(df[c].isna().sum()),
             "missing_pct": round(float(df[c].isna().mean() * 100), 2) if n else 0,
             "unique": int(df[c].nunique(dropna=True))} for c in df.columns]


def quality_summary(df, types, invalid):
    n, cols = len(df), len(df.columns)
    cells = max(n * cols, 1)
    total_missing = int(df.isna().sum().sum())
    try:
        dup = int(df.duplicated().sum())
    except TypeError:
        dup = 0
    empty_cols = [c for c, t in types.items() if t == "empty"]
    constant_cols = [c for c in df.columns if types[c] != "empty" and df[c].nunique(dropna=True) == 1]
    invalid_total = int(sum(invalid.values()))
    score = 100.0
    score -= min(35, total_missing / cells * 100 * 2)
    score -= min(20, dup / max(n, 1) * 100)
    score -= min(20, len(empty_cols) / cols * 100)
    score -= min(15, invalid_total / cells * 100 * 5)
    score -= min(10, len(constant_cols) * 2)
    issues = []
    if total_missing:
        issues.append(f"{total_missing:,} missing values ({total_missing / cells * 100:.2f}% of all cells).")
    if dup:
        issues.append(f"{dup:,} duplicate rows found.")
    if empty_cols:
        issues.append(f"{len(empty_cols)} completely empty column(s): {', '.join(empty_cols[:5])}.")
    if constant_cols:
        issues.append(f"{len(constant_cols)} column(s) hold a single constant value: {', '.join(constant_cols[:5])}.")
    for c, v in invalid.items():
        issues.append(f"Column '{c}' has {v:,} value(s) that don't match its detected type ({types[c]}); they were treated as missing.")
    return {
        "rows": n, "columns": cols, "total_missing": total_missing,
        "missing_pct": round(total_missing / cells * 100, 3), "duplicate_rows": dup,
        "empty_columns": empty_cols, "constant_columns": constant_cols,
        "invalid_values": [{"column": c, "count": v, "expected_type": types[c]} for c, v in invalid.items()],
        "type_counts": {t: list(types.values()).count(t) for t in set(types.values())},
        "quality_score": round(max(score, 0), 1), "issues": issues or ["No data quality issues detected."],
    }


# ---------- Exploration ----------
def describe(df, types):
    numeric, categorical, dates = [], [], []
    for c, t in types.items():
        s = df[c]
        if t == "numeric":
            v = s.dropna().astype(float)
            item = {"column": c, "count": int(v.size), "missing": int(s.isna().sum())}
            if v.size:
                q = v.quantile([0.25, 0.5, 0.75])
                item.update(mean=clean_value(v.mean()), std=clean_value(v.std()), min=clean_value(v.min()),
                            q1=clean_value(q[0.25]), median=clean_value(q[0.5]), q3=clean_value(q[0.75]),
                            max=clean_value(v.max()), zeros=int((v == 0).sum()))
                counts, edges = np.histogram(v, bins=min(20, max(1, v.nunique())))
                item["histogram"] = [{"bin": f"{edges[i]:.4g}–{edges[i + 1]:.4g}", "start": float(edges[i]),
                                      "count": int(counts[i])} for i in range(len(counts))]
            numeric.append(item)
        elif t in ("categorical", "boolean", "text"):
            vc = s.astype(str).where(s.notna()).value_counts().head(10)
            categorical.append({"column": c, "type": t, "unique": int(s.nunique()), "missing": int(s.isna().sum()),
                                "top": [{"value": str(k)[:60], "count": int(v)} for k, v in vc.items()]})
        elif t == "datetime":
            v = s.dropna()
            dates.append({"column": c, "min": clean_value(v.min()) if len(v) else None,
                          "max": clean_value(v.max()) if len(v) else None, "missing": int(s.isna().sum())})
    return {"numeric": numeric, "categorical": categorical, "datetime": dates}


def preview(df, types, page, size, search=None, sort=None, order="asc", filter_col=None, filter_val=None):
    view = df
    if search:
        term = search.strip().lower()[:100]
        mask = pd.Series(False, index=df.index)
        for c in df.columns:
            mask |= df[c].astype(str).str.lower().str.contains(term, regex=False, na=False)
        view = view[mask]
    if filter_col and filter_col in df.columns and filter_val not in (None, ""):
        fv = str(filter_val).strip()[:100]
        if types.get(filter_col) == "numeric":
            m = re.match(r"^(>=|<=|>|<|=)?\s*(-?\d+(\.\d+)?)$", fv)
            if m:
                op, num = m.group(1) or "=", float(m.group(2))
                col = view[filter_col]
                view = view[{"=": col == num, ">": col > num, "<": col < num, ">=": col >= num, "<=": col <= num}[op]]
            else:
                raise DataError("Numeric filters must look like 100, >100, <=5 or =3.")
        else:
            view = view[view[filter_col].astype(str).str.lower().str.contains(fv.lower(), regex=False, na=False)]
    if sort and sort in df.columns:
        view = view.sort_values(sort, ascending=(order != "desc"), na_position="last", kind="mergesort")
    total = len(view)
    chunk = view.iloc[(page - 1) * size: page * size]
    rows = [{"__row": int(idx), **{c: clean_value(v) for c, v in r.items()}} for idx, r in zip(chunk.index, chunk.to_dict("records"))]
    return {"total": total, "page": page, "page_size": size, "rows": rows,
            "columns": [{"name": c, "type": types[c]} for c in df.columns]}


# ---------- Feature selection ----------
def _is_id_like(name, s):
    n = name.lower().replace(" ", "_")
    if n in ("id", "index", "row", "rownum") or n.endswith("_id") or n.endswith("id") and len(n) <= 12 and n != "paid":
        return True
    if any(k in n for k in ("invoice", "uuid", "identifier", "zip", "phone", "account_no")):
        return True
    v = s.dropna()
    return bool(len(v) > 50 and v.is_unique and v.is_monotonic_increasing and (v % 1 == 0).all())


def candidate_features(df, types):
    out = []
    for c, t in types.items():
        item = {"name": c, "type": t, "eligible": False, "default": False, "reason": ""}
        if t == "numeric":
            if df[c].nunique(dropna=True) <= 1:
                item["reason"] = "Constant value – carries no signal"
            elif c.lower().replace(" ", "") in LABEL_NAMES:
                item.update(eligible=True, reason="Looks like a reference label – excluded by default to keep detection unsupervised")
            elif _is_id_like(c, df[c]):
                item.update(eligible=True, reason="Looks like an identifier – excluded by default")
            else:
                item.update(eligible=True, default=True, reason="Numeric feature")
        elif t in ("categorical", "boolean"):
            nun = df[c].nunique(dropna=True)
            if 2 <= nun <= 10:
                item.update(eligible=True, default=True, reason=f"Category with {nun} values – one-hot encoded")
            else:
                item["reason"] = f"{nun} categories – too many to encode reliably"
        else:
            item["reason"] = {"text": "Free text – not used by the model", "datetime": "Date column – used for trends",
                              "empty": "Empty column"}.get(t, "Unsupported type")
        out.append(item)
    return out


def _resolve_features(df, types, requested):
    cands = {c["name"]: c for c in candidate_features(df, types)}
    if requested:
        bad = [f for f in requested if f not in cands or not cands[f]["eligible"]]
        if bad:
            raise DataError(f"These columns can't be used as features: {', '.join(bad[:5])}.")
        feats = list(dict.fromkeys(requested))
    else:
        feats = [c for c, v in cands.items() if v["default"]]
    num = [f for f in feats if types[f] == "numeric"]
    cat = [f for f in feats if types[f] != "numeric"]
    if not num:
        raise DataError("No usable numeric features were found. The dataset needs at least one numeric column with varying values.")
    return num, cat


def _matrix(df, num, cat):
    xn = df[num].astype(float).replace([np.inf, -np.inf], np.nan)
    xn = xn.fillna(xn.median()).fillna(0.0)
    if cat:
        cats = df[cat].astype(object).where(df[cat].notna(), "Missing").astype(str)
        xc = pd.get_dummies(cats, prefix=cat, dtype=float)
        return pd.concat([xn, xc], axis=1), xn
    return xn, xn


def _sample(df):
    from core import MAX_ANALYSIS_ROWS
    if len(df) > MAX_ANALYSIS_ROWS:
        return df.sample(MAX_ANALYSIS_ROWS, random_state=42).sort_index(), (
            f"The dataset has {len(df):,} rows; a random sample of {MAX_ANALYSIS_ROWS:,} rows was analysed.")
    return df, None


def _fmt(v):
    if v is None:
        return "n/a"
    a = abs(v)
    return f"{v:,.0f}" if a >= 1000 else f"{v:,.2f}" if a >= 1 else f"{v:.4f}"


# ---------- Isolation Forest ----------
def run_isolation_forest(df, types, features=None, contamination=0.05):
    if len(df) < 10:
        raise DataError("At least 10 records are needed to run anomaly detection.")
    work, note = _sample(df)
    num, cat = _resolve_features(work, types, features)
    X, xn = _matrix(work, num, cat)
    model = IsolationForest(n_estimators=200, contamination=contamination, random_state=42, n_jobs=-1)
    pred = model.fit_predict(X.values)
    raw = -model.score_samples(X.values)
    lo, hi = raw.min(), raw.max()
    score = (raw - lo) / (hi - lo) if hi > lo else np.zeros_like(raw)
    anomalous = pred == -1
    border = np.quantile(raw, max(0.0, 1 - 2 * contamination))
    investigate = (~anomalous) & (raw >= border)
    status = np.where(anomalous, "Anomaly Detected", np.where(investigate, "Requires Investigation", "Normal"))

    med = xn.median()
    iqr = (xn.quantile(0.75) - xn.quantile(0.25)) / 1.349
    spread = iqr.where(iqr > 0, xn.std()).replace(0, np.nan)
    Z = ((xn - med) / spread).fillna(0.0).values
    top_idx = np.argsort(-np.abs(Z), axis=1)[:, :3]

    rare = {}
    for c in cat:
        freq = work[c].astype(str).map(work[c].astype(str).value_counts(normalize=True))
        rare[c] = freq.values

    values_cols = num[:15] + cat
    raw_values = work[values_cols].to_dict("records")
    records = []
    for i, ridx in enumerate(work.index):
        tops = []
        for j in top_idx[i]:
            z = float(Z[i, j])
            if abs(z) < 0.01:
                continue
            f = num[j]
            tops.append({"feature": f, "value": clean_value(xn.iat[i, j]), "typical": clean_value(med.iloc[j]), "deviation": round(z, 2)})
        if status[i] == "Normal":
            expl = "Values are within the dataset's typical range."
        else:
            parts = []
            for t in tops:
                if abs(t["deviation"]) >= 1.5:
                    parts.append(f"{t['feature']} is {_fmt(t['value'])}, {'far above' if t['deviation'] > 0 else 'far below'} "
                                 f"the typical {_fmt(t['typical'])} ({abs(t['deviation']):.1f}× the usual spread)")
            for c in cat:
                if rare[c][i] < 0.03:
                    parts.append(f"{c} '{str(work[c].iloc[i])[:30]}' is rare ({rare[c][i] * 100:.1f}% of records)")
            if not parts:
                parts.append("its combination of values is uncommon even though no single value is extreme")
            lead = "Flagged because " if status[i] == "Anomaly Detected" else "Close to the anomaly threshold: "
            expl = lead + "; ".join(parts) + ". " + NOT_WRONGDOING
        records.append({"record_index": int(ridx), "record_reference": f"Row {int(ridx) + 1}",
                        "anomaly_score": round(float(score[i]), 4), "raw_score": round(float(raw[i]), 5),
                        "anomaly_status": str(status[i]), "explanation": expl, "top_features": tops,
                        "values": {k: clean_value(v) for k, v in raw_values[i].items()}})

    n = len(work)
    n_anom, n_inv = int(anomalous.sum()), int(investigate.sum())
    counts, edges = np.histogram(score, bins=20, range=(0, 1))
    hist = []
    for b in range(20):
        m = (score >= edges[b]) & ((score < edges[b + 1]) if b < 19 else (score <= edges[b + 1]))
        hist.append({"bin": f"{edges[b]:.2f}", "normal": int((m & (status == "Normal")).sum()),
                     "investigate": int((m & investigate).sum()), "anomaly": int((m & anomalous).sum())})
    absz = np.abs(Z)
    feat_dev = sorted([{"feature": f, "anomalous_mean_deviation": round(float(absz[anomalous, j].mean()) if n_anom else 0, 2),
                        "normal_mean_deviation": round(float(absz[~anomalous, j].mean()), 2)}
                       for j, f in enumerate(num)], key=lambda d: -d["anomalous_mean_deviation"])[:10]
    label_eval = []
    for c, t in types.items():
        if c.lower().replace(" ", "") in LABEL_NAMES and c not in num and t == "numeric" and set(work[c].dropna().unique()) <= {0, 1}:
            pos = work[c].fillna(0).values == 1
            if pos.sum():
                flagged = anomalous | investigate
                label_eval.append({"column": c, "labelled_positive": int(pos.sum()),
                                   "positive_flagged": int((pos & flagged).sum()),
                                   "flagged_total": int(flagged.sum()),
                                   "flagged_that_are_positive": int((pos & flagged).sum()),
                                   "recall_pct": round(float((pos & flagged).sum() / pos.sum() * 100), 1),
                                   "precision_pct": round(float((pos & flagged).sum() / max(flagged.sum(), 1) * 100), 1)})
    summary = {
        "total_records": n, "normal": n - n_anom - n_inv, "anomalies": n_anom, "investigate": n_inv,
        "anomaly_pct": round(n_anom / n * 100, 2), "features": num, "categorical_features": cat,
        "missing_strategy": MISSING_STRATEGY, "contamination": contamination,
        "threshold_score": round(float((raw[anomalous].min() - lo) / (hi - lo)) if n_anom and hi > lo else 1.0, 4),
        "score_histogram": hist, "feature_deviation": feat_dev, "label_evaluation": label_eval, "sampling_note": note,
        "overall_means": {f: clean_value(xn[f].mean()) for f in num[:15]},
    }
    summary["insights"] = anomaly_insights(summary, records)
    return summary, records


def anomaly_insights(s, records):
    out = [f"{s['anomalies']:,} of {s['total_records']:,} records ({s['anomaly_pct']}%) were marked 'Anomaly Detected' "
           f"and {s['investigate']:,} more 'Requires Investigation'. These need human review – they are not confirmed issues."]
    fd = s["feature_deviation"]
    if fd and fd[0]["anomalous_mean_deviation"] > 0:
        f = fd[0]
        ratio = f["anomalous_mean_deviation"] / max(f["normal_mean_deviation"], 0.01)
        out.append(f"'{f['feature']}' separates flagged records most: they deviate {ratio:.1f}× more from the typical value than normal records do.")
    flagged = [r for r in records if r["anomaly_status"] == "Anomaly Detected"]
    high = {}
    for r in flagged:
        for t in r["top_features"]:
            if t["deviation"] >= 3:
                high[t["feature"]] = high.get(t["feature"], 0) + 1
    if high:
        f, c = max(high.items(), key=lambda kv: kv[1])
        out.append(f"{c:,} flagged records have '{f}' values significantly higher than the dataset's typical range.")
    for le in s["label_evaluation"]:
        out.append(f"Reference check against '{le['column']}': {le['positive_flagged']} of {le['labelled_positive']} labelled records "
                   f"({le['recall_pct']}%) were among the flagged records. The label was not used for training.")
    if s.get("sampling_note"):
        out.append(s["sampling_note"])
    return out


# ---------- K-Means ----------
def run_kmeans(df, types, features=None, k=None):
    if len(df) < 10:
        raise DataError("At least 10 records are needed to discover patterns.")
    work, note = _sample(df)
    num, cat = _resolve_features(work, types, features)
    X, xn = _matrix(work, num, cat)
    Xs = StandardScaler().fit_transform(X.values)
    Xs = np.clip(np.nan_to_num(Xs), -4, 4)
    rng = np.random.RandomState(42)
    sidx = rng.choice(len(Xs), min(3000, len(Xs)), replace=False)
    max_k = min(10, len(np.unique(Xs, axis=0)) - 1)
    if max_k < 2:
        raise DataError("The records are too similar to split into groups.")
    elbow = []
    for kk in range(2, min(8, max_k) + 1):
        km = KMeans(n_clusters=kk, n_init=3, random_state=42).fit(Xs[sidx])
        sil = silhouette_score(Xs[sidx], km.labels_) if len(set(km.labels_)) > 1 else 0
        elbow.append({"k": kk, "inertia": round(float(km.inertia_), 2), "silhouette": round(float(sil), 4)})
    auto = k is None
    if auto:
        k = max(elbow, key=lambda e: e["silhouette"])["k"]
    k = int(min(max(k, 2), max_k))
    km = KMeans(n_clusters=k, n_init=10, random_state=42).fit(Xs)
    labels = km.labels_ + 1
    sil = float(silhouette_score(Xs[sidx], km.labels_[sidx])) if len(set(km.labels_[sidx])) > 1 else 0.0
    pcs = PCA(n_components=2, random_state=42).fit_transform(Xs) if Xs.shape[1] >= 2 else np.c_[Xs[:, 0], np.zeros(len(Xs))]

    overall_mean, overall_std = xn.mean(), xn.std().replace(0, np.nan)
    profiles = []
    for c in range(1, k + 1):
        m = labels == c
        means = xn[m].mean()
        z = ((means - overall_mean) / overall_std).fillna(0)
        top = z.abs().sort_values(ascending=False).head(3).index
        traits = [{"feature": f, "cluster_mean": clean_value(means[f]), "overall_mean": clean_value(overall_mean[f]),
                   "difference": round(float(z[f]), 2)} for f in top]
        phr = [f"{'higher' if t['difference'] > 0 else 'lower'} {t['feature']} (avg {_fmt(t['cluster_mean'])} vs {_fmt(t['overall_mean'])})"
               for t in traits if abs(t["difference"]) >= 0.3]
        desc = (f"Cluster {c} groups {int(m.sum()):,} records ({m.mean() * 100:.1f}%) with " + ", ".join(phr) + " than average."
                if phr else f"Cluster {c} groups {int(m.sum()):,} records ({m.mean() * 100:.1f}%) close to the dataset's overall average.")
        cat_mode = {cc: str(work.loc[m, cc].mode().iloc[0]) for cc in cat if work.loc[m, cc].notna().any()}
        if cat_mode:
            desc += " Most common: " + ", ".join(f"{a} = {b}" for a, b in cat_mode.items()) + "."
        profiles.append({"cluster": c, "size": int(m.sum()), "pct": round(float(m.mean() * 100), 2), "description": desc,
                         "traits": traits, "means": {f: clean_value(means[f]) for f in num[:15]},
                         "z_means": {f: round(float(z[f]), 3) for f in num[:15]},
                         "category_modes": cat_mode})
    records = [{"record_index": int(ridx), "record_reference": f"Row {int(ridx) + 1}", "cluster_label": int(labels[i]),
                "pc1": round(float(pcs[i, 0]), 4), "pc2": round(float(pcs[i, 1]), 4)} for i, ridx in enumerate(work.index)]
    summary = {"total_records": len(work), "k": k, "auto_k": auto, "features": num, "categorical_features": cat,
               "silhouette": round(sil, 4), "inertia": round(float(km.inertia_), 2), "elbow": elbow,
               "profiles": profiles, "missing_strategy": MISSING_STRATEGY + " Features are standardised and extreme values capped at ±4 standard deviations so single outliers don't form their own cluster.",
               "sampling_note": note, "overall_means": {f: clean_value(overall_mean[f]) for f in num[:15]}}
    biggest = max(profiles, key=lambda p: p["size"])
    ins = [f"{k} distinct groups were found{' (chosen automatically by silhouette score)' if auto else ''}. "
           f"The largest, Cluster {biggest['cluster']}, holds {biggest['pct']}% of records."]
    ins += [p["description"] for p in profiles]
    ins.append(f"Separation quality (silhouette) is {sil:.2f} – " +
               ("groups are well separated." if sil >= 0.5 else "groups are moderately separated." if sil >= 0.25 else "groups overlap considerably; treat them as loose tendencies."))
    if note:
        ins.append(note)
    summary["insights"] = ins
    return summary, records
