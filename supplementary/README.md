# Supplementary stock-update workload

These materials document a separate experiment. The report uses the [primary and scalability results](../results/member2/) for its performance comparisons.

| Evidence | Operations | Scope |
|---|---:|---|
| [Results by configuration](member2_submission/results/final_results.csv) | 1,000 per row | 15 results covering five configurations and three target read fractions at a stated size of 500,000 |
| [Terminal capture](../screenshots/member2/12_Supplementary_Workload_Execution_100_Operations.webp) | 100 total | Separate demonstration with five workers and a target of 80% reads. The runner reported 77 reads, 23 write attempts and 29.12 operations/s. |

The three supplementary plots show [throughput](member2_submission/results/charts/throughput_comparison.png), [average latency](member2_submission/results/charts/average_latency_comparison.png) and [p95 latency](member2_submission/results/charts/p95_latency_comparison.png) for the 15-row experiment. The 100-operation demonstration contributes no row to that table.

## How this workload differs

The [supplementary runner](member2_submission/scripts/workload_runner.py) randomly chooses a read or write for each operation. Reads search for an active product in a sampled category. Writes select a numeric SKU represented as a string and increment stock by one. The script counts write attempts without checking whether each SKU matched. The dataset size is an argument, and the command does not verify the collection count or the active configuration.

The [main runner](../benchmarks/workload_runner.py) instead fixes the read and write counts, includes a price range in the query, updates prices by `_id` and restores them after timing. These differences prevent pooling the two sets of measurements.

## Repeating the demonstration

**The supplementary runner changes stock and does not restore it.** Use only a disposable copy of the catalog. The runner connects to `ecommerce_benchmark.products` on `127.0.0.1:27018` as `benchmark_rw`. Verify that the port points to the disposable instance before running the command. Keep the source and official benchmark databases disconnected from that port.

After installing the [project dependencies](../requirements.txt), run the following from this directory. The command reproduces the settings shown in the capture. The random mix and timings vary between runs.

```bash
python member2_submission/scripts/workload_runner.py --reads 0.8 --operations 100 --concurrency 5 --dataset-size 500000
```

The runner appends to `results/workload_results.csv` relative to the current working directory. This output is separate from the archived `member2_submission/results/final_results.csv`. The runner does not assign configuration labels or produce the 15-row summary automatically.
