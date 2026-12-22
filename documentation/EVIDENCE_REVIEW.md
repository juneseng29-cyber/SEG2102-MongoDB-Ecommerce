# Measurements and scope

The archive separates local database tests from timed Python workloads. Each measurement belongs to one campaign, dataset size, configuration, read fraction and trial.

## Analytical reproducibility

The main and scalability analysis scripts validate the complete selected experimental design before computing statistics. Derived analytical outputs are written separately from the archived measurements.

## Numeric audit

| Dataset | Submitted data | Expected complete coverage | Result |
|---|---:|---|---|
| Main | 45 | 5 configurations × 3 mixes × 3 trials | Complete |
| Scalability raw | 137 | includes repeated attempts | Preserved |
| Scalability selected | 135 | 3 sizes × 5 configurations × 3 mixes × 3 trials | Complete |

All selected rows record 2,000 operations, 200 warm-up operations, 5 concurrent workers and 80%, 50%, or 20% reads. Read/write counts match ratios. All 135 selected scalability rows appear in the raw 137-row file. The two omitted rows are repeated C3, 500K, 80% read, trial 1 attempts, timestamped 2026-12-18T19:02:40 and 2026-12-18T19:03:03. The raw file remains unchanged. The reason for excluding the repeated attempts is not documented in the supplied logs. The original unfiltered 46-row main log is not included.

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
| 01_ttl_test.png | Integrated TTL monitoring, 1,000 test records, 10 selected, 990 remaining, unchanged main collection. |
| 03_scalability_execution.png | Preview of rows in the scalability CSV; not proof of a live timed execution by itself. |
| 07_schema_validation_result.png | 11 validation tests passed, zero failed; 500,000 main records before/after. |
| 08_rbac_reader_test.png | Separate authenticated reader; 4 passed, 0 failed. |
| 09_rbac_writer_test.png | Separate authenticated writer; 6 passed, 0 failed. |
| 11_scalability_summary.png | Display of the scalability summary CSV. |

## Local functional results

The [execution evidence](../screenshots/README.md) includes all five local configuration checks. The test compared all 100 test documents with the initial snapshot after each switch. The separate main collection retained its count of 100. The isolated TTL demonstration observed deletion 3.25 seconds after expiry. The integrated test retained 990 of 1,000 test documents and observed a delay of 50.65 seconds. These are individual observations.

The five-document query returned the same two products in C1, C2 and C3. The hinted scans examined 5, 4 and 2 documents, respectively. Both secondary indexes occupied 20,480 bytes in this demonstration. The scans used explicit hints, so the plans do not establish what the optimizer would choose independently.

## Reproducibility limits

The performance CSVs cover five workers at three read fractions. They contain no index storage measurements. The original 500,000-record dataset or its generation code is necessary to reconstruct the experimental input. The scalability generator starts from that input. The archive lacks the complete migration log, the full-size configuration switch output, live timed runner screenshots and the unfiltered main log. The archived CSVs support offline recalculation of the published summaries.

## Interpreting throughput

In the main experiment, C4 returned 1,053.02, 1,127.99 and 2,174.28 operations per second at 80% reads. The mean was 1,451.76 and the median was 1,127.99. In the separate 500K scalability series, the same configuration and mix averaged 989.79. All three main observations are retained. Three trials per cell and the spread between runs limit conclusions about the effect of TTL indexing.

The timed reads use `find_one` with an active status, a category and a price between 10 and 500. Updates select from the first 1,000 active records in identifier order. The runner restores original prices outside the timed interval. Its default random seed is 42. The measurement files do not record the seed used for each trial.
