// Shared database name, schema, and C1-C5 configuration contract.
(() => {
    const DB_NAME = "ecommerce_benchmark";
    const database = db.getSiblingDB(DB_NAME);
    const schema = {
        bsonType: "object",
        required: ["sku", "name", "category", "price", "stock", "status", "createdAt"],
        properties: {
            sku: { bsonType: "string", minLength: 1 },
            name: { bsonType: "string", minLength: 1 },
            category: { bsonType: "string", minLength: 1 },
            price: { bsonType: ["double", "int", "long", "decimal"], minimum: 0 },
            stock: { bsonType: ["int", "long"], minimum: 0 },
            status: { enum: ["active", "inactive", "archived", "expired"] },
            createdAt: { bsonType: "date" },
            expiresAt: { bsonType: "date" }
        }
    };
    const configs = {
        C1: { strategy: "No secondary index", compound: null, ttl: false, validation: false },
        C2: { strategy: "Standard compound index", compound: "baseline_index", ttl: false, validation: false },
        C3: { strategy: "Partial compound index", compound: "partial_index", ttl: false, validation: false },
        C4: { strategy: "Partial compound index + TTL", compound: "partial_index", ttl: true, validation: false },
        C5: { strategy: "Partial compound index + TTL + schema validation", compound: "partial_index", ttl: true, validation: true }
    };
    function check(condition, message) {
        if (!condition) throw new Error(message);
    }
    function worked(result, message) {
        check(result && result.ok === 1, message + ": " + EJSON.stringify(result));
        return result;
    }
    function admin() {
        const info = worked(database.runCommand({ connectionStatus: 1 }), "connectionStatus");
        check(info.authInfo.authenticatedUsers.length > 0, "Authenticate as a database administrator first.");
        const options = worked(db.getSiblingDB("admin").runCommand({ getCmdLineOpts: 1 }), "getCmdLineOpts");
        const security = options.parsed.security || {};
        check(security.authorization === "enabled", "Expected MongoDB authorization: enabled. Check the Docker setup.");
        print("Authenticated administrator: " + info.authInfo.authenticatedUsers.map(u => u.user + "@" + u.db).join(", "));
        print("Authorization: enabled");
    }
    function collection(name) {
        if (!database.getCollectionNames().includes(name)) {
            worked(database.createCollection(name), "createCollection " + name);
        }
        return database.getCollection(name);
    }
    function validCount(col) {
        return col.countDocuments({ $nor: [{ $jsonSchema: schema }] });
    }
    function safeHours() {
        const hours = Number(process.env.BENCH_SAFE_HOURS || "24");
        check(Number.isFinite(hours) && hours >= 1 && hours <= 24 * 365, "BENCH_SAFE_HOURS must be between 1 and 8760.");
        return hours;
    }
    function futureDate(days = 30) {
        return new Date(Date.now() + days * 86400000);
    }
    function expiryPreflight(col, hours = safeHours()) {
        const deadline = new Date(Date.now() + hours * 3600000);
        const unsafe = col.countDocuments({ expiresAt: { $lte: deadline } });
        print("TTL safety deadline (UTC): " + deadline.toISOString());
        print("Documents expiring before deadline: " + unsafe);
        check(unsafe === 0, "Unsafe expiration dates. Stop and reload/prepare the common dataset with future dates before benchmarking. No configuration changes made by this preflight.");
    }
    function setValidation(col, enabled) {
        worked(database.runCommand({
            collMod: col.getName(),
            validator: enabled ? { $jsonSchema: schema } : {},
            validationLevel: enabled ? "strict" : "off",
            validationAction: "error"
        }), "collMod");
    }
    function validationEnabled(col) {
        const opt = database.getCollectionInfos({ name: col.getName() })[0].options;
        return !!(opt.validator && Object.keys(opt.validator).length && opt.validationLevel !== "off");
    }
    function verifyConfiguration(col, name) {
        const cfg = configs[name];
        const indexes = col.getIndexes();
        const names = indexes.map(i => i.name).sort();
        const expected = ["_id_"];
        if (cfg.compound) expected.push(cfg.compound);
        if (cfg.ttl) expected.push("ttl_index");
        check(JSON.stringify(names) === JSON.stringify(expected.sort()), name + ": wrong index set.");
        if (cfg.compound) {
            const idx = indexes.find(i => i.name === cfg.compound);
            check(Object.keys(idx.key).join(",") === "category,price" &&
                  idx.key.category === 1 && idx.key.price === 1, "Incorrect compound index keys.");
            if (cfg.compound === "partial_index") {
                check(idx.partialFilterExpression && idx.partialFilterExpression.status === "active" &&
                      Object.keys(idx.partialFilterExpression).length === 1, "Incorrect partial index filter.");
            } else {
                check(!idx.partialFilterExpression && !idx.sparse, "Standard index unexpectedly filtered.");
            }
        }
        if (cfg.ttl) {
            const idx = indexes.find(i => i.name === "ttl_index");
            check(Object.keys(idx.key).length === 1 && idx.key.expiresAt === 1 &&
                  Number(idx.expireAfterSeconds) === 0, "Incorrect TTL specification.");
        }
        const opt = database.getCollectionInfos({ name: col.getName() })[0].options;
        check(validationEnabled(col) === cfg.validation, "Incorrect validation state.");
        if (cfg.validation) {
            check(opt.validationAction === "error" && opt.validationLevel === "strict" &&
                  opt.validator.$jsonSchema, "Expected strict JSON Schema validation.");
        }
        return indexes;
    }
    function configure(col, name) {
        const cfg = configs[name];
        check(!!cfg, "Unknown configuration: " + name);
        const before = col.countDocuments({});
        print("\n=== " + name + ": " + cfg.strategy + " ===");
        print("Database: " + DB_NAME + " | Collection: " + col.getName());
        // Verify data before changing any index or validator. The check is outside timed workloads.
        const bad = validCount(col);
        print("Existing schema-invalid documents: " + bad);
        check(bad === 0, "Dataset violates the shared schema; correct it before any configuration switch.");
        // Check every configuration, including non-TTL ones, for a consistent dataset.
        expiryPreflight(col);
        // No writes/deletes to documents. Caller must stop all concurrent workloads.
        if (col.getIndexes().length > 1) worked(col.dropIndexes(), "drop secondary indexes");
        setValidation(col, cfg.validation);
        if (cfg.compound === "baseline_index") {
            col.createIndex({ category: 1, price: 1 }, { name: "baseline_index" });
        }
        if (cfg.compound === "partial_index") {
            col.createIndex({ category: 1, price: 1 }, {
                name: "partial_index", partialFilterExpression: { status: "active" }
            });
        }
        if (cfg.ttl) {
            // Recheck immediately before enabling automatic expiry.
            expiryPreflight(col);
            col.createIndex({ expiresAt: 1 }, { name: "ttl_index", expireAfterSeconds: 0 });
        }
        const indexes = verifyConfiguration(col, name);
        const after = col.countDocuments({});
        print("Index specifications:"); printjson(indexes);
        print("Secondary indexes: " + (indexes.length - 1));
        print("Schema validation: " + (cfg.validation ? "strict/error" : "off"));
        print("Documents before: " + before);
        print("Documents after: " + after);
        check(before === after, "Dataset count changed: invalidate this run and investigate.");
        if (cfg.ttl) expiryPreflight(col);
        print(name + " CONFIGURATION: PASSED");
        if (!before) print("NOTE: Empty collection; this is not populated-dataset preservation evidence.");
        return { before, after };
    }
    function product(sku, extras = {}) {
        return Object.assign({
            sku, name: "Synthetic " + sku, category: "Electronics",
            price: 29.99, stock: NumberInt(10), status: "active", createdAt: new Date()
        }, extras);
    }
    function waitForTTL(col, filter, expiry, timeoutSeconds = 180) {
        const end = Date.now() + timeoutSeconds * 1000;
        let count = col.countDocuments(filter);
        while (count && Date.now() < end) {
            sleep(1000);
            count = col.countDocuments(filter);
        }
        check(count === 0, "TTL deletion not observed within " + timeoutSeconds + " seconds; no pass claimed.");
        return ((Date.now() - expiry.getTime()) / 1000).toFixed(2);
    }
    function expectError(label, callback, code) {
        let error;
        try { callback(); } catch (e) { error = e; }
        check(error && Number(error.code) === code, label + ": expected error " + code + ", got " + (error ? error.code : "success"));
        print(label + ": PASSED - Rejected (MongoDB error code " + code + ")");
    }
    globalThis.SEG2102 = { DB_NAME, database, schema, configs, check, worked, admin, collection, validCount, safeHours,
        futureDate, expiryPreflight, setValidation, validationEnabled, verifyConfiguration, configure, product, waitForTTL, expectError };
})();
