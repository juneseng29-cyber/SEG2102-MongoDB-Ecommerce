
import argparse
import csv
import getpass
import os
import random
import statistics
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime

from pymongo import MongoClient, UpdateOne


DATABASE_NAME = "ecommerce_benchmark"

EXPECTED_DOCUMENTS = {
    "products_100k": 100000,
    "products": 500000,
    "products_1m": 1000000
}

OUTPUT_PILOT = "benchmarks/workload_results_scalability_pilot.csv"
OUTPUT_OFFICIAL = "benchmarks/workload_results_scalability_official.csv"

CATEGORIES = [
    "Beauty", "Books", "Clothing", "Electronics",
    "Food", "Home", "Sports"
]

FIELDS = [
    "timestamp",
    "run_type",
    "trial",
    "config",
    "collection",
    "dataset_size",
    "read_ratio",
    "read_operations",
    "write_operations",
    "operations",
    "concurrency",
    "warmup_operations",
    "elapsed_seconds",
    "throughput_ops_sec",
    "avg_latency_ms",
    "p50_latency_ms",
    "p95_latency_ms",
    "p99_latency_ms",
    "avg_read_latency_ms",
    "p95_read_latency_ms",
    "avg_write_latency_ms",
    "p95_write_latency_ms"
]


def percentile(values, percent):
    if not values:
        return 0.0

    ordered = sorted(values)
    position = (len(ordered) - 1) * percent

    lower = int(position)
    upper = min(lower + 1, len(ordered) - 1)
    fraction = position - lower

    return (
        ordered[lower]
        + (ordered[upper] - ordered[lower]) * fraction
    )


def verify_configuration(products, database, config, collection_name):

    indexes = products.index_information()

    secondary = {
        name: spec
        for name, spec in indexes.items()
        if name != "_id_"
    }

    def has_index(key, partial=None):
        for spec in secondary.values():
            actual_key = dict(spec.get("key", []))

            if actual_key != key:
                continue

            actual_partial = spec.get("partialFilterExpression")

            if actual_partial == partial:
                return True

        return False

    standard_index = has_index({
        "category": 1,
        "price": 1
    })

    partial_index = has_index(
        {"category": 1, "price": 1},
        {"status": "active"}
    )

    ttl_valid = any(
        dict(spec.get("key", [])) == {"expiresAt": 1}
        and spec.get("expireAfterSeconds") == 0
        for spec in secondary.values()
    )

    ttl_index = any(
        dict(spec.get("key", [])) == {"expiresAt": 1}
        for spec in secondary.values()
    )

    collection_info = next(
        database.list_collections(
            filter={"name": collection_name}
        ),
        None
    )

    if collection_info is None:
        raise RuntimeError("Collection information not found.")

    options = collection_info.get("options", {})
    validator = options.get("validator", {})

    if config == "C1":
        valid = len(secondary) == 0

    elif config == "C2":
        valid = (
            standard_index
            and not partial_index
            and not ttl_index
            and not validator
        )

    elif config == "C3":
        valid = (
            partial_index
            and not standard_index
            and not ttl_index
            and not validator
        )

    elif config == "C4":
        valid = (
            partial_index
            and ttl_valid
            and not standard_index
            and not validator
        )

    elif config == "C5":
        valid = (
            partial_index
            and ttl_valid
            and not standard_index
            and "$jsonSchema" in validator
            and options.get("validationLevel") == "strict"
            and options.get("validationAction") == "error"
        )

    else:
        valid = False

    if not valid:
        raise RuntimeError(
            f"Configuration verification failed for {config} "
            f"on {collection_name}. Benchmark stopped."
        )

    print(
        f"{config} configuration verified successfully "
        f"on {collection_name}."
    )


def save_result(result, run_type):

    output_file = (
        OUTPUT_OFFICIAL
        if run_type == "official"
        else OUTPUT_PILOT
    )

    file_exists = os.path.exists(output_file)

    if file_exists and os.path.getsize(output_file) > 0:
        with open(output_file, "r", newline="") as csvfile:
            existing_fields = next(csv.reader(csvfile))

        if existing_fields != FIELDS:
            raise RuntimeError(
                "CSV header mismatch. Do not append results "
                "to a file with a different format."
            )

    with open(output_file, "a", newline="") as csvfile:
        writer = csv.DictWriter(
            csvfile,
            fieldnames=FIELDS
        )

        if not file_exists or os.path.getsize(output_file) == 0:
            writer.writeheader()

        writer.writerow(result)

    print(f"\nResults saved to {output_file}")


