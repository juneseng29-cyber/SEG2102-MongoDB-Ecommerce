# Database setup and reproducibility

The migration workflow accepts four product status values (active, inactive, archived, expired) and creates a 500,000-record benchmark copy of the existing source dataset. Source data, container, and volume are neither deleted nor reconfigured.

## 1. Deployment architecture

| | Original (read only) | Converted benchmark |
|---|---|---|
| Container | mongodb | mongodb-benchmark (new, separate) |
| Database | ecommerce_research | ecommerce_benchmark |
| Main collection | products | products |
| Records | 500,000 | 500,000 after conversion |
| Authentication | Existing disabled configuration, unchanged | Enabled |
| Storage | Existing volume, unchanged | New named volume: seg2102_v4_benchmark_data |
| Published port | Existing configuration, unchanged | 127.0.0.1:27018 by default |

The original dataset must be present in the source container before migration. Isolated demonstrations may be executed independently on an authenticated local MongoDB container. No original container/volume is removed or restarted by the migration script. The new container uses the exact source image ID, not a potentially changed tag. Keep an unauthenticated source accessible only to authorized local users; the migration does not expose or modify its network.

## 2. Protected dataset migration

**Prerequisites:** Docker Desktop running, original mongodb container running, sufficient local/Docker disk space for a temporary BSON backup plus two 500,000-record staging/benchmark copies, MongoDB image with mongosh and MongoDB Database Tools (mongodump and mongorestore), MongoDB 8.0, source products collection idle with exactly 500,000 documents. Do not run workloads while importing or configuring. The original may already have TTL indexes; if its contents change during the read-only audits, the script aborts to preserve source-integrity guarantees.

From the repository root, verify container availability:

```bash
docker ps
```

Run:

```bash
bash scripts/prepare_and_import.sh 720
```

The argument specifies the planned expiry-safety window in hours (1–8760), rather than a measured duration. The converter adds a further 24-hour buffer. The selected window must cover the full planned campaign.

The script prompts for a new administrator password for the new target container, then prompts again when authenticated database tools connect. Credentials must be supplied via private interactive prompts and must not be committed. Docker administrators can see container initialization environment configuration; do not share docker inspect or container environment output. Existing recognized V4 target containers are reused only after verifying their image, label, running state and local port. Existing unrecognized containers, pre-existing target volumes without recognized containers, and existing main target collections are refused, even if the collection is empty. The script does not overwrite them.

The script does the following automatically:

1. Read original count, four-status distribution, and collection content hash using read-only commands.
2. Create the separate authenticated target if needed; check that it has no existing main products collection.
3. Stream a temporary BSON archive from the original using mongodump (no source host port required).
4. Recheck source count, status distribution and hash.
5. Restore the archive to a unique raw staging collection in the target, using noIndexRestore and noOptionsRestore so that source TTL indexes and validators cannot trigger deletion or interfere.
6. Assess original BSON field types, duplicate SKU conversion, valid dates, and resulting C5 schema.
7. Convert in MongoDB on a unique strict-schema staging collection, preserving all source fields and _id, with no deletion and no TTL index.
8. Verify exact count, status distribution, dated-record count, schema validity, future expiry safety and per-record expected content by _id.
9. Recheck original source count, status distribution and content hash once more, then publish the verified converted collection as ecommerce_benchmark.products using renameCollection with dropTarget:false. The initial published configuration is C1.
10. Print actual results and keep the raw staged backup and migration metadata for traceability. Only temporary archive files created by the script are removed. A failed conversion never intentionally overwrites the destination; stage collections are retained for troubleshooting.

**Do not run 01_setup on the new target before migration:** it creates products if absent. An existing products collection is deliberately protected from overwrite. On failure, inspect the actual error; do not delete the original, target volume, or source data. If publication has completed, do not rerun the importer. If a new attempt is genuinely needed, choose a separate new target name/volume/local port after checking previous staging results, for example:

```bash
BENCH_CONTAINER=mongodb-benchmark-retry BENCH_VOLUME=seg2102_v4_retry_data BENCH_PORT=27019 bash scripts/prepare_and_import.sh 720
```

Use the corresponding container name and port for all subsequent steps. Do not delete the successful benchmark collection.

If the source uses explicitly known alternate names for name/category/price/stock, configure the source field map (only if these are the actual equivalent fields):

```bash
SOURCE_NAME_FIELD=product_name SOURCE_STOCK_FIELD=stock_quantity bash scripts/prepare_and_import.sh 720
```

