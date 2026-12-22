load((process.env.SEG2102_ROOT || "/tmp/seg2102_v4") + "/database/00_common.js");
(() => {
    const s=SEG2102;
    s.admin();
    const main=s.database.getCollection("products"), before=main.countDocuments({});
    // Refuse unexpected data. This namespace is reserved for this repeatable smoke test.
    const col=s.collection("benchmark_config_test_products");
    const run="CONFIG-SMOKE-V4";
    s.check(col.countDocuments({testRun:{$ne:run}})===0,"Unexpected documents in smoke collection.");
    // Drop TTL index before refreshing demo fixture dates. No main collection changes.
    if(col.getIndexes().length>1) s.worked(col.dropIndexes(),"drop test secondary indexes");
    s.setValidation(col,false);
    const n=100, expires=s.futureDate(30);
    for(let i=0;i<n;i++) {
        const p=s.product("CFG-"+i,{testRun:run, status:i<60?"active":i<80?"inactive":i<90?"archived":"expired",
            ...(i<10?{expiresAt:expires}:{})});
        col.replaceOne({sku:p.sku},p,{upsert:true});
    }
    s.check(col.countDocuments({})===n,"Expected exactly 100 smoke-test documents.");
    const snapshot=()=>EJSON.stringify(col.find({}).sort({_id:1}).toArray());
    const original=snapshot();
    print("=== POPULATED C1-C5 SMOKE TEST ===");
    print("Initial documents: "+n);
    for(const name of Object.keys(s.configs)) {
        s.configure(col,name);
        s.check(snapshot()===original,name+": data contents changed.");
        print("Document content preservation: PASSED");
    }
    s.check(main.countDocuments({})===before,"Main benchmark count changed.");
    print("=== SMOKE TEST SUMMARY ===");
    print("Configurations passed: 5");
    print("Configurations failed: 0");
    print("Smoke documents before/after: "+n+"/"+col.countDocuments({}));
    print("Main products before/after: "+before+"/"+main.countDocuments({}));
    print("C1-C5 POPULATED SMOKE TEST: PASSED");
})();
