load((process.env.SEG2102_ROOT || "/tmp/seg2102_v4")+"/database/00_common.js");
(() => {
    const s=SEG2102,d=s.database;
    s.admin();
    const id=process.env.MIGRATION_ID||"", expected=JSON.parse(process.env.SOURCE_AUDIT_JSON||"{}");
    s.check(/^[A-Za-z0-9_]{1,60}$/.test(id),"Invalid migration ID.");
    const m=d.getCollection("migration_records"),r=m.findOne({_id:id});
    s.check(r && r.state==="verified" && r.stagedCollection==="converted_import_"+id && r.rawCollection==="source_import_"+id,
        "No verified migration stage.");
    s.check(expected.count===500000 && r.sourceHash===expected.hash && r.sourceCount===expected.count,
        "Original source audit does not match verified migration.");
    s.check(!d.getCollectionNames().includes("products"),"Main collection exists; no overwrite.");
    const stage=d.getCollection(r.stagedCollection);
    s.check(stage.countDocuments({})===r.sourceCount && s.validCount(stage)===0,"Stage no longer matches verified import.");
    s.expiryPreflight(stage,r.experimentHours);
    // Start in agreed C1: validation off, _id only. Strict schema was used to validate conversion above.
    s.configure(stage,"C1");
    const name=s.DB_NAME+".products";
    s.worked(db.getSiblingDB("admin").runCommand({renameCollection:s.DB_NAME+"."+r.stagedCollection,to:name,dropTarget:false}),"publish without overwrite");
    const main=d.getCollection("products");
    s.check(main.countDocuments({})===r.sourceCount && s.validCount(main)===0,"Published collection verification failed.");
    s.verifyConfiguration(main,"C1");
    m.updateOne({_id:id,state:"verified"},{$set:{state:"published",publishedAt:new Date()}});
    print("=== FINAL MIGRATION SUMMARY ===");
    print("Original namespace: ecommerce_research.products");
    print("Benchmark namespace: "+name);
    print("Source documents: "+r.sourceCount);
    print("Converted documents: "+main.countDocuments({}));
    print("Original source audit hash supplied by verified import wrapper: "+r.sourceHash);
    print("Status distribution preserved:");printjson(r.statusCounts);
    print("Original date fields preserved; benchmark expiry shifted safely.");
    print("Initial configuration: C1");
    print("MIGRATION: PASSED");
    print("Raw staging collection retained for traceability: "+r.rawCollection);
})();
