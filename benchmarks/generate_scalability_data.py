
import copy
import getpass
import random
from pymongo import MongoClient
from pymongo.errors import CollectionInvalid

# SEG2102 Member 2 scalability dataset generator

DATABASE_NAME = "ecommerce_benchmark"
SOURCE_COLLECTION = "products"

TARGET_100K = "products_100k"
TARGET_1M = "products_1m"

EXPECTED_SOURCE_COUNT = 500000
BATCH_SIZE = 5000
RANDOM_SEED = 2102


def status_counts(collection):
    rows = collection.aggregate([
        {"$group": {"_id": "$status", "count": {"$sum": 1}}}
    ])

    return {
        row["_id"]: row["count"]
        for row in rows
    }


def insert_batch(collection, batch):
    if batch:
        collection.insert_many(batch, ordered=False)


def copy_documents(source, target, limit=None):
    cursor = source.find({}).sort("_id", 1)

    if limit is not None:
        cursor = cursor.limit(limit)

    batch = []
    inserted = 0

    for document in cursor:
        batch.append(copy.deepcopy(document))

        if len(batch) >= BATCH_SIZE:
            insert_batch(target, batch)
            inserted += len(batch)
            batch = []

            print(
                f"{target.name}: "
                f"{inserted:,} documents inserted"
            )

    insert_batch(target, batch)
    inserted += len(batch)

    return inserted


def generate_synthetic_documents(source, target):
    rng = random.Random(RANDOM_SEED)

    cursor = source.find({}).sort("_id", 1)

    batch = []
    inserted = 0

    for original in cursor:
        document = copy.deepcopy(original)

        # MongoDB generates a new unique ObjectId.
        document.pop("_id", None)

        # Give every synthetic document a unique SKU.
        document["sku"] = "SYN-" + str(original["sku"])

        # Identify generated products.
        document["name"] = "Synthetic " + original["name"]

        # Slightly vary the price while keeping it non-negative.
        document["price"] = round(
            max(0.01, float(original["price"]) *
                rng.uniform(0.90, 1.10)),
            2
        )

        batch.append(document)

        if len(batch) >= BATCH_SIZE:
            insert_batch(target, batch)
            inserted += len(batch)
            batch = []

            print(
                f"{target.name}: "
                f"{inserted:,} synthetic documents inserted"
            )

    insert_batch(target, batch)
    inserted += len(batch)

    return inserted


def main():
    print("SEG2102 SCALABILITY DATA GENERATOR")
    print("----------------------------------")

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
        source = database[SOURCE_COLLECTION]

        # Verify the original benchmark dataset.
        source_count = source.count_documents({})

        if source_count != EXPECTED_SOURCE_COUNT:
            raise RuntimeError(
                f"Expected 500,000 source documents, "
                f"found {source_count}. Stopping."
            )

        print(f"\nSource verified: {source_count:,} documents")

        original_status = status_counts(source)

        print("Original status distribution:")
        print(original_status)

        # Never overwrite existing collections.
        existing = set(database.list_collection_names())

        for name in [TARGET_100K, TARGET_1M]:
            if name in existing:
                raise RuntimeError(
                    f"{name} already exists. "
                    "Nothing has been overwritten."
                )

        # Create separate collections.
        database.create_collection(TARGET_100K)
        database.create_collection(TARGET_1M)

        collection_100k = database[TARGET_100K]
        collection_1m = database[TARGET_1M]

        print("\n=== GENERATING 100K DATASET ===")

        count_100k = copy_documents(
            source,
            collection_100k,
            limit=100000
        )

        print(f"100K dataset: {count_100k:,}")

        print("\n=== GENERATING 1M DATASET ===")

        # Copy all original 500K documents.
        original_copied = copy_documents(
            source,
            collection_1m
        )

        # Add another 500K synthetic documents.
        synthetic_copied = generate_synthetic_documents(
            source,
            collection_1m
        )

        print("\n=== FINAL VERIFICATION ===")

        final_100k = collection_100k.count_documents({})
        final_1m = collection_1m.count_documents({})

        print(f"products_100k: {final_100k:,}")
        print(f"products_1m: {final_1m:,}")

        if final_100k != 100000:
            raise RuntimeError("100K count verification failed.")

        if final_1m != 1000000:
            raise RuntimeError("1M count verification failed.")

        # Verify the 1M status distribution.
        expected_1m_status = {
            status: count * 2
            for status, count in original_status.items()
        }

        actual_1m_status = status_counts(collection_1m)

        print("\nExpected 1M status distribution:")
        print(expected_1m_status)

        print("Actual 1M status distribution:")
        print(actual_1m_status)

        if actual_1m_status != expected_1m_status:
            raise RuntimeError(
                "1M status distribution verification failed."
            )

        # Confirm the original collection remains unchanged.
        unchanged_count = source.count_documents({})

        if unchanged_count != EXPECTED_SOURCE_COUNT:
            raise RuntimeError(
                "Original collection count changed!"
            )

        print("\nOriginal products collection: 500,000")
        print("Original collection preserved.")
        print("SCALABILITY DATA GENERATION: PASSED")

    finally:
        client.close()


if __name__ == "__main__":
    main()
