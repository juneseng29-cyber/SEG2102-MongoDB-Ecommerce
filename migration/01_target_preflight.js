load((process.env.SEG2102_ROOT || "/tmp/seg2102_v4")+"/database/00_common.js");
(() => {
    const s=SEG2102;
    s.admin();
    s.check(!s.database.getCollectionNames().includes("products"),
        "Target products already exists (even if empty). Refusing to overwrite it. Preserve existing collections and use the documented fresh target.");
    print("TARGET PREFLIGHT PASSED: authorized, main collection not present.");
})();
