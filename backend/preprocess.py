"""Preprocessing pipeline: produces a NEW dataframe; the original upload is never modified."""
import numpy as np
import pandas as pd

import ml
from core import clean_value

NUMERIC_MISSING = {"keep", "drop_rows", "mean", "median", "zero"}
CATEGORICAL_MISSING = {"keep", "drop_rows", "mode", "constant"}
ENCODINGS = {"none", "onehot", "label"}
SCALINGS = {"none", "standard", "minmax", "robust"}
ONEHOT_MAX = 30


def _is_label(col: str) -> bool:
    return col.lower().replace(" ", "") in ml.LABEL_NAMES


def column_overview(df, types):
    out = []
    for c in df.columns:
        t = types.get(c, "text")
        kind = "numerical" if t == "numeric" else "categorical" if t in ("categorical", "boolean") else t
        out.append({"name": c, "type": t, "kind": kind, "missing": int(df[c].isna().sum()),
                    "unique": int(df[c].nunique(dropna=True)), "is_label": _is_label(c)})
    return out


def run(df_in: pd.DataFrame, types: dict, cfg: dict):
    """Return (new_df, steps, stats). cfg keys: features, drop_duplicates, numeric_missing,
    categorical_missing, encoding, scaling, drop_empty_columns."""
    df = df_in.copy()
    steps = []
    types = dict(types)
    counts = {"missing_handled": 0, "duplicates_removed": 0, "columns_transformed": 0, "rows_removed": 0, "types_fixed": 0, "columns_removed": 0}
    before = {"rows": len(df), "columns": len(df.columns), "missing_cells": int(df.isna().sum().sum()),
              "duplicate_rows": int(df.duplicated().sum())}

    feats = cfg.get("features")
    if feats:
        bad = [f for f in feats if f not in df.columns]
        if bad:
            raise ml.DataError(f"Unknown columns: {', '.join(bad[:5])}.")
        dropped = [c for c in df.columns if c not in feats]
        df = df[list(dict.fromkeys(feats))]
        counts["columns_removed"] = len(dropped)
        if dropped:
            steps.append(f"Feature selection: kept {len(df.columns)} column(s), removed {len(dropped)}.")

    if cfg.get("drop_empty_columns"):
        empty = [c for c in df.columns if df[c].isna().all()]
        if empty:
            df = df.drop(columns=empty)
            counts["columns_removed"] += len(empty)
            steps.append(f"Removed {len(empty)} completely empty column(s): {', '.join(empty[:5])}.")

    if cfg.get("fix_types"):
        fixed, tidied = [], []
        for c in list(df.columns):
            if types.get(c) not in ("text", "categorical"):
                continue
            s_obj = df[c].astype("string").str.strip()
            nonnull = s_obj.dropna()
            nonnull = nonnull[nonnull != ""]
            if not len(nonnull):
                continue
            cleaned = nonnull.str.replace(r"[,$\u20ac\u00a3\u20b9%\s]", "", regex=True).str.replace(r"^\((.*)\)$", r"-\1", regex=True)
            nums = pd.to_numeric(cleaned, errors="coerce")
            if nums.notna().mean() >= 0.8 and nonnull.nunique() > 2:
                full = pd.to_numeric(s_obj.str.replace(r"[,$\u20ac\u00a3\u20b9%\s]", "", regex=True), errors="coerce")
                df[c] = full.astype(float)
                types[c] = "numeric"
                fixed.append(c)
                continue
            # Tidy inconsistent text categories: trim spaces, unify letter case variants ("yes", " Yes ").
            low = s_obj.str.lower()
            if low.nunique() < df[c].nunique(dropna=True):
                canon = s_obj.groupby(low).agg(lambda v: v.value_counts().index[0]) if len(s_obj.dropna()) else None
                new = low.map(canon) if canon is not None else s_obj
                new = new.where(s_obj.notna() & (s_obj != ""), np.nan)
                if not new.astype(object).equals(df[c].astype(object)):
                    df[c] = new.astype(object).where(new.notna(), None)
                    tidied.append(c)
        if fixed:
            steps.append(f"Converted {len(fixed)} text column(s) that hold numbers to numeric: {', '.join(fixed[:5])}.")
        if tidied:
            steps.append(f"Tidied inconsistent spacing / letter case in {len(tidied)} categorical column(s).")
        if not fixed and not tidied:
            steps.append("Checked data types \u2013 no inconsistent columns found.")
        counts["types_fixed"] = len(fixed) + len(tidied)

    if cfg.get("drop_duplicates"):
        n = len(df)
        df = df.drop_duplicates()
        counts["duplicates_removed"] = n - len(df)
        if n - len(df):
            steps.append(f"Removed {n - len(df):,} duplicate row(s).")
        else:
            steps.append("Checked for duplicate rows – none found.")

    num_cols = [c for c in df.columns if types.get(c) == "numeric"]
    cat_cols = [c for c in df.columns if types.get(c) in ("categorical", "boolean")]

    nm = cfg.get("numeric_missing", "keep")
    miss_num = [c for c in num_cols if df[c].isna().any()]
    if nm != "keep":
        counts["missing_handled"] += int(df[miss_num].isna().sum().sum()) if miss_num else 0
    if miss_num and nm != "keep":
        if nm == "drop_rows":
            n = len(df)
            df = df.dropna(subset=miss_num)
            steps.append(f"Removed {n - len(df):,} row(s) with missing numeric values.")
        else:
            for c in miss_num:
                fill = {"mean": df[c].mean(), "median": df[c].median(), "zero": 0.0}[nm]
                df[c] = df[c].fillna(0.0 if pd.isna(fill) else fill)
            steps.append(f"Filled missing values in {len(miss_num)} numeric column(s) with the column {nm if nm != 'zero' else 'value 0'}.")

    cm = cfg.get("categorical_missing", "keep")
    miss_cat = [c for c in cat_cols if df[c].isna().any()]
    if cm != "keep":
        counts["missing_handled"] += int(df[miss_cat].isna().sum().sum()) if miss_cat else 0
    if miss_cat and cm != "keep":
        if cm == "drop_rows":
            n = len(df)
            df = df.dropna(subset=miss_cat)
            steps.append(f"Removed {n - len(df):,} row(s) with missing categories.")
        else:
            for c in miss_cat:
                mode = df[c].mode(dropna=True)
                df[c] = df[c].fillna(mode.iloc[0] if (cm == "mode" and len(mode)) else "Missing")
            steps.append(f"Filled missing categories in {len(miss_cat)} column(s) with "
                         f"{'the most frequent value' if cm == 'mode' else 'the label Missing'}.")

    if len(df) == 0:
        raise ml.DataError("These settings would remove every row. Choose a filling strategy instead of removing rows.")

    scaling = cfg.get("scaling", "none")
    scale_cols = [c for c in num_cols if c in df.columns and not _is_label(c) and df[c].nunique(dropna=True) > 1]
    if scaling != "none" and scale_cols:
        X = df[scale_cols].astype(float)
        if scaling == "standard":
            sd = X.std().replace(0, 1)
            df[scale_cols] = (X - X.mean()) / sd
            label = "standardised (mean 0, standard deviation 1)"
        elif scaling == "minmax":
            rng = (X.max() - X.min()).replace(0, 1)
            df[scale_cols] = (X - X.min()) / rng
            label = "normalised to the 0–1 range (min-max)"
        else:
            iqr = (X.quantile(0.75) - X.quantile(0.25)).replace(0, 1)
            df[scale_cols] = (X - X.median()) / iqr
            label = "robust-scaled (median 0, divided by the interquartile range)"
        steps.append(f"{len(scale_cols)} numeric column(s) {label}.")
        counts["columns_transformed"] += len(scale_cols)

    enc = cfg.get("encoding", "none")
    enc_cols = [c for c in cat_cols if c in df.columns and not _is_label(c)]
    if enc != "none" and enc_cols:
        if enc == "label":
            for c in enc_cols:
                codes, _ = pd.factorize(df[c].astype(object).where(df[c].notna(), "Missing").astype(str), sort=True)
                df[c] = codes.astype(float)
            steps.append(f"Label-encoded {len(enc_cols)} categorical column(s) (each category became a number).")
            counts["columns_transformed"] += len(enc_cols)
        else:
            ok = [c for c in enc_cols if df[c].nunique(dropna=True) <= ONEHOT_MAX]
            skipped = [c for c in enc_cols if c not in ok]
            if ok:
                dummies = pd.get_dummies(df[ok].astype(object).where(df[ok].notna(), "Missing").astype(str), prefix=ok, dtype=float)
                df = pd.concat([df.drop(columns=ok), dummies], axis=1)
                steps.append(f"One-hot encoded {len(ok)} categorical column(s) into {dummies.shape[1]} indicator column(s).")
                counts["columns_transformed"] += len(ok)
            if skipped:
                steps.append(f"Skipped one-hot encoding for {len(skipped)} column(s) with more than {ONEHOT_MAX} categories.")

    df = df.reset_index(drop=True)
    if df.shape[1] == 0:
        raise ml.DataError("No columns are left after preprocessing. Select at least one column.")
    after = {"rows": len(df), "columns": len(df.columns), "missing_cells": int(df.isna().sum().sum()),
             "duplicate_rows": int(df.duplicated().sum())}
    if not steps:
        steps.append("No changes – the selected options leave the data as it is.")
    counts["columns_transformed"] += counts["types_fixed"]
    counts["rows_removed"] = before["rows"] - after["rows"]
    return df, steps, {"before": before, "after": after, "counts": counts}


def preview_payload(new_df, steps, stats, n=10):
    cols = list(new_df.columns)[:40]
    rows = [{c: clean_value(v) for c, v in r.items()} for r in new_df[cols].head(n).to_dict("records")]
    return {"steps": steps, "stats": stats, "columns": cols, "total_columns": len(new_df.columns), "rows": rows}
