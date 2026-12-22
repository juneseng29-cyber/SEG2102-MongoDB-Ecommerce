load((process.env.SEG2102_ROOT || "/tmp/seg2102_v4") + "/database/00_common.js");
(() => {
    const s = SEG2102;
    s.admin();
    const products = s.collection("products");
    print("=== DATABASE SETUP ===");
    print("Database: " + s.DB_NAME);
    print("Collection: " + products.getName());
    print("Existing documents: " + products.countDocuments({}));
    print("MongoDB version: " + s.database.version());
    printjson(s.database.runCommand({ ping: 1 }));
    print("SETUP: PASSED");
})();
