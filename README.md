# Evaluating Partial and TTL Indexing with JSON Schema Validation and Role-Based Access Control in MongoDB for Expiring E-Commerce Workloads

SEG2102 Database Management Systems · Sunway University

June Seng Aung · Arkar Min Maung · Bulat Ochirov

This project examines how the cost of querying and updating a product catalog changes as MongoDB indexes and validation rules change. Five configurations use the same benchmark account. Separate tests check record expiry, document integrity and permissions.

[Execution screenshots](screenshots/README.md) · [Database setup](documentation/DATABASE_SETUP.md) · [Measurements and limitations](documentation/EVIDENCE_REVIEW.md) · [Archived results](results/member2/)

## Which results appear in the report?

| Experiment | Design | Data used in the report |
|---|---|---|
| Main comparison | 500,000 documents, C1–C5, three read fractions, three trials per combination | [45 trials](results/member2/workload_results_primary_45.csv) |
| Scalability | The same design repeated at 100K, 500K and 1M documents | [135 trials](results/member2/workload_results_scalability_analysis.csv) from [137 recorded attempts](results/member2/workload_results_scalability_official.csv) |

Both experiments used five workers, 200 warm-up reads and 2,000 measured operations per trial. The target read fractions were 20%, 50% and 80%. The two 500K series come from different runs and are analysed separately.

The [supplementary workload](supplementary/README.md) uses a different update operation. Its 15 results at 1,000 operations each and its separate 100-operation demonstration are excluded from both analyses above.

## Benchmark environment

The benchmark operator reported the following environment for the performance tests.

| Component | Specification |
|---|---|
| Host | MacBook Air, Apple M5, 10 CPU cores, 16 GB unified memory |
| Operating system | macOS 26.5.1 |
| Container software | Docker Desktop 4.96.1, Docker Engine 29.9.2 |
| Database | MongoDB 8.0.40 |
| Runtime and driver | Python 3.9.6, PyMongo 4.18.3 |
| Analysis libraries | pandas 2.3.3, Matplotlib 3.9.4 |

The CPU count and memory describe the host. The Docker CPU and memory limits for the timed runs were not recorded in the available evidence.

## Recalculate the published measurements

