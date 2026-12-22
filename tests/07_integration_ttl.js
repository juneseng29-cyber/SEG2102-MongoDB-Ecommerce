load((process.env.SEG2102_ROOT || "/tmp/seg2102_v4") + "/database/00_common.js");
(() => {
    const s=SEG2102;
    s.admin();
    const main=s.database.getCollection("products"), before=main.countDocuments({});
    const col=s.collection("integration_ttl_products");
    // This is a reserved demonstration collection only; no configuration of main products.
    s.setValidation(col,true);
    col.createIndex({category:1,price:1},{name:"partial_index",partialFilterExpression:{status:"active"}});
    col.createIndex({expiresAt:1},{name:"ttl_index",expireAfterSeconds:0});
    const run=new ObjectId().toString(), expiry=new Date(Date.now()+30000);
    const docs=Array.from({length:1000},(_,i)=>s.product("INT-"+run+"-"+i,{
        testRun:run,status:i%2===0?"active":"archived",
        ...(i<10?{expiresAt:expiry}:{})
    }));
    col.insertMany(docs);
    const target={testRun:run,expiresAt:{$exists:true}};
    print("=== INTEGRATED TTL TEST: BEFORE ===");
    print("Collection: "+s.DB_NAME+"."+col.getName());
    print("Integration documents: "+col.countDocuments({testRun:run}));
    print("Documents selected for expiration: "+col.countDocuments(target));
    print("Expiration time: "+expiry.toISOString());
    print("Main products before: "+before);
    const delay=s.waitForTTL(col,target,expiry);
    const remaining=col.countDocuments({testRun:run});
    print("=== INTEGRATED TTL TEST: AFTER ===");
    print("Selected documents remaining: "+col.countDocuments(target));
    print("Observed deletion delay (seconds): "+delay);
    print("Integration documents remaining: "+remaining);
    print("Main products after: "+main.countDocuments({}));
    s.check(remaining===990 && main.countDocuments({})===before,"Unexpected integration/main document count.");
    print("INTEGRATED TTL TEST: PASSED");
})();
