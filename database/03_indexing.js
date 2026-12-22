load((process.env.SEG2102_ROOT || "/tmp/seg2102_v4") + "/database/00_common.js");
(() => {
    const s = SEG2102;
    s.admin();
    const col = s.database.getCollection("products_demo");
    const original = col.countDocuments({});
    s.check(original === 5, "Run 02_sample_data.js (default demo target) first.");
    const main = s.database.getCollection("products");
    const mainBefore = main.countDocuments({});
    const query = {category:"Electronics", status:"active", price:{$lte:1000}};
    const projection = {_id:0, sku:1};
    let expected;
    print("=== INDEXING DEMONSTRATION (ISOLATED) ===");
    print("Query:"); printjson(query);
    for (const name of ["C1","C2","C3"]) {
        s.configure(col, name);
        const hint = s.configs[name].compound || {$natural:1};
        const e = col.find(query, projection).hint(hint).explain("executionStats");
        const stats = e.executionStats;
        const results = col.find(query, projection).hint(hint).toArray().map(p=>p.sku).sort();
        const serialized = JSON.stringify(results);
        if (expected === undefined) expected = serialized;
        s.check(expected === serialized && stats.nReturned === results.length && results.length > 0,
            "C1-C3 query results differ or are empty.");
        const storage = s.worked(s.database.runCommand({collStats:col.getName()}), "collStats");
        const secondaryBytes = Object.entries(storage.indexSizes).filter(([n])=>n !== "_id_")
            .reduce((a,[,v])=>a + Number(v), 0);
        print("Documents returned: " + stats.nReturned);
        print("Index keys examined: " + stats.totalKeysExamined);
        print("Documents examined: " + stats.totalDocsExamined);
        print("Explain execution time (ms): " + stats.executionTimeMillis);
        print("Secondary index size (bytes): " + secondaryBytes);
        print("Total index size (including _id, bytes): " + storage.totalIndexSize);
        print("Query results:"); printjson(results);
        print("Winning execution plan:"); printjson(e.queryPlanner.winningPlan);
    }
    s.check(col.countDocuments({}) === original && main.countDocuments({}) === mainBefore, "Unexpected document count change.");
    print("=== INDEXING SUMMARY ===");
    print("C1-C3: identical query results");
    print("Demo documents retained: " + original);
    print("Main products before/after: " + mainBefore + "/" + main.countDocuments({}));
    print("INDEXING TEST: PASSED");
})();
