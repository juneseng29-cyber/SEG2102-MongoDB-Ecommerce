// Run with NO username or password after the administrator has created users.
(() => {
    const d = db.getSiblingDB("ecommerce_benchmark");
    const info = d.runCommand({connectionStatus:1});
    if (info.authInfo.authenticatedUsers.length !== 0) throw new Error("Expected an unauthenticated session.");
    try {
        d.products.findOne({});
    } catch(e) {
        if (Number(e.code) === 13) {
            print("Unauthenticated read rejected (MongoDB error code 13)");
            print("AUTHENTICATION ENFORCEMENT: PASSED");
            return;
        }
        throw e;
    }
    throw new Error("Unauthenticated read succeeded; authorization is not being enforced.");
})();