For offline analysis, use Python 3.10 or later and the archived CSVs. The commands below use the dependency ranges in `requirements.txt` and require no MongoDB connection. Run them from the repository root in Bash.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python scripts/verify_evidence.py
python benchmarks/analyze_results.py
python benchmarks/analyze_scalability.py
```

The verifier checks trial coverage, operation counts, repeated attempts and summary values. The analyses write separate copies under `results/reproduced/main/` and `results/reproduced/scalability/`. The [trial inventory](documentation/EVIDENCE_REVIEW.md#trial-selection) explains the two accidental repeats in the scalability log and the limits of the main trial history.

## Experimental design

![Database preparation, performance workloads and separate functional tests](documentation/SEG2102_Methodology.png)

The database is `ecommerce_benchmark`. The three performance collections are `products_100k`, `products` (500,000 records) and `products_1m`. The five-document demonstration and 100-document configuration checks use separate collections.

| Configuration | Secondary compound index | TTL | JSON Schema validator |
|---|---|---|---|
| C1 | None | Off | Off |
| C2 | `{category: 1, price: 1}` (all documents) | Off | Off |
| C3 | Same compound keys, partial filter `{status: "active"}` | Off | Off |
| C4 | Partial compound + TTL on `expiresAt` | On | Off |
| C5 | Partial compound + TTL on `expiresAt` | On | Strict/error |

All five configurations in the report retain the default `_id` index and use the same authenticated `benchmark_rw` account. RBAC tests are separate from the timed performance comparison. The benchmark dates are future-dated for the experiment window. Automatic deletion is tested separately. Do not run a timed benchmark concurrently with an index switch or a test.

## Repository layout

- `database/` — shared schema, setup, sample documents, index demonstrations, TTL, validator, RBAC.
- `migration/` and `scripts/prepare_and_import.sh` — protected conversion of the existing 500K source data.
- `tests/` — authentication, permissions, isolated TTL and five-configuration smoke tests.
- `benchmarks/` — configuration, scalability generator, Python runners and reproducible analyses.
- `results/member2/` — archived benchmark measurements, summaries and figures.
- [Execution evidence](screenshots/README.md) — local setup, document model, indexing, validation, access control and preservation checks.
- `screenshots/member2/` — database functional-test and experimental-output screenshots.
- `documentation/` — database deployment and experimental evidence inventory.

## Run the functional tests

The [local procedure](documentation/DATABASE_SETUP.md#5-functional-demonstrations) uses Docker and an authenticated MongoDB 8.0 instance. The demonstrations create their own sample records. They run independently of the 500K source dataset. The procedure includes separate unauthenticated, reader and writer sessions. Run it only on a dedicated project instance because setup changes project roles and test collections.

## Prepare the full benchmark

Full workload replication requires access to the original 500,000 source documents. The repository contains the migration and scalability programs. The original source data and a verified generator for that collection are unavailable. A new dataset would constitute a separate experiment.

Use Docker, Bash, MongoDB Database Tools and the Python environment above. Follow the [migration sequence](documentation/DATABASE_SETUP.md#2-protected-dataset-migration) before creating any collections on a new benchmark target. After migration, complete the administrative setup and role tests in sections 5–6 of that guide. Skip import on an existing populated target.

## Run the performance workloads

After migration and RBAC setup, keep the source data and existing benchmark collections. Run the scalability generator only if both target collections are absent, using the benchmark account:

```bash
python benchmarks/generate_scalability_data.py
docker cp benchmarks/08_scalability_config.js mongodb-benchmark:/tmp/seg2102_v4/benchmarks/
```

The primary and scalability runners connect to `127.0.0.1:27018` and authenticate as `benchmark_rw`. They check index and validation configuration before timing. Configure each test while no workloads are running. Example for C1 at 500K:

```bash
docker exec -it -e BENCH_CONFIG=C1 -e BENCH_EXPECTED_DOCS=500000 -e BENCH_SAFE_HOURS=24 mongodb-benchmark mongosh -u admin --authenticationDatabase admin --file /tmp/seg2102_v4/benchmarks/08_benchmark_config.js -p
python benchmarks/workload_runner.py --config C1 --operations 2000 --concurrency 5 --reads 0.8 --warmup 200 --run-type official --trial 1
```

Repeat trial 1, 2, 3 for each of C1–C5 and each read fraction 0.8, 0.5, 0.2. Apply the selected configuration before each set of trials. Set BENCH_SAFE_HOURS to cover the remaining campaign. The value 24 is illustrative. Check safe dates, collection counts and successful completion. Stop on any error.

For scalability, select the correct collection and expected size before the run. Example C1, 100K:

```bash
docker exec -it -e BENCH_CONFIG=C1 -e BENCH_COLLECTION=products_100k -e BENCH_EXPECTED_DOCS=100000 -e BENCH_SAFE_HOURS=24 mongodb-benchmark mongosh -u admin --authenticationDatabase admin --file /tmp/seg2102_v4/benchmarks/08_scalability_config.js -p
python benchmarks/scalability_workload_runner.py --collection products_100k --config C1 --operations 2000 --concurrency 5 --reads 0.8 --warmup 200 --run-type official --trial 1
```

Repeat for all three sizes, all five configurations, all three ratios, and three trials. Keep concurrency fixed at five. Runners append new results under `benchmarks/` (ignored by Git). Do not mix a new campaign with archived results. Confirm each exact trial key only appears once. Keep repeated attempts in their original raw log and document selection before analysis.

New CSVs under `benchmarks/` are independent of the archived inputs. To analyse a new campaign, use a separate working copy, preserve every raw attempt and document trial selection before setting the input paths in the two analysis scripts. The offline verifier checks the archived experiment specifically.

## Source checks

```bash
node tests/check_source.cjs
bash -n scripts/prepare_and_import.sh
python -m compileall -q benchmarks scripts
```

Node.js checks JavaScript syntax and simulated configuration changes. The shell and Python commands check syntax. For recorded database outcomes, see the [capture index](screenshots/README.md).
