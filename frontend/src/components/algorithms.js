// Modular registry of anomaly-detection algorithms. Add a new entry (and a backend key) to offer another model.
export const ALGO_INFO = [
  {
    key: "iforest",
    name: "Isolation Forest",
    badge: "Recommended start",
    simple: "Finds records that are easy to separate from everyone else.",
    principle: "Builds many random decision trees that keep splitting the data. Unusual records get isolated after only a few splits, so a short average path means a higher anomaly score.",
    useCases: ["Large datasets with many columns", "Transactions, logs and sensor readings", "A fast first look at any dataset"],
    params: ["Sensitivity – expected share of anomalies", "Number of trees (more = steadier, slower)"],
    pros: ["Fast, scales to big data", "No need to scale features", "Few settings"],
    cons: ["Can miss anomalies hidden inside dense groups", "You choose the expected anomaly share"],
  },
  {
    key: "lof",
    name: "Local Outlier Factor",
    badge: "Density based",
    simple: "Flags records that sit in a much emptier area than their neighbours.",
    principle: "For every record it compares how crowded its neighbourhood is with how crowded its neighbours' neighbourhoods are. A record far less crowded than its neighbours is unusual.",
    useCases: ["Data with several groups of different density", "Local oddities a global rule would miss", "Small to medium datasets"],
    params: ["Sensitivity – expected share of anomalies", "Number of neighbours to compare with"],
    pros: ["Catches local anomalies", "Works with clusters of different sizes"],
    cons: ["Slower on very large data", "Sensitive to the neighbour count"],
  },
  {
    key: "ocsvm",
    name: "One-Class SVM",
    badge: "Boundary based",
    simple: "Draws a smooth boundary around normal data and flags what falls outside.",
    principle: "Learns the shape of the normal data in a transformed space (using a kernel) and places a boundary around most of it. Records outside the boundary are anomalies; distance from it gives the score.",
    useCases: ["Smooth numeric data of moderate size", "When normal behaviour has a clear shape", "Quality-control measurements"],
    params: ["Sensitivity (nu) – share allowed outside the boundary", "Kernel shape", "Gamma – how tightly the boundary follows the data"],
    pros: ["Flexible, curved boundaries", "Solid theory"],
    cons: ["Slow on big data (trained on up to 10,000 rows)", "Settings need care"],
  },
  {
    key: "dbscan_anom",
    name: "DBSCAN",
    badge: "Noise detection",
    simple: "Groups crowded areas together; records that fit no group are anomalies.",
    principle: "Looks for dense regions where many records lie close together. Records that are not near enough to any dense region are labelled 'noise' – these are the anomalies. The score is the distance to nearby records.",
    useCases: ["Groups with irregular shapes", "When you don't know how many anomalies to expect", "Location or behaviour clusters"],
    params: ["eps – neighbourhood size (auto if empty)", "min_samples – records needed to form a dense area"],
    pros: ["No anomaly share to guess", "Finds clusters of any shape"],
    cons: ["Struggles when density varies a lot", "eps needs tuning for some data"],
  },
];

export const algoName = (k) => ALGO_INFO.find((a) => a.key === k)?.name || k;

export const TRAIN_STEPS = [
  ["Load dataset", 5],
  ["Validate features", 15],
  ["Preprocess data", 30],
  ["Train model", 55],
  ["Score records", 80],
  ["Save results", 95],
];