Default mapping uses name, category, price, stock. See the printed BSON field types if any document fails preflight. The preflight checks reject unsupported types, duplicate converted SKUs, an existing target collection, alias collisions and unknown statuses. No original document values are printed by migration audit. If the other fields or date format differ, confirm the real schema and adjust the mapping before another attempt.

## 3. Canonical schema and expiry policy

The benchmark retains original source fields and _id. It adds these aliases:

| Source | Canonical benchmark |
|---|---|
| product_id (string, BSON int/long, ObjectId) | sku (string) |
| created_at (BSON date or ISO timestamp with explicit timezone) | createdAt (BSON date) |
| expires_at (BSON date, timezone-qualified ISO timestamp, missing or null) | expiresAt (BSON date or field omitted) |
| status | status: unchanged active/inactive/archived/expired |

The converted record keeps the original product_id/created_at/expires_at values as well as all other source fields. For aliases name/category/price/stock supplied by an explicit mapping, the original source fields also remain. Source strings are not silently normalized, original timestamps are not overwritten, and no status is computed from TTL dates. C5 permits additional historical fields. Optional expiresAt is omitted for null/missing source expiry; the original null/missing distinction is retained in expires_at.

The same **common nonnegative millisecond shift** is applied to every valid expiry timestamp if necessary, preserving their relative ordering and separation. The earliest converted expiry is at least import planning time + requested hours + 24 hours. The converter never changes status, so an expired record remains expired even when its benchmark TTL date is future-dated. This is a controlled no-deletion benchmark, not a claim that those products are currently valid in a production catalog. C4/C5 measure TTL-index overhead under fixed-size workloads, while actual deletion is evaluated separately on isolated collections. Before every configuration or workload, check the remaining expiry window. Stop if safety cannot be guaranteed; never silently extend timestamps between configurations.

## 4. C1–C5 experiment contract

| ID | Secondary indexes | TTL | JSON Schema validation |
|---|---|---|---|
| C1 | None | Off | Off |
| C2 | Standard compound: category, price | Off | Off |
| C3 | Partial compound: category, price; status=active | Off | Off |
| C4 | Partial compound + expiresAt TTL | On | Off |
| C5 | Partial compound + expiresAt TTL | On | Strict/error |

The default _id index remains in all configurations. The same benchmark_rw account is used for all Python workload experiments. Administrator configuration and RBAC permission demonstrations are separate. C1–C5 share the implementation in database/00_common.js.

## 5. Functional demonstrations

After a successful full migration, run on the authenticated **mongodb-benchmark** container. The import script already copied the source files into it.

```bash
docker exec -it mongodb-benchmark mongosh -u admin --authenticationDatabase admin -p
```

Execute the following scripts sequentially in mongosh:

```javascript
load("/tmp/seg2102_v4/database/01_setup.js")
load("/tmp/seg2102_v4/database/02_sample_data.js")
load("/tmp/seg2102_v4/database/03_indexing.js")
load("/tmp/seg2102_v4/database/04_ttl.js")
load("/tmp/seg2102_v4/database/05_validation.js")
load("/tmp/seg2102_v4/database/06_rbac.js")
load("/tmp/seg2102_v4/tests/07_integration_ttl.js")
load("/tmp/seg2102_v4/tests/08_config_smoke.js")
```

Alternatively the admin-only runner `load("/tmp/seg2102_v4/tests/09_admin_demos.js")` executes those eight scripts sequentially. TTL tests can take up to 180 seconds each. Role creation prompts for new reader, writer and benchmark passwords; passwords for existing users in this same database are retained. Do not enter a password at the JavaScript prompt.

### Local demonstration without the source dataset

An existing authenticated `mongodb-ecommerce` instance can use the copy commands below. For a new, disposable local instance only, the following Bash commands create an isolated container without publishing a host port. Skip creation if that name already exists. The password is read privately. Docker administrators can inspect the initialisation environment.

```bash
(
  set -e
  read -rsp 'New local admin password: ' MONGO_INITDB_ROOT_PASSWORD
  printf '\n'
  test -n "$MONGO_INITDB_ROOT_PASSWORD"
  export MONGO_INITDB_ROOT_PASSWORD
  docker run -d --name mongodb-ecommerce -e MONGO_INITDB_ROOT_USERNAME=admin -e MONGO_INITDB_ROOT_PASSWORD mongo:8.0
)
```

Once MongoDB has completed initialisation, copy the files from the repository root and open the administrator shell.

