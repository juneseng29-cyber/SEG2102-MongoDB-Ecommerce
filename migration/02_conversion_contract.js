// Pure expression builders used by the converter and source-level tests.
(() => {
    const statusValues=["active","inactive","archived","expired"];
    function sourceFields(env) {
        const fields={name:env.SOURCE_NAME_FIELD||"name",category:env.SOURCE_CATEGORY_FIELD||"category",
            price:env.SOURCE_PRICE_FIELD||"price",stock:env.SOURCE_STOCK_FIELD||"stock"};
        const permitted=/^[A-Za-z_][A-Za-z0-9_]*$/;
        for (const [dest,src] of Object.entries(fields)) {
            if(!permitted.test(src)) throw new Error("Invalid source field name for "+dest);
            if(["_id","product_id","created_at","expires_at","status","sku","createdAt","expiresAt"].includes(src))
                throw new Error("Invalid source field mapping for "+dest);
        }
        if(new Set(Object.values(fields)).size!==4) throw new Error("Distinct source fields required for name/category/price/stock.");
        return fields;
    }
    function dateExpression(source) {
        return {$convert:{input:"$"+source,to:"date",onError:null,onNull:null}};
    }
    function validDateType(source,optional) {
        const type={$type:"$"+source};
        // Source date strings are accepted only with an explicit timezone; conversion validates the string itself.
        return {$cond:[
            {$eq:[type,"string"]},
            {$regexMatch:{input:"$"+source,regex:"^\\d{4}-\\d{2}-\\d{2}T.*(?:Z|[+-]\\d{2}:?\\d{2})$"}},
            {$in:[type,optional?["date","missing","null"]:["date"]]}
        ]};
    }
    function additions(fields,shiftMs) {
        const out={sku:{$toString:"$product_id"},createdAt:dateExpression("created_at"),
            expiresAt:{$cond:[
                {$in:[{$type:"$expires_at"},["null","missing"]]},
                "$$REMOVE",
                {$add:[dateExpression("expires_at"),shiftMs]}
            ]}};
        for(const [dest,src] of Object.entries(fields)) if(dest!==src) out[dest]="$"+src;
        return out;
    }
    function safetyShift(minExpiry,nowMs,hours,bufferHours=24) {
        if(!Number.isFinite(nowMs)||!Number.isFinite(hours)||hours<1||hours>8760||!Number.isFinite(bufferHours)||bufferHours<1)
            throw new Error("Invalid experiment duration.");
        const floorMs=nowMs+(hours+bufferHours)*3600000;
        if(minExpiry===null) return {shiftMs:0,floor:new Date(floorMs)};
        const minMs=minExpiry.getTime();
        if(!Number.isFinite(minMs)) throw new Error("Invalid earliest expiry.");
        const shiftMs=Math.max(0,floorMs-minMs);
        if(!Number.isSafeInteger(shiftMs)) throw new Error("Date shift exceeds safe integer range.");
        return {shiftMs,floor:new Date(floorMs)};
    }
    function statusCounts(rows) {
        const counts=Object.fromEntries(statusValues.map(k=>[k,0]));
        for(const row of rows) {
            if(!statusValues.includes(row._id)) throw new Error("Unexpected status.");
            counts[row._id]=Number(row.n);
        }
        return counts;
    }
    globalThis.SEG2102_CONVERSION={statusValues,sourceFields,dateExpression,validDateType,additions,safetyShift,statusCounts};
})();
