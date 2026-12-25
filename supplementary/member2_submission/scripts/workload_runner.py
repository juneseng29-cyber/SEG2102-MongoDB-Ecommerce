
import argparse
import random
import time
import csv
import os
from concurrent.futures import ThreadPoolExecutor
from statistics import mean
from pymongo import MongoClient
from getpass import getpass

DATABASE_NAME = "ecommerce_benchmark"
COLLECTION_NAME = "products"
MONGO_HOST = "127.0.0.1"
MONGO_PORT = 27018

CATEGORIES = [
    "Electronics", "Clothing", "Home",
    "Books", "Sports", "Beauty", "Food"
]


def percentile(values, percent):
    if not values:
        return 0

    sorted_values = sorted(values)
    index = int((percent / 100) * (len(sorted_values) - 1))
    return sorted_values[index]


def run_workload(read_ratio, operations, concurrency, dataset_size):

    password = getpass("Enter benchmark_rw password: ")

    client = MongoClient(
        host=MONGO_HOST,
        port=MONGO_PORT,
        username="benchmark_rw",
        password=password,
        authSource=DATABASE_NAME,
        serverSelectionTimeoutMS=5000
    )

    client.admin.command("ping")
    collection = client[DATABASE_NAME][COLLECTION_NAME]

    def perform_operation(_):

        operation_start = time.perf_counter()

        if random.random() < read_ratio:

            collection.find_one({
                "category": random.choice(CATEGORIES),
                "status": "active"
            })

            operation_type = "read"

        else:

            collection.update_one(
                {"sku": str(random.randint(1, dataset_size))},
                {"$inc": {"stock": 1}}
            )

            operation_type = "write"

        latency_ms = (
            time.perf_counter() - operation_start
        ) * 1000

        return operation_type, latency_ms

    print(f"\nRunning workload: {read_ratio * 100:.0f}% reads")
    print(f"Dataset size: {dataset_size:,}")
    print(f"Operations: {operations:,}")
    print(f"Concurrency: {concurrency}")

    start_time = time.perf_counter()

    with ThreadPoolExecutor(max_workers=concurrency) as executor:
        results = list(
            executor.map(perform_operation, range(operations))
        )

    elapsed_time = time.perf_counter() - start_time

    read_latencies = [
        latency for operation_type, latency in results
        if operation_type == "read"
    ]

    write_latencies = [
        latency for operation_type, latency in results
        if operation_type == "write"
    ]

    all_latencies = read_latencies + write_latencies

    total_operations = len(results)

    result = {
        "dataset_size": dataset_size,
        "read_ratio": read_ratio,
        "operations": total_operations,
        "concurrency": concurrency,
        "elapsed_seconds": round(elapsed_time, 4),
        "throughput_ops_sec": round(total_operations / elapsed_time, 2),
        "avg_latency_ms": round(mean(all_latencies), 4),
        "p50_latency_ms": round(percentile(all_latencies, 50), 4),
        "p95_latency_ms": round(percentile(all_latencies, 95), 4),
        "p99_latency_ms": round(percentile(all_latencies, 99), 4),
        "avg_read_latency_ms": round(mean(read_latencies), 4) if read_latencies else 0,
        "p95_read_latency_ms": round(percentile(read_latencies, 95), 4),
        "avg_write_latency_ms": round(mean(write_latencies), 4) if write_latencies else 0,
        "p95_write_latency_ms": round(percentile(write_latencies, 95), 4)
    }

    client.close()

    print("\nResults:")
    for key, value in result.items():
        print(f"{key}: {value}")

    print(f"\nRead operations: {len(read_latencies)}")
    print(f"Write operations: {len(write_latencies)}")

    return result


if __name__ == "__main__":

    parser = argparse.ArgumentParser(
        description="MongoDB workload benchmarking runner"
    )

    parser.add_argument("--reads", type=float, default=0.8)
    parser.add_argument("--operations", type=int, default=1000)
    parser.add_argument("--concurrency", type=int, default=5)
    parser.add_argument("--dataset-size", type=int, default=500000)

    args = parser.parse_args()

    if not 0 <= args.reads <= 1:
        parser.error("--reads must be between 0 and 1")

    if args.operations <= 0:
        parser.error("--operations must be greater than 0")

    if args.concurrency <= 0:
        parser.error("--concurrency must be greater than 0")

    if args.dataset_size <= 0:
        parser.error("--dataset-size must be greater than 0")

    result = run_workload(
        args.reads,
        args.operations,
        args.concurrency,
        args.dataset_size
    )

    os.makedirs("results", exist_ok=True)

    output_file = "results/workload_results.csv"

    file_exists = (
        os.path.isfile(output_file)
        and os.path.getsize(output_file) > 0
    )

    with open(output_file, "a", newline="") as file:

        writer = csv.DictWriter(
            file,
            fieldnames=result.keys()
        )

        if not file_exists:
            writer.writeheader()

        writer.writerow(result)

    print(f"\nResults saved to {output_file}")
