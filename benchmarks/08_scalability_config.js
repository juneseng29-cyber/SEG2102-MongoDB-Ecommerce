
load((process.env.SEG2102_ROOT || "/tmp/seg2102_v4") + "/database/00_common.js");

(() => {
    const s = SEG2102;
    s.admin();

    const selected = String(process.env.BENCH_CONFIG || "").toUpperCase();
    const collectionName = String(process.env.BENCH_COLLECTION || "");
    const expected = Number(process.env.BENCH_EXPECTED_DOCS || "");
    
    s.check(
        ["C1", "C2", "C3", "C4", "C5"].includes(selected),
        "Set BENCH_CONFIG to C1, C2, C3, C4 or C5."
    );

 s.check(
    ["products_100k", "products", "products_1m"].includes(collectionName),
    "BENCH_COLLECTION must be products_100k, products or products_1m."
);

    s.check(
        Number.isSafeInteger(expected) && expected > 0,
        "Set a valid BENCH_EXPECTED_DOCS value."
    );

    s.check(
        !!process.env.BENCH_SAFE_HOURS,
        "Set BENCH_SAFE_HOURS explicitly."
    );

    s.check(
        s.database.getCollectionNames().includes(collectionName),
        "Scalability collection does not exist."
    );

    const col = s.database.getCollection(collectionName);
    const initial = col.countDocuments({});

    s.check(
        initial === expected,
        "Document count mismatch. Expected " + expected + ", actual " + initial
    );

    const distribution = () => col.aggregate([
        { $group: { _id: "$status", n: { $sum: 1 } } },
        { $sort: { _id: 1 } }
    ]).toArray();

    const countsBefore = EJSON.stringify(distribution());

    print("=== SCALABILITY CONFIGURATION ===");
    print("Database: " + s.DB_NAME);
    print("Collection: " + collectionName);
    print("Configuration: " + selected);
    print("Initial documents: " + initial);
    print("Safe expiry window (hours): " + s.safeHours());

    s.configure(col, selected);

    const finalCount = col.countDocuments({});

    s.check(
        finalCount === initial,
        "Document count changed during configuration."
    );

    s.check(
        EJSON.stringify(distribution()) === countsBefore,
        "Status distribution changed during configuration."
    );

    print("Final documents: " + finalCount);
    print("Configuration: " + selected);
    print("COUNT PRESERVATION: PASSED");
    print("STATUS DISTRIBUTION PRESERVATION: PASSED");
    print("SCALABILITY CONFIGURATION: PASSED");
})();
