load((process.env.SEG2102_ROOT || "/tmp/seg2102_v4") + "/database/00_common.js");
(() => {
    const s = SEG2102;
    s.admin();
    const main = s.database.getCollection("products");
    const before = main.countDocuments({});
    const col = s.collection("ttl_test_products");
    col.createIndex({expiresAt:1}, {name:"ttl_index", expireAfterSeconds:0});
    const run = new ObjectId().toString();
    const expiry = new Date(Date.now() + 30000);
    col.insertMany([
        s.product("TTL-EXP-" + run, {testRun:run, expiresAt:expiry}),
        s.product("TTL-PERM-" + run, {testRun:run}),
        s.product("TTL-ARCH-" + run, {testRun:run, status:"archived"})
    ]);
    const filter = {sku:"TTL-EXP-" + run};
    print("=== ISOLATED TTL TEST: BEFORE ===");
    print("Collection: " + s.DB_NAME + "." + col.getName());
    printjson(col.getIndexes());
    print("Expires at: " + expiry.toISOString());
    print("Temporary documents: " + col.countDocuments(filter));
    print("Main products before: " + before);
    print("Monitoring automatic TTL deletion...");
    const delay = s.waitForTTL(col, filter, expiry);
    print("=== ISOLATED TTL TEST: AFTER ===");
    print("Temporary documents remaining: " + col.countDocuments(filter));
    print("Observed deletion delay (seconds): " + delay);
    const controls = col.countDocuments({testRun:run});
    print("Permanent/archived controls retained: " + controls);
    print("Main products after: " + main.countDocuments({}));
    s.check(controls === 2 && main.countDocuments({}) === before, "Unexpected control/main count.");
    print("TTL TEST: PASSED");
})();
