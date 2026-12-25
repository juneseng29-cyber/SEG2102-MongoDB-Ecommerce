# Execution evidence

## Local implementation

The local Docker instance uses MongoDB 8.0.40. The five-product demonstration uses explicit query hints. The full configuration test uses 100 documents in a separate test collection. The main local collection also contained 100 documents.

| Evidence | Captures |
|---|---|
| Environment and database | [02](member1/02_MongoDB_Verification.png) · [38](member1/38_Corrected_Database_Setup.png) |
| Sample documents and checks | [39A](member1/39A_Sample_Data_Execution.png) · [39B](member1/39B_Sample_Data_Execution.png) · [40](member1/40_SampleDataVerify.png) |
| C1 collection scan | [41A](member1/41A_C1_Configuration.png) · [41B](member1/41B_C1_Execution_Plan.png) |
| C2 standard index | [42A](member1/42A_C2_Configuration.png) · [42B](member1/42B_C2_Execution_Plan.png) |
| C3 partial index and query comparison | [43A](member1/43A_C3_Configuration.png) · [43B](member1/43B_C3_Execution_Plan.png) · [44](member1/44_Indexing_Summary.png) |
| Isolated TTL deletion | [45](member1/45_TTL_Configuration_Before_Expiration.png) · [46](member1/46_TTL_Automatic_Deletion_Results.png) |
| Four-status schema and 11 validation tests | [47A](member1/47A_JSON_Schema_Configuration.png) · [47B](member1/47B_JSON_Schema_Configuration.png) · [48](member1/48_Validation_Test_Results.png) |
| Custom roles and account assignments | [49A](member1/49A_Reader_Role_Configuration.png) · [49B](member1/49B_Writer_Role_Configuration.png) · [50](member1/50_RBAC_Account_Verification.png) |
| Authentication and permission tests | [51](member1/51_Authentication_Enforcement.png) · [52](member1/52_RBAC_Reader_Permission_Test.png) · [53](member1/53_RBAC_Writer_Permission_Test.png) |
| Integrated TTL test | [54](member1/54_Integrated_TTL_Verification.png) |
| C1 through C5 configuration checks | [55](member1/55_C1_No_Secondary_Index.png) · [56](member1/56_C2_Standard_Compound_Index.png) · [57](member1/57_C3_Partial_Compound_Index.png) · [58](member1/58_C4_Partial_TTL_Index.png) · [59](member1/59_C5_Schema_Validation.png) |
| Document preservation summary | [60](member1/60_Final_Dataset_Preservation.png) |

## Benchmark instance

The following images document functional tests and CSV displays on the benchmark machine. The archived [measurements and figures](../results/member2/) contain the timing results.

- [Integrated TTL deletion](member2/01_ttl_test.png)
- [Scalability CSV preview](member2/03_scalability_execution.png)
- [Schema validation](member2/07_schema_validation_result.png)
- [Reader permissions](member2/08_rbac_reader_test.png)
- [Writer permissions](member2/09_rbac_writer_test.png)
- [Scalability summary](member2/11_scalability_summary.png)

## Supplementary workload demonstration

[100-operation terminal capture](member2/12_Supplementary_Workload_Execution_100_Operations.webp) · [Runner and experiment scope](../supplementary/README.md)

The command requested 80% reads with five workers. It recorded 77 reads and 23 write attempts. This capture belongs to a separate demonstration. The 45 main and 135 scalability trials each used 2,000 measured operations.
