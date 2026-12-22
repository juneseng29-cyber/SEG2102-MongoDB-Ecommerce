// Read-only. Run ONLY against source container mongodb (no auth).
(() => {
    const d=db.getSiblingDB("ecommerce_research"), c=d.getCollection("products");
    const expected=500000;
    const statuses=["active","inactive","archived","expired"];
    if (!d.getCollectionNames().includes("products")) throw new Error("Source collection does not exist.");
    const count=c.countDocuments({});
    if(count!==expected) throw new Error("Expected 500000 source documents, found "+count+". Import halted.");
    const statusCounts=Object.fromEntries(statuses.map(x=>[x,0]));
    for(const row of c.aggregate([{$group:{_id:"$status",n:{$sum:1}}}]).toArray()) {
        if(typeof row._id!=="string" || !statuses.includes(row._id)) throw new Error("Unexpected source status; no records will be skipped.");
        statusCounts[row._id]=Number(row.n);
    }
    const hash=d.runCommand({dbHash:1,collections:["products"]});
    if(hash.ok!==1 || !hash.collections || typeof hash.collections.products!=="string")
        throw new Error("Cannot calculate read-only source data hash.");
    print("SEG2102_SOURCE_AUDIT="+JSON.stringify({count,statusCounts,hash:hash.collections.products}));
})();
