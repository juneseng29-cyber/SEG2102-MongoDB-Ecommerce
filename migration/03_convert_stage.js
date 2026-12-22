load((process.env.SEG2102_ROOT || "/tmp/seg2102_v4")+"/database/00_common.js");
load((process.env.SEG2102_ROOT || "/tmp/seg2102_v4")+"/migration/02_conversion_contract.js");
(() => {
    const s=SEG2102,t=SEG2102_CONVERSION,d=s.database;
    s.admin();
    const id=process.env.MIGRATION_ID||"";
    s.check(/^[A-Za-z0-9_]{1,60}$/.test(id),"Invalid migration ID.");
    const rawName="source_import_"+id, stageName="converted_import_"+id;
    const manifest=d.getCollection("migration_records");
    const names=d.getCollectionNames();
    s.check(names.includes(rawName),"Restored raw collection missing.");
    s.check(!names.includes("products") && !names.includes(stageName) && !manifest.findOne({_id:id}),
        "Destination, stage, or migration record already exists. Refusing to overwrite.");
    const expected=JSON.parse(process.env.SOURCE_AUDIT_JSON||"{}");
    s.check(expected.count===500000 && typeof expected.hash==="string","Missing verified source audit.");
    const raw=d.getCollection(rawName), sourceCount=raw.countDocuments({});
    const distribution=col=>t.statusCounts(col.aggregate([{$group:{_id:"$status",n:{$sum:1}}}]).toArray());
    const originalStats=distribution(raw);
    s.check(sourceCount===expected.count && JSON.stringify(originalStats)===JSON.stringify(expected.statusCounts),
        "Restored source count or status distribution differs from original.");
    s.check(raw.getIndexes().length===1 && raw.getIndexes()[0].name==="_id_","Raw stage must have no secondary/TTL index.");
    const fields=t.sourceFields(process.env);
    print("=== RAW SOURCE AUDIT ===");
    print("Restored count: "+sourceCount);
    printjson(originalStats);
    print("Source field names (first record, values omitted):");printjson(Object.keys(raw.findOne()).sort());
    print("Source field mapping:");printjson(fields);
    const inspect={product_id:1,created_at:1,expires_at:1,status:1};
    for(const field of Object.values(fields)) inspect[field]=1;
    const inspectTypes={};
    for(const field of Object.keys(inspect)) inspectTypes[field]={$type:"$"+field};
    print("BSON type distribution:");
    printjson(raw.aggregate([{$group:{_id:inspectTypes,n:{$sum:1}}}]).toArray());
    // Every new field must be absent in raw source: no existing field is silently overwritten.
    const added=["sku","createdAt","expiresAt",...Object.entries(fields).filter(([k,v])=>k!==v).map(([k])=>k)];
    const conflicts=raw.countDocuments({$or:added.map(k=>({[k]:{$exists:true}}))});
    s.check(conflicts===0,"Source already has a canonical destination field. Resolve field mapping explicitly; no source fields overwritten.");
    const invalidInputs=raw.countDocuments({$expr:{$not:[{$and:[
        {$in:[{$type:"$product_id"},["string","int","long","objectId"]]},
        t.validDateType("created_at",false),t.validDateType("expires_at",true)
    ]}]}});
    s.check(invalidInputs===0,"Unsupported product_id or timestamp types/format. No records were skipped.");
    const duplicate=raw.aggregate([
        {$project:{sku:{$toString:"$product_id"}}},
        {$group:{_id:"$sku",n:{$sum:1}}},
        {$match:{n:{$gt:1}}},{$limit:1}
    ],{allowDiskUse:true}).toArray();
    s.check(duplicate.length===0,"Converting product_id would create duplicate SKUs. No deduplication performed.");
    // Check actual converted fields against exactly the schema used by C5 BEFORE loading any output.
    // A malformed non-null expiry converts to null and is rejected, never silently treated as permanent.
    const base=t.additions(fields,0);
    const invalidProjected=raw.aggregate([
        {$set:base},{$match:{$nor:[{$jsonSchema:s.schema}]}},{$count:"n"}
    ],{allowDiskUse:true}).toArray();
    s.check(invalidProjected.length===0,"Converted documents violate C5 schema. Review type distribution/field mapping; no data dropped.");
    const expiryRow=raw.aggregate([
        {$match:{$expr:{$in:[{$type:"$expires_at"},["date","string"]]}}},
        {$project:{date:t.dateExpression("expires_at")}},
        {$group:{_id:null,earliest:{$min:"$date"},dated:{$sum:1}}}
    ]).toArray();
    const minExpiry=expiryRow.length?expiryRow[0].earliest:null;
    const dated=expiryRow.length?Number(expiryRow[0].dated):0;
    const hours=s.safeHours();
    const safety=t.safetyShift(minExpiry,Date.now(),hours);
    const expression=t.additions(fields,safety.shiftMs);
    print("=== EXPIRY CONVERSION PLAN ===");
    print("Expiring records: "+dated);
    print("Permanent or no-date records: "+(sourceCount-dated));
    print("Original earliest expiry: "+minExpiry);
    print("Common expiry shift (milliseconds): "+safety.shiftMs);
    print("Safety floor UTC (includes 24h buffer): "+safety.floor.toISOString());
    // Server-side BSON copy; preserve original _id and every original field.
    s.worked(d.createCollection(stageName,{validator:{$jsonSchema:s.schema},validationLevel:"strict",validationAction:"error"}),"create strict conversion stage");
    const stage=d.getCollection(stageName);
    raw.aggregate([{$set:expression},{$merge:{into:stageName,on:"_id",whenMatched:"fail",whenNotMatched:"insert"}}],
        {allowDiskUse:true}).toArray();
    const finalCount=stage.countDocuments({}),finalStats=distribution(stage);
    s.check(finalCount===sourceCount && JSON.stringify(finalStats)===JSON.stringify(originalStats),"Record count or status mismatch.");
    s.check(s.validCount(stage)===0,"Invalid converted documents.");
    s.check(stage.countDocuments({expiresAt:{$exists:true}})===dated,"Expiring-record count changed.");
    s.expiryPreflight(stage,hours);
    // Compare every expected transformed BSON document to staged result by preserved _id.
    // Sorting top-level fields avoids order-only differences; copy itself never rewrites other fields.
    const canonical=ref=>({$sortArray:{input:{$objectToArray:ref},sortBy:{k:1}}});
    const differences=raw.aggregate([
        {$set:expression},
        {$project:{expected:canonical("$$ROOT")}},
        {$lookup:{from:stageName,localField:"_id",foreignField:"_id",as:"actual"}},
        {$match:{$expr:{$cond:[
            {$eq:[{$size:"$actual"},1]},
            {$ne:["$expected",canonical({$arrayElemAt:["$actual",0]})]},
            true
        ]}}},
        {$limit:1}
    ],{allowDiskUse:true}).toArray();
    s.check(differences.length===0,"Per-record verification mismatch; main collection not published.");
    const earliest=stage.find({expiresAt:{$exists:true}},{_id:0,expiresAt:1}).sort({expiresAt:1}).limit(1).toArray();
    const report={
        _id:id,state:"verified",rawCollection:rawName,stagedCollection:stageName,
        sourceCount,convertedCount:finalCount,statusCounts:finalStats,sourceHash:expected.hash,
        datedRecords:dated,originalEarliest:minExpiry,benchmarkEarliest:earliest.length?earliest[0].expiresAt:null,
        expiryShiftMs:safety.shiftMs,experimentHours:hours,sourceFields:fields,verifiedAt:new Date()
    };
    manifest.insertOne(report);
    print("=== CONVERSION VERIFIED (NOT YET PUBLISHED) ===");
    printjson(report);
    print("Schema-invalid documents: 0");
    print("Per-document _id/content verification: PASSED");
    print("Status distribution preservation: PASSED");
})();
