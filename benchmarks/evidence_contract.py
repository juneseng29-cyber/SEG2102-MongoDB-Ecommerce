"""Validate the actual submitted design, not a new measured experiment."""
from itertools import product
import numpy as np

CONFIGS = ["C1", "C2", "C3", "C4", "C5"]
RATIOS = [0.2, 0.5, 0.8]
TRIALS = [1, 2, 3]
KEYS = ["dataset_size", "config", "read_ratio", "trial"]
METRICS = [
    "throughput_ops_sec", "avg_latency_ms", "p50_latency_ms",
    "p95_latency_ms", "p99_latency_ms", "avg_read_latency_ms",
    "p95_read_latency_ms", "avg_write_latency_ms", "p95_write_latency_ms",
]

def validate_runs(df, sizes):
    expected = set(product(sizes, CONFIGS, RATIOS, TRIALS))
    observed = set(df[KEYS].itertuples(index=False, name=None))
    if observed != expected or len(df) != len(expected):
        raise ValueError("Missing, duplicate or unexpected experiment cells.")
    if not (df.run_type.eq("official").all() and df.operations.eq(2000).all()
            and df.concurrency.eq(5).all() and df.warmup_operations.eq(200).all()):
        raise ValueError("Run parameters differ from the submitted experiment.")
    if not (df.read_operations + df.write_operations == df.operations).all():
        raise ValueError("Operation total mismatch.")
    if not np.allclose(df.read_operations, df.operations * df.read_ratio):
        raise ValueError("Read ratio mismatch.")
    values = df[METRICS + ["elapsed_seconds"]].to_numpy(dtype=float)
    if not np.isfinite(values).all() or (values < 0).any():
        raise ValueError("A run has missing, negative or nonfinite measurements.")
    if (df.elapsed_seconds <= 0).any():
        raise ValueError("Elapsed time must be positive.")
    # Elapsed seconds and throughput were recorded at finite precision.
    if not np.allclose(df.throughput_ops_sec, df.operations / df.elapsed_seconds,
                       rtol=0.0002, atol=0.02):
        raise ValueError("Throughput does not match operation count / elapsed time.")
    if "collection" in df:
        mapped = df.dataset_size.map({100000:"products_100k", 500000:"products", 1000000:"products_1m"})
        if not df.collection.eq(mapped).all():
            raise ValueError("Collection does not match dataset size.")
