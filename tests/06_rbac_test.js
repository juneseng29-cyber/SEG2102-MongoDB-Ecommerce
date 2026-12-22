load((process.env.SEG2102_ROOT || "/tmp/seg2102_v4") + "/database/00_common.js");
(() => {
    const s=SEG2102, d=s.database;
    const users=d.runCommand({connectionStatus:1}).authInfo.authenticatedUsers;
    s.check(users.length===1 && users[0].db===s.DB_NAME,"Authenticate with exactly one catalog test user in ecommerce_benchmark.");
    const username=users[0].user, col=d.getCollection("rbac_test_products");
    print("=== RBAC SECURITY TEST ===");
    print("Authenticated user: " + username + "@" + users[0].db);
    print("Collection: " + col.getName());
    s.check(!!col.findOne({sku:"RBAC-CONTROL"}),"Control not found. Run 06_rbac.js first.");
    let passed=1;
    const sku="RBAC-TEST-" + new ObjectId();
    const deny=(label,fn,code=13)=>{s.expectError(label,fn,code);passed++;};
    if (username==="catalog_reader") {
        print("R1 Read product: PASSED - Allowed");
        deny("R2 Insert product",()=>col.insertOne(s.product(sku)));
        deny("R3 Update product",()=>col.updateOne({sku:"RBAC-CONTROL"},{$set:{stock:NumberInt(20)}}));
        deny("R4 Delete product",()=>col.deleteOne({sku:"RBAC-CONTROL"}));
    } else if (username==="catalog_writer") {
        print("W1 Read product: PASSED - Allowed");
        col.insertOne(s.product(sku)); s.check(!!col.findOne({sku}),"Writer insert not found.");
        print("W2 Insert product: PASSED - Allowed"); passed++;
        col.updateOne({sku},{$set:{stock:NumberInt(20)}});
        s.check(Number(col.findOne({sku}).stock)===20,"Writer update not applied.");
        print("W3 Update product: PASSED - Allowed"); passed++;
        deny("W4 Delete product",()=>col.deleteOne({sku}));
        deny("W5 Create index",()=>col.createIndex({price:1},{name:"denied_writer_index"}));
        deny("W6 Invalid price update",()=>col.updateOne({sku},{$set:{price:-100}}),121);
    } else throw new Error("Unexpected user: " + username);
    print("=== RBAC TEST SUMMARY ===");
    print("Authenticated user: " + username);
    print("Tests passed: " + passed);
    print("Tests failed: 0");
    print("RBAC TEST: PASSED");
})();
