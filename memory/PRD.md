# PatternX – PRD

## Original problem statement
Build PatternX – "Discover Invisible Patterns": an AI-powered anomaly detection & pattern discovery platform. Landing page (hero "Discover the Patterns Hidden in Your Data.", Get Started / Explore Demo / Learn More, About, Features, How it works, ML capabilities, Benefits, sample dashboard preview, FAQ, Contact, Footer), secure auth, dashboard (Overview, Upload, Data Explorer, Anomaly Detection – Isolation Forest, Pattern Discovery – K-Means, Analytics, Reports PDF/CSV/Excel, Profile, Settings, Logout), real data only, never label anomalies as fraud, security, error handling.

## User choices
- Sign-in: Email + password (Emergent-managed Clerk; includes password reset, verification)
- Insights: rule-based always + optional AI-written (opt-in consent, aggregated numbers only, GPT-5.4 via Emergent key)
- Uploaded zips (credit card fraud, PaySim mobile payments, Online Retail II) → curated samples bundled in /app/backend/sample_data, importable as clearly-labelled sample datasets; card sample powers the public /demo

## Architecture
- FastAPI (server.py, core.py, ml.py, routes_datasets/analysis/dashboard/reports.py) + MongoDB (platform replaces PostgreSQL) + Emergent object storage for dataset & report files
- ML: pandas/numpy/scikit-learn – IsolationForest (200 trees, contamination 0.5–25%), KMeans (k 2–10 or auto via silhouette), PCA 2D, median imputation, one-hot for ≤10-category columns, outlier capping for clustering, robust-z explanations, reference-label check
- Background analysis tasks with status polling, duplicate-run 409, restart recovery
- Security: Clerk JWT on every route, ownership filter in every query (404 on others' data), upload type/size/content validation, safe filenames + uuid storage paths, CSV formula-injection escaping, rate limits (per account / IP), security headers, generic 500s, CORS from env
- React (JSX) + Tailwind + shadcn + Recharts, dark navy/blue theme

## Implemented (2026-12-06)
- Landing + public demo (real analysis on sample), contact form
- Upload (drag/drop, progress, quality summary, preview, samples, delete cascade)
- Explorer (server-side search/sort/filter/pagination, types, stats, histograms, quality)
- Anomaly detection (features, sensitivity, KPIs, charts, insights, AI opt-in, label check, results table, details drawer, compare, CSV export)
- Pattern discovery (auto/fixed k, PCA scatter, sizes, profiles, z-score comparison, elbow, records, export)
- Analytics (status/cluster/date/x/y/histogram filters, 8 chart types, details dialogs)
- Overview KPIs + charts from DB; Reports PDF/XLSX/CSV generate/list/download/delete; Profile; Settings
- Tested: iteration_1 – backend 24/24, frontend ~94% → reported issues fixed

## Upgrade 2026-12-06 (iteration 2)
- Multi-algorithm engine: anomaly = Isolation Forest / LOF / One-Class SVM; clustering = K-Means / DBSCAN / GMM; per-algorithm params, suitability notes, standardisation, execution time, stability (subsample Jaccard / ARI)
- Label metrics (precision, recall, F1, ROC-AUC, PR-AUC, precision@k, confusion matrix; ARI/NMI for clustering) only when a verified 0/1 label column exists
- Compare Algorithms page (/dashboard/compare): run-all buttons, metrics tables, overlap/consensus, cluster distribution, ARI agreement
- Saved investigations (status + notes per flagged record, human-review hit rate)
- Contact form email alerts to CONTACT_ALERT_EMAIL (Emergent managed Resend)
- Weekly re-analysis schedules (.emergent/crons.yml Monday 08:00 UTC → /api/cron/weekly-reanalysis) with summary email to dataset owner; "Run now" button

## Backlog
- P1: delete storage objects physically when supported; per-dataset cleanup of temp cache
- P1: TypeScript migration (requested TS; JS used for platform template compatibility)
- P2: scheduled re-analysis, email report delivery, team workspaces
