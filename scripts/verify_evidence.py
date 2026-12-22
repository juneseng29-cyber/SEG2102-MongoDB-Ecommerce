"""Offline audit of archived Member 2 measurements and summaries."""
from collections import Counter
from pathlib import Path
import sys
import pandas as pd
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "benchmarks"))
from evidence_contract import validate_runs, METRICS

base = ROOT / "results/member2"
main = pd.read_csv(base / "workload_results_primary_45.csv")
scale = pd.read_csv(base / "workload_results_scalability_analysis.csv")
raw = pd.read_csv(base / "workload_results_scalability_official.csv")
validate_runs(main, [500000])
validate_runs(scale, [100000, 500000, 1000000])
print("PASS: 45 main measurements; 15 cells with three trials each")
print("PASS: 135 scalability measurements; 45 cells with three trials each")
clean = Counter(scale.itertuples(index=False, name=None))
original = Counter(raw.itertuples(index=False, name=None))
assert len(raw) == 137 and not clean - original and sum((original - clean).values()) == 2
print("PASS: all 135 scalability analysis rows present in 137-row raw CSV")
excluded = pd.DataFrame(list((original - clean).elements()), columns=raw.columns)
print("Excluded repeated cells (raw CSV preserved):")
print(excluded[["timestamp", "dataset_size", "config", "read_ratio", "trial"]].to_string(index=False))
assert all(tuple(row) in set(scale[["dataset_size","config","read_ratio","trial"]].itertuples(index=False, name=None))
           for row in excluded[["dataset_size","config","read_ratio","trial"]].itertuples(index=False, name=None))
expected = main.groupby("config")[METRICS].agg(["mean", "std"])
expected.columns = ["_".join(col) for col in expected.columns]
pd.testing.assert_frame_equal(pd.read_csv(base / "summary_results_corrected.csv", index_col=0), expected, check_exact=False, rtol=1e-9, atol=1e-9)
print("PASS: submitted main means and sample standard deviations recompute exactly within floating precision")
archived = pd.read_csv(base / "scalability_analysis/scalability_summary.csv", header=[0,1], index_col=[0,1,2])
metrics = list(dict.fromkeys(archived.columns.get_level_values(0)))
expected_scale = scale.groupby(["dataset_size","config","read_ratio"])[metrics].agg(["mean","std"]).round(3)
pd.testing.assert_frame_equal(archived, expected_scale, check_exact=False, rtol=1e-9, atol=1e-9)
print("PASS: submitted scalability summary matches recomputed rounded values")
print("OFFLINE EVIDENCE AUDIT PASSED — not a live MongoDB execution")
