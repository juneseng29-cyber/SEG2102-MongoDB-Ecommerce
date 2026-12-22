// Run after import OR on a separate local demo instance; never while a workload is active.
(() => {
    const root=process.env.SEG2102_ROOT||"/tmp/seg2102_v4";
    for(const file of [
        "database/01_setup.js","database/02_sample_data.js","database/03_indexing.js",
        "database/04_ttl.js","database/05_validation.js","database/06_rbac.js",
        "tests/07_integration_ttl.js","tests/08_config_smoke.js"
    ]) {
        print("\n=== EXECUTING "+file+" ===");
        load(root+"/"+file);
    }
    print("ADMIN DEMONSTRATIONS COMPLETED. Run separate unauthorized/reader/writer sessions.");
})();
