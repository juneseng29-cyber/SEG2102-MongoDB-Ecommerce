#!/usr/bin/env bash
# Run on the machine holding the original 500,000-document source.
# No command deletes, reconfigures, renames or writes to the source container/database.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
HOURS_REQUIRED="${1:-}"
if [[ ! "$HOURS_REQUIRED" =~ ^[0-9]+$ ]] || (( 10#$HOURS_REQUIRED < 1 || 10#$HOURS_REQUIRED > 8760 )); then
  echo "Usage: bash scripts/prepare_and_import.sh <whole hours for the FULL planned experiment, 1-8760>"
  echo "Example: 720 = 30 days. An additional 24h safety buffer will be added."
  exit 2
fi
HOURS_REQUIRED=$((10#$HOURS_REQUIRED))
SOURCE="${SOURCE_CONTAINER:-mongodb}"
TARGET="${BENCH_CONTAINER:-mongodb-benchmark}"
VOLUME="${BENCH_VOLUME:-seg2102_v4_benchmark_data}"
PORT="${BENCH_PORT:-27018}"
if [[ "$SOURCE" == "$TARGET" ]]; then echo "Source and target must be different containers."; exit 1; fi
if [[ ! "$PORT" =~ ^[0-9]+$ ]] || ((10#$PORT < 1024 || 10#$PORT > 65535)); then echo "Invalid port."; exit 1; fi
docker info >/dev/null
docker inspect "$SOURCE" >/dev/null
[[ "$(docker inspect -f '{{.State.Running}}' "$SOURCE")" == true ]] || { echo "Start the original container first; it has not been changed."; exit 1; }
docker exec "$SOURCE" mongodump --version
echo "Keep the source idle during migration. Do not run a workload or change source documents."
audit_source() {
  local output audit
  output=$(docker exec "$SOURCE" mongosh --quiet --norc --eval "$(cat migration/00_source_audit.js)")
  audit=$(printf '%s\n' "$output" | sed -n 's/^SEG2102_SOURCE_AUDIT=//p')
  if [[ -z "$audit" || "$audit" == *$'\n'* ]]; then echo "Source audit failed or ambiguous." >&2; return 1; fi
  printf '%s' "$audit"
}
INITIAL_AUDIT=$(audit_source)
echo "=== ORIGINAL SOURCE AUDIT ==="
printf '%s\n' "$INITIAL_AUDIT"
IMAGE=$(docker inspect -f '{{.Image}}' "$SOURCE")
if docker inspect "$TARGET" >/dev/null 2>&1; then
  [[ "$(docker inspect -f '{{index .Config.Labels "com.seg2102.benchmark"}}' "$TARGET")" == v4 ]] || { echo "Existing target was not created by V4; refusing to reuse."; exit 1; }
  [[ "$(docker inspect -f '{{.Image}}' "$TARGET")" == "$IMAGE" ]] || { echo "Target image differs from source; refusing to mix versions."; exit 1; }
  [[ "$(docker inspect -f '{{.State.Running}}' "$TARGET")" == true ]] || docker start "$TARGET" >/dev/null
else
  if docker volume inspect "$VOLUME" >/dev/null 2>&1; then echo "Volume already exists without a recognized container. Choose a new BENCH_VOLUME; old volume untouched."; exit 1; fi
  echo "Creating a separate authenticated container: $TARGET, local port $PORT."
  echo "Create a NEW private root password for this instance. It is not stored in project files."
  read -r -s -p "New root password: " MONGO_INITDB_ROOT_PASSWORD; echo
  read -r -s -p "Confirm root password: " confirm; echo
  [[ -n "$MONGO_INITDB_ROOT_PASSWORD" && "$MONGO_INITDB_ROOT_PASSWORD" == "$confirm" ]] || { echo "Password missing or mismatched."; exit 1; }
  unset confirm
  export MONGO_INITDB_ROOT_PASSWORD
  docker run -d --name "$TARGET" --label com.seg2102.benchmark=v4 \
    -p "127.0.0.1:$PORT:27017" -v "$VOLUME:/data/db" \
    -e MONGO_INITDB_ROOT_USERNAME=admin -e MONGO_INITDB_ROOT_PASSWORD "$IMAGE" >/dev/null
  unset MONGO_INITDB_ROOT_PASSWORD
fi
[[ "$(docker inspect -f '{{.Id}}' "$SOURCE")" != "$(docker inspect -f '{{.Id}}' "$TARGET")" ]] || { echo "Source and target identify the same container."; exit 1; }
[[ "$(docker port "$TARGET" 27017/tcp)" == "127.0.0.1:$PORT" ]] || { echo "Unexpected target port binding. Refusing to continue."; exit 1; }
ready=false
for i in $(seq 1 60); do
  # Wait for the authenticated final server, not the temporary unauthenticated init process.
  if docker exec "$TARGET" mongosh --quiet --norc --eval '
    try { db.getSiblingDB("ecommerce_benchmark").products.findOne({}); quit(1); }
    catch(e) { if(Number(e.code)===13) quit(0); throw e; }
  ' >/dev/null 2>&1; then ready=true; break; fi
  sleep 2
done
[[ "$ready" == true ]] || { echo "Target not ready. No source data was changed."; exit 1; }
docker exec "$TARGET" mongorestore --version
docker exec "$TARGET" mkdir -p /tmp/seg2102_v4
for dir in database benchmarks tests migration; do docker cp "$dir" "$TARGET:/tmp/seg2102_v4/"; done
echo "Enter the TARGET root password at the following prompts (never the source password)."
docker exec -it "$TARGET" mongosh --quiet --norc --username admin --authenticationDatabase admin --file /tmp/seg2102_v4/migration/01_target_preflight.js -p
ID="$(date +%Y%m%d%H%M%S)_$RANDOM"
ARCHIVE="$(mktemp "${TMPDIR:-/tmp}/seg2102_v4_archive.XXXXXXXX")"
REMOTE="/tmp/seg2102_v4_archive_${ID}.archive"
# Only these uniquely named private temporary archive files are deleted by this trap.
cleanup() { rm -f "$ARCHIVE"; docker exec "$TARGET" rm -f "$REMOTE" >/dev/null 2>&1 || true; }
trap cleanup EXIT
echo "=== BSON BACKUP (READ ONLY) ==="
docker exec "$SOURCE" mongodump --db=ecommerce_research --collection=products --archive > "$ARCHIVE"
[[ -s "$ARCHIVE" ]] || { echo "Empty backup; stopping."; exit 1; }
AFTER_DUMP=$(audit_source)
[[ "$INITIAL_AUDIT" == "$AFTER_DUMP" ]] || { echo "Source count/status/hash changed during dump. Stopping without publishing."; exit 1; }
echo "Source audit unchanged after dump."
docker cp "$ARCHIVE" "$TARGET:$REMOTE"
echo "=== RESTORE TO UNIQUE RAW STAGING COLLECTION (NO SOURCE TTL OR INDEXES) ==="
docker exec -it "$TARGET" mongorestore --username=admin --authenticationDatabase=admin \
  --archive="$REMOTE" --nsInclude=ecommerce_research.products \
  --nsFrom=ecommerce_research.products --nsTo="ecommerce_benchmark.source_import_$ID" \
  --noIndexRestore --noOptionsRestore --stopOnError
echo "=== CONVERT AND VERIFY STAGE ==="
docker exec -it -e "MIGRATION_ID=$ID" -e "SOURCE_AUDIT_JSON=$INITIAL_AUDIT" -e "BENCH_SAFE_HOURS=$HOURS_REQUIRED" \
  -e "SOURCE_NAME_FIELD=${SOURCE_NAME_FIELD:-name}" -e "SOURCE_CATEGORY_FIELD=${SOURCE_CATEGORY_FIELD:-category}" \
  -e "SOURCE_PRICE_FIELD=${SOURCE_PRICE_FIELD:-price}" -e "SOURCE_STOCK_FIELD=${SOURCE_STOCK_FIELD:-stock}" \
  "$TARGET" mongosh --quiet --norc --username admin --authenticationDatabase admin --file /tmp/seg2102_v4/migration/03_convert_stage.js -p
FINAL_AUDIT=$(audit_source)
echo "=== ORIGINAL SOURCE RECHECK ==="
printf '%s\n' "$FINAL_AUDIT"
[[ "$INITIAL_AUDIT" == "$FINAL_AUDIT" ]] || { echo "Source changed during conversion; no publish. Staging retained for inspection."; exit 1; }
echo "Source count, status distribution and content hash unchanged."
docker exec -it -e "MIGRATION_ID=$ID" -e "SOURCE_AUDIT_JSON=$FINAL_AUDIT" -e "BENCH_SAFE_HOURS=$HOURS_REQUIRED" \
  "$TARGET" mongosh --quiet --norc --username admin --authenticationDatabase admin --file /tmp/seg2102_v4/migration/04_publish.js -p
echo "Original container preserved: $SOURCE"
echo "Benchmark container: $TARGET (127.0.0.1:$PORT)"
echo "Next: run the authenticated demo and C1-C5 verification instructions in README.md."
