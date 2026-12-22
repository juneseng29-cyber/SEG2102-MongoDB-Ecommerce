
from pathlib import Path

import pandas as pd
import matplotlib.pyplot as plt


# Reproduce the corrected 45-run analysis without overwriting submitted evidence.
from evidence_contract import validate_runs

BASE_DIR = Path(__file__).resolve().parent
ROOT = BASE_DIR.parent
INPUT_FILE = ROOT / "results/member2/workload_results_primary_45.csv"
OUTPUT_DIR = ROOT / "results/reproduced/main"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

primary = pd.read_csv(INPUT_FILE)
validate_runs(primary, [500000])
configs = ["C1", "C2", "C3", "C4", "C5"]
metrics = [
    "throughput_ops_sec", "avg_latency_ms", "p50_latency_ms",
    "p95_latency_ms", "p99_latency_ms", "avg_read_latency_ms",
    "p95_read_latency_ms", "avg_write_latency_ms", "p95_write_latency_ms",
]

print("PRIMARY TRIAL COUNTS (3 trials x 3 read ratios)")
print(primary.groupby(["config", "read_ratio"]).size().to_string())
summary = primary.groupby("config")[metrics].agg(["mean", "std"]).reindex(configs)
summary.columns = [f"{metric}_{stat}" for metric, stat in summary.columns]
summary_file = OUTPUT_DIR / "summary_results_corrected.csv"
summary.to_csv(summary_file)
by_mix = primary.groupby(["config", "read_ratio"])[metrics].agg(["mean", "std"])
by_mix.to_csv(OUTPUT_DIR / "main_summary_by_read_ratio.csv")
print("\nAVERAGE RESULTS (NINE RUNS PER CONFIGURATION)")
print(summary[["throughput_ops_sec_mean", "avg_latency_ms_mean", "p95_latency_ms_mean"]].round(3).to_string())

# Prepare chart data in the correct configuration order
means = primary.groupby("config")[metrics].mean().reindex(configs)
stds = primary.groupby("config")[metrics].std().reindex(configs)


def make_chart(metric, title, y_label, filename):
    fig, ax = plt.subplots(figsize=(9, 5))

    ax.bar(
        configs,
        means[metric],
        yerr=stds[metric],
        capsize=5
    )

    ax.set_title(title + " (9 runs per configuration)")
    ax.set_xlabel("Benchmark Configuration")
    ax.set_ylabel(y_label)
    ax.grid(axis="y", alpha=0.3)

    fig.tight_layout()
    fig.savefig(OUTPUT_DIR / filename, dpi=300)
    plt.close(fig)


# Chart 1: Throughput
make_chart(
    "throughput_ops_sec",
    "Throughput Comparison Across Configurations",
    "Throughput (operations/second)",
    "throughput_comparison.png"
)

# Chart 2: Average latency
make_chart(
    "avg_latency_ms",
    "Average Latency Comparison",
    "Average Latency (ms)",
    "average_latency_comparison.png"
)

# Chart 3: P95 latency
make_chart(
    "p95_latency_ms",
    "P95 Latency Comparison",
    "P95 Latency (ms)",
    "p95_latency_comparison.png"
)

# Chart 4: Read versus write average latency
fig, ax = plt.subplots(figsize=(9, 5))

positions = range(len(configs))
bar_width = 0.35

ax.bar(
    [p - bar_width / 2 for p in positions],
    means["avg_read_latency_ms"],
    bar_width,
    yerr=stds["avg_read_latency_ms"],
    capsize=4,
    label="Read latency"
)

ax.bar(
    [p + bar_width / 2 for p in positions],
    means["avg_write_latency_ms"],
    bar_width,
    yerr=stds["avg_write_latency_ms"],
    capsize=4,
    label="Write latency"
)

ax.set_title("Average Read and Write Latency (9 runs per configuration)")
ax.set_xlabel("Benchmark Configuration")
ax.set_ylabel("Average Latency (ms)")
ax.set_xticks(list(positions))
ax.set_xticklabels(configs)
ax.legend()
ax.grid(axis="y", alpha=0.3)

fig.tight_layout()
fig.savefig(OUTPUT_DIR / "read_write_latency_comparison.png", dpi=300)
plt.close(fig)

print("\nANALYSIS COMPLETED")
print(f"Summary CSV: {summary_file}")
print(f"Charts saved in: {OUTPUT_DIR}")
