# Measurements and scope

The archive separates local database tests from timed Python workloads. The primary and scalability experiments identify each trial by configuration, dataset size, read fraction and trial number. The [benchmark environment](../README.md#benchmark-environment) describes the performance host.

## Analytical reproducibility

The main and scalability analysis scripts validate the complete selected experimental design before computing statistics. Derived analytical outputs are written separately from the archived measurements.

## Numeric audit

| Dataset | Submitted data | Expected complete coverage | Result |
|---|---:|---|---|
| Main | 45 | 5 configurations × 3 mixes × 3 trials | Complete |
| Scalability raw | 137 | includes repeated attempts | Preserved |
| Scalability selected | 135 | 3 sizes × 5 configurations × 3 mixes × 3 trials | Complete |

## Trial selection

Both reported experiments used 2,000 measured operations after 200 warm-up reads, five workers and read fractions of 20%, 50% and 80%.

**Main experiment.** The [corrected file](../results/member2/workload_results_primary_45.csv) contains three trials for each of the 15 configuration and workload combinations. The original 46-row file was unavailable for comparison. The identity of the extra record and the reason for its exclusion remain unverified.

**Scalability experiment.** The [raw log](../results/member2/workload_results_scalability_official.csv) contains 137 attempts for 135 distinct trial keys. The benchmark operator confirmed that two attempts were accidental repetitions. All three entries below correspond to C3, 500,000 documents, 80% reads and trial 1 on 18 December 2026.

| Time as logged | Throughput (ops/s) | Treatment in the [135-trial analysis](../results/member2/workload_results_scalability_analysis.csv) |
|---|---:|---|
| 19:02:15 | 1,014.55 | Included |
| 19:02:40 | 938.87 | Accidental repeat, retained in the raw log only |
| 19:03:03 | 995.37 | Accidental repeat, retained in the raw log only |

The selected rows match the raw log. This explanation applies only to the scalability experiment.

**Separate stock-update workload.** The [15-row results](../supplementary/member2_submission/results/final_results.csv) contain one result per configuration and read fraction at 1,000 operations. The [100-operation capture](../screenshots/member2/12_Supplementary_Workload_Execution_100_Operations.webp) documents a separate demonstration. Neither contributes to the report's trial counts, summaries or figures.

## Main results

Both archived summary CSVs recompute from the corrected run records (main floating tolerance; scalability rounded to three decimals). Archived figures have approximately 300 DPI metadata (2700 × 1500 pixels). Each value below is a descriptive summary across the three workload mixes.

| Config | Mean throughput (ops/s) | Mean average latency (ms) | Mean run-level p95 (ms) |
|---|---:|---:|---:|
| C1 | 1065.496 | 4.665 | 9.406 |
| C2 | 1015.707 | 4.934 | 10.193 |
| C3 | 1021.081 | 4.864 | 9.819 |
| C4 | 1172.167 | 4.466 | 8.959 |
| C5 | 1058.359 | 4.796 | 9.946 |

These averages equally weight all nine runs per configuration (three mixes). In particular, a mean of run p95 values is not the pooled p95 across individual operations. The by-mix analysis separates workload effects.

## Local development environment

[Docker and MongoDB connection](../screenshots/member1/02_MongoDB_Verification.png) shows MongoDB 8.0.40 and mongosh 2.14.3 on the local development instance.

## Screenshot inventory (benchmark host)

| Filename | What the image actually supports |
|---|---|
| 01_ttl_test.png | Integrated TTL monitoring, 1,000 test records, 10 selected, 990 remaining, main count of 500,000 before and after. The two observed deletion delays were 44.31 s and 29.24 s. |
| 03_scalability_execution.png | Preview of rows in the scalability CSV; not proof of a live timed execution by itself. |
| 07_schema_validation_result.png | 11 validation tests passed, zero failed; 500,000 main records before/after. |
| 08_rbac_reader_test.png | Separate authenticated reader; 4 passed, 0 failed. |
| 09_rbac_writer_test.png | Separate authenticated writer; 6 passed, 0 failed. |
| 11_scalability_summary.png | Display of the scalability summary CSV. |

The [supplementary capture](../screenshots/member2/12_Supplementary_Workload_Execution_100_Operations.webp) shows 77 reads and 23 write attempts. Its command uses the [stock-update runner](../supplementary/member2_submission/scripts/workload_runner.py) and does not identify a C1–C5 configuration.

## Local functional results

The [execution evidence](../screenshots/README.md) includes all five local configuration checks. The test compared all 100 test documents with the initial snapshot after each switch. The separate main collection retained its count of 100. The isolated TTL demonstration observed deletion 3.25 seconds after expiry. The integrated test retained 990 of 1,000 test documents and observed a delay of 50.65 seconds. These are individual observations.

The five-document query returned the same two products in C1, C2 and C3. The hinted scans examined 5, 4 and 2 documents, respectively. Both secondary indexes occupied 20,480 bytes in this demonstration. The scans used explicit hints, so the plans do not establish what the optimizer would choose independently.

## Reproducibility limits

The main and scalability CSVs cover five workers at three read fractions. They contain no index storage measurements. The original 500,000-record dataset or its generation code is necessary to reconstruct the experimental input. The scalability generator starts from that input. The archive lacks the complete migration log, the full-size configuration switch output, screenshots of the original 2,000-operation trials and the unfiltered main log. The archived CSVs support offline recalculation of the published summaries.

## Interpreting throughput

In the main experiment, C4 returned 1,053.02, 1,127.99 and 2,174.28 operations per second at 80% reads. The mean was 1,451.76 and the median was 1,127.99. In the separate 500K scalability series, the same configuration and mix averaged 989.79. All three main observations are retained. Three trials per cell and the spread between runs limit conclusions about the effect of TTL indexing.

In the main and scalability experiments, timed reads use `find_one` with an active status, a category and a price between 10 and 500. Updates select from the first 1,000 active records in identifier order. The runner restores original prices outside the timed interval. Its default random seed is 42. The measurement files do not record the seed used for each trial.