```bash
docker exec mongodb-ecommerce mkdir -p /tmp/seg2102_v4
docker cp database mongodb-ecommerce:/tmp/seg2102_v4/
docker cp tests mongodb-ecommerce:/tmp/seg2102_v4/
docker cp benchmarks mongodb-ecommerce:/tmp/seg2102_v4/
docker exec -it mongodb-ecommerce mongosh -u admin --authenticationDatabase admin -p
```

At the mongosh prompt run the combined demonstration.

```javascript
load("/tmp/seg2102_v4/tests/09_admin_demos.js")
```

The combined runner loads the same eight scripts. This procedure verifies isolated functionality and does not demonstrate migration of the 500K dataset. Demo collections are separate from the main performance collection.

| Collection | Purpose |
|---|---|
| products | Main performance dataset; config switching only |
| products_demo | Five illustrative products; C1–C3 explain |
| ttl_test_products | One temporary document and two controls per run |
| validation_test_products | Eleven integrity tests, including expired accepted |
| rbac_test_products | Real reader/writer permission tests |
| integration_ttl_products | 1,000-document TTL + partial + validator demonstration |
| benchmark_config_test_products | 100-document C1–C5 smoke test |
| source_import_* / migration_records | Read-only raw staging copy and migration audit metadata |

## 6. Separate authentication and RBAC verification

Exit mongosh with `exit`. In the terminal set `DB_CONTAINER=mongodb-ecommerce` for the local demo or `DB_CONTAINER=mongodb-benchmark` for the migrated target. Then run each command separately.

```bash
docker exec -it "${DB_CONTAINER:?Set DB_CONTAINER first}" mongosh --file /tmp/seg2102_v4/tests/00_auth_probe.js
docker exec -it "${DB_CONTAINER:?Set DB_CONTAINER first}" mongosh --username catalog_reader --authenticationDatabase ecommerce_benchmark --file /tmp/seg2102_v4/tests/06_rbac_test.js -p
docker exec -it "${DB_CONTAINER:?Set DB_CONTAINER first}" mongosh --username catalog_writer --authenticationDatabase ecommerce_benchmark --file /tmp/seg2102_v4/tests/06_rbac_test.js -p
```

An unauthenticated read should return error 13. The four reader checks cover an allowed read and denied insert, update and delete operations. The six writer checks cover allowed reads, inserts and updates, denied deletes and index creation, and an invalid price update rejected with error 121.

## 7. Verify C1–C5 on the actual populated benchmark copy

Run only on the benchmark owner’s idle 500K target after the verified migration. The config script requires a positive expected document count (default 500,000) and an explicitly selected remaining safe expiry duration. Example with 720 hours remaining:

```bash
docker exec -it -e BENCH_CONFIG=ALL -e BENCH_EXPECTED_DOCS=500000 -e BENCH_SAFE_HOURS=720 mongodb-benchmark mongosh -u admin --authenticationDatabase admin --file /tmp/seg2102_v4/benchmarks/08_benchmark_config.js -p
```

ALL verifies five configurations sequentially, including the actual document count for every switch, overall status distribution and MongoDB content hash. It leaves C5 installed. Use C1, C2, C3, C4 or C5 individually for the performance runs; use BENCH_EXPECTED_DOCS corresponding to the actual size for scalability experiments. BENCH_SAFE_HOURS must exceed the full remaining experiment; the example is not a requirement to use 720 if a different duration is planned. Configuration and safety-check time are not timed workload metrics. Set BENCH_VERIFY_CONTENT=1 for an optional individual configuration content-hash check.

The script does not write, seed, update, drop or delete main documents. It replaces secondary indexes and changes the validator only. The original source is not touched. Do not run demos concurrently with timed benchmarks; stop all loaders and workload threads before switching. If a previous TTL index already removed expired data, no script can restore the losses without reloading a verified dataset.

## 8. Verification scope

The archived workload measurements are located in `results/member2/`. The [evidence inventory](EVIDENCE_REVIEW.md) distinguishes supplied experimental outputs from offline checks and identifies limitations of the available data.

Optional source checks on a machine with Node.js:
```bash
node tests/check_source.cjs
bash -n scripts/prepare_and_import.sh
```
These are syntax and mock/contract checks only, not a live MongoDB test.

## Official documentation

- https://www.mongodb.com/docs/database-tools/mongodump/
- https://www.mongodb.com/docs/database-tools/mongorestore/
- https://www.mongodb.com/docs/v8.0/reference/operator/aggregation/merge/
- https://www.mongodb.com/docs/v8.0/reference/command/renameCollection/
- https://www.mongodb.com/docs/v8.0/core/index-partial/
- https://www.mongodb.com/docs/v8.0/core/index-ttl/
- https://www.mongodb.com/docs/v8.0/core/authorization/