def main():

    parser = argparse.ArgumentParser(
        description="SEG2102 Member 2 scalability benchmark"
    )

    parser.add_argument(
        "--config",
        choices=["C1", "C2", "C3", "C4", "C5"],
        required=True
    )

    parser.add_argument(
        "--collection",
        choices=["products_100k", "products", "products_1m"],
        required=True
    )

    parser.add_argument("--operations", type=int, default=2000)
    parser.add_argument("--concurrency", type=int, default=5)
    parser.add_argument("--reads", type=float, default=0.8)
    parser.add_argument("--warmup", type=int, default=200)
    parser.add_argument("--seed", type=int, default=42)

    parser.add_argument(
        "--run-type",
        choices=["pilot", "official"],
        default="pilot"
    )

    parser.add_argument("--trial", type=int, default=0)

    args = parser.parse_args()

    if args.operations <= 0 or args.concurrency <= 0:
        raise ValueError("Operations and concurrency must be positive.")

    if args.warmup < 0:
        raise ValueError("Warm-up cannot be negative.")

    if not 0 <= args.reads <= 1:
        raise ValueError("--reads must be between 0 and 1.")

    if args.run_type == "official" and args.trial not in [1, 2, 3]:
        raise ValueError("Official runs require trial 1, 2 or 3.")

    if args.run_type == "pilot" and args.trial != 0:
        raise ValueError("Pilot runs must use trial 0.")

    expected_count = EXPECTED_DOCUMENTS[args.collection]

    print("SEG2102 SCALABILITY BENCHMARK")
    print("Collection:", args.collection)
    print("Expected documents:", expected_count)
    print("Configuration:", args.config)

    password = getpass.getpass(
        "Enter benchmark_rw password: "
    )

    client = MongoClient(
        "127.0.0.1",
        27018,
        username="benchmark_rw",
        password=password,
        authSource=DATABASE_NAME,
        serverSelectionTimeoutMS=10000
    )

    try:

        client.admin.command("ping")

        database = client[DATABASE_NAME]
        products = database[args.collection]

        count = products.count_documents({})

        if count != expected_count:
            raise RuntimeError(
                f"Expected {expected_count} documents, "
                f"but found {count}. Benchmark stopped."
            )

        print(f"Connected successfully. Documents: {count}")

        verify_configuration(
            products,
            database,
            args.config,
            args.collection
        )

        # Select a consistent pool of active products.
        pool = list(
            products.find(
                {"status": "active"},
                {"_id": 1, "price": 1}
            ).sort("_id", 1).limit(1000)
        )

        if not pool:
            raise RuntimeError("No active products found.")

        if any("price" not in product for product in pool):
            raise RuntimeError("A selected product has no price.")

        rng = random.Random(args.seed)

        # Read-only warm-up.
        print(
            f"Running {args.warmup} read-only warm-up operations..."
        )

        for i in range(args.warmup):
            category = CATEGORIES[i % len(CATEGORIES)]

            products.find_one({
                "status": "active",
                "category": category,
                "price": {"$gte": 10, "$lte": 500}
            })

        # Exact read/write operation count.
        read_count = round(args.operations * args.reads)
        write_count = args.operations - read_count

        plan = []

        for _ in range(read_count):
            plan.append({
                "type": "read",
                "category": rng.choice(CATEGORIES)
            })

        for _ in range(write_count):
            product = rng.choice(pool)

            plan.append({
                "type": "write",
                "id": product["_id"]
            })

        rng.shuffle(plan)

        # Capture original prices before updates.
        write_ids = {
            item["id"]
            for item in plan
            if item["type"] == "write"
        }

        original_price = {}

        if write_ids:
            for doc in products.find(
                {"_id": {"$in": list(write_ids)}},
                {"_id": 1, "price": 1}
            ):
                original_price[doc["_id"]] = doc["price"]

        if len(original_price) != len(write_ids):
            raise RuntimeError(
                "Could not capture all original prices."
            )

        results_lock = threading.Lock()

        latencies = []
        read_latencies = []
        write_latencies = []
        errors = []

        def perform_operation(operation):

            start = time.perf_counter()

            try:

                if operation["type"] == "read":

                    products.find_one({
                        "status": "active",
                        "category": operation["category"],
                        "price": {"$gte": 10, "$lte": 500}
                    })

                else:

                    response = products.update_one(
                        {"_id": operation["id"]},
                        {"$inc": {"price": 0.01}}
                    )

                    if response.matched_count != 1:
                        raise RuntimeError(
                            "Write did not match its product."
                        )

                elapsed_ms = (
                    time.perf_counter() - start
                ) * 1000

                with results_lock:

                    latencies.append(elapsed_ms)

                    if operation["type"] == "read":
                        read_latencies.append(elapsed_ms)
                    else:
                        write_latencies.append(elapsed_ms)

            except Exception as exc:

                with results_lock:
                    errors.append(str(exc))

        print(
            f"Starting {args.config} on {args.collection}: "
            f"{args.operations} operations, "
            f"{args.concurrency} workers, "
            f"{read_count} reads, "
            f"{write_count} writes"
        )

        elapsed_seconds = None

        try:

            start_time = time.perf_counter()

            with ThreadPoolExecutor(
                max_workers=args.concurrency
            ) as executor:

                futures = [
                    executor.submit(perform_operation, operation)
                    for operation in plan
                ]

                for future in as_completed(futures):
                    future.result()

            # Stop timing before restoration.
            elapsed_seconds = (
                time.perf_counter() - start_time
            )

        finally:

            print("Restoring original indexed prices...")

            if original_price:

                restore_operations = [
                    UpdateOne(
                        {"_id": product_id},
                        {"$set": {"price": price_value}}
                    )
                    for product_id, price_value
                    in original_price.items()
                ]

                restore_result = products.bulk_write(
                    restore_operations,
                    ordered=False
                )

                if restore_result.matched_count != len(original_price):
                    raise RuntimeError(
                        "Not all original prices were restored."
                    )

            print("Price restoration completed.")

        if errors:
            raise RuntimeError(
                f"{len(errors)} workload operations failed. "
                f"First error: {errors[0]}"
            )

        if len(latencies) != args.operations:
            raise RuntimeError(
                "Not all workload operations completed."
            )

        throughput = args.operations / elapsed_seconds

        result = {
            "timestamp": datetime.now().isoformat(timespec="seconds"),
            "run_type": args.run_type,
            "trial": args.trial,
            "config": args.config,
            "collection": args.collection,
            "dataset_size": count,
            "read_ratio": args.reads,
            "read_operations": read_count,
            "write_operations": write_count,
            "operations": args.operations,
            "concurrency": args.concurrency,
            "warmup_operations": args.warmup,
            "elapsed_seconds": round(elapsed_seconds, 4),
            "throughput_ops_sec": round(throughput, 2),
            "avg_latency_ms": round(
                statistics.mean(latencies), 4
            ),
            "p50_latency_ms": round(
                percentile(latencies, 0.50), 4
            ),
            "p95_latency_ms": round(
                percentile(latencies, 0.95), 4
            ),
            "p99_latency_ms": round(
                percentile(latencies, 0.99), 4
            ),
            "avg_read_latency_ms": round(
                statistics.mean(read_latencies), 4
            ) if read_latencies else 0,
            "p95_read_latency_ms": round(
                percentile(read_latencies, 0.95), 4
            ),
            "avg_write_latency_ms": round(
                statistics.mean(write_latencies), 4
            ) if write_latencies else 0,
            "p95_write_latency_ms": round(
                percentile(write_latencies, 0.95), 4
            )
        }

        save_result(result, args.run_type)

        print("\n=== BENCHMARK RESULTS ===")

        for key, value in result.items():
            print(f"{key}: {value}")

    finally:
        client.close()


if __name__ == "__main__":
    main()
