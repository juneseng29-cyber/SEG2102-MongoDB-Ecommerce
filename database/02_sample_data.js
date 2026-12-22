load((process.env.SEG2102_ROOT || "/tmp/seg2102_v4") + "/database/00_common.js");
(() => {
    const s = SEG2102;
    s.admin();
    // Fixture data must never be written into the main benchmark dataset.
    const target = "products_demo";
    const col = s.collection(target);
    const sample = [
        s.product("P00001", {name:"Wireless Headphones", price:129.99, stock:NumberInt(50)}),
        s.product("P00002", {name:"Gaming Keyboard", price:89.99, stock:NumberInt(30), expiresAt:s.futureDate()}),
        s.product("P00003", {name:"Wireless Mouse", price:59.99, stock:NumberInt(20), status:"inactive"}),
        s.product("P00004", {name:"Gaming Monitor", price:799.99, stock:NumberInt(5), status:"archived"}),
        s.product("P00005", {name:"USB-C Charger", category:"Accessories", price:49.99, stock:NumberInt(40), expiresAt:s.futureDate()})
    ];
    s.check(col.countDocuments({sku:{$nin:sample.map(p=>p.sku)}}) === 0, "Unexpected data in fixture collection; refusing to modify it.");
    sample.forEach(p => col.replaceOne({sku:p.sku}, p, {upsert:true}));
    print("=== SAMPLE DATA EXECUTION ===");
    print("Database: " + s.DB_NAME + " | Collection: " + target);
    print("Total documents: " + col.countDocuments({}));
    ["active","inactive","archived","expired"].forEach(status => print(status + ": " + col.countDocuments({status})));
    print("Expiring documents: " + col.countDocuments({expiresAt:{$exists:true}}));
    print("Schema-invalid documents: " + s.validCount(col));
    printjson(col.find({}, {_id:0}).sort({sku:1}).toArray());
    s.check(col.countDocuments({}) === 5 && s.validCount(col) === 0, "Sample data check failed.");
    print("SAMPLE DATA: PASSED");
})();
