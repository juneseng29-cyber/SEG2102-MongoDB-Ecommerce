load((process.env.SEG2102_ROOT || "/tmp/seg2102_v4") + "/database/00_common.js");
(() => {
    const s = SEG2102, d = s.database;
    s.admin();
    s.collection("products");
    const demo = s.collection("rbac_test_products");
    s.setValidation(demo, true);
    demo.replaceOne({sku:"RBAC-CONTROL"},s.product("RBAC-CONTROL"),{upsert:true});
    // Same permissions for the real products and the isolated permission-test collection.
    function role(name, actions) {
        const spec = {
            privileges: ["products","rbac_test_products"].map(collection=>({
                resource:{db:s.DB_NAME, collection},actions
            })),
            roles:[]
        };
        if (d.getRole(name)) d.updateRole(name,spec);
        else d.createRole({role:name,...spec});
    }
    role("catalogReader",["find"]);
    role("catalogWriter",["find","insert","update"]);
    function user(name, roleName) {
        const roles = [{role:roleName,db:s.DB_NAME}];
        if (d.getUser(name)) {
            d.updateUser(name,{roles});
            print(name + ": existing password retained; roles updated.");
        } else {
            print("Create password for " + name + " (type it at the hidden prompt):");
            d.createUser({user:name,pwd:passwordPrompt(),roles});
            print(name + ": created.");
        }
    }
    user("catalog_reader","catalogReader");
    user("catalog_writer","catalogWriter");
    // One identical workload account for every performance configuration.
    // This account is not the least-privilege catalog role under test.
    user("benchmark_rw","readWrite");
    print("=== RBAC ROLE VERIFICATION ===");
    for (const name of ["catalogReader","catalogWriter"]) printjson(d.getRole(name,{showPrivileges:true}));
    for (const name of ["catalog_reader","catalog_writer","benchmark_rw"]) {
        const u=d.getUser(name); printjson({user:u.user,db:u.db,roles:u.roles});
    }
    print("RBAC SETUP: PASSED");
    print("Run the unauthenticated probe, reader test and writer test in separate sessions.");
})();
