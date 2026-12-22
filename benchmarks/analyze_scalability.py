import os
import pandas as pd
import matplotlib.pyplot as plt

from pathlib import Path
from evidence_contract import validate_runs

ROOT = Path(__file__).resolve().parent.parent
INPUT = ROOT / "results/member2/workload_results_scalability_analysis.csv"
OUTPUT_DIR = ROOT / "results/reproduced/scalability"

os.makedirs(OUTPUT_DIR, exist_ok=True)
df = pd.read_csv(INPUT)
validate_runs(df, [100000, 500000, 1000000])
print("Official benchmark rows:", len(df))

# Calculate averages and standard deviations across trials
metrics = [
    "throughput_ops_sec",
    "avg_latency_ms",
    "p95_latency_ms",
    "p99_latency_ms",
    "avg_read_latency_ms",
    "avg_write_latency_ms"
]

summary = (
    df.groupby(["dataset_size", "config", "read_ratio"])[metrics]
    .agg(["mean", "std"])
    .round(3)
)

summary.to_csv(
    os.path.join(OUTPUT_DIR, "scalability_summary.csv")
)

print("\n=== AVERAGE BENCHMARK RESULTS ===")
print(
    df.groupby(["dataset_size", "config", "read_ratio"])[
        ["throughput_ops_sec", "avg_latency_ms", "p95_latency_ms"]
    ].mean().round(2).to_string()
)

# Generate throughput and p95 latency graphs
ratios = sorted(df["read_ratio"].unique(), reverse=True)
configs = ["C1", "C2", "C3", "C4", "C5"]

for ratio in ratios:
    subset = df[df["read_ratio"] == ratio]

    for metric, ylabel, title, filename in [
        (
            "throughput_ops_sec",
            "Throughput (operations/second)",
            "Throughput vs Dataset Size",
            "throughput"
        ),
        (
            "p95_latency_ms",
            "P95 Latency (ms)",
            "P95 Latency vs Dataset Size",
            "p95_latency"
        )
    ]:
        grouped = subset.groupby(
            ["dataset_size", "config"]
        )[metric].agg(["mean", "std"]).reset_index()

        plt.figure(figsize=(9, 5))

        for config in configs:
            data = grouped[grouped["config"] == config].sort_values(
                "dataset_size"
            )

            plt.errorbar(
                data["dataset_size"],
                data["mean"],
                yerr=data["std"],
                marker="o",
                capsize=4,
                label=config
            )

        plt.xlabel("Dataset Size (documents)")
        plt.ylabel(ylabel)
        plt.title(f"{title} — {int(ratio * 100)}% Read Workload")
        plt.xticks([100000, 500000, 1000000],
                   ["100K", "500K", "1M"])
        plt.legend(title="Configuration")
        plt.grid(True, alpha=0.3)
        plt.tight_layout()

        path = os.path.join(
            OUTPUT_DIR,
            f"{filename}_{int(ratio * 100)}read.png"
        )

        plt.savefig(path, dpi=300)
        plt.close()

print("\nAnalysis completed.")
print("Files saved in:", OUTPUT_DIR)
print("Summary: scalability_summary.csv")
print("Graphs generated: 6")
