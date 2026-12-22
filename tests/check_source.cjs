// Local Node.js contract test. This is a MOCK, not a live MongoDB benchmark.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const {execFileSync}=require("node:child_process");
const root=path.resolve(__dirname,"..");
for(const folder of ["database","benchmarks","tests","migration"]) {
    for(const f of fs.readdirSync(path.join(root,folder)).filter(f=>f.endsWith(".js"))) {
        const full=path.join(root,folder,f);
        execFileSync(process.execPath,["--check",full]);
    }
}
const docs=Array.from({length:100},(_,i)=>({sku:"P"+i}));
const state={indexes:[{name:"_id_",key:{_id:1}}],options:{},unsafe:0,mutations:0};
const col={
    getName:()=>"mock",
    countDocuments:(q)=>q.$nor?0:q.expiresAt?state.unsafe:docs.length,
    getIndexes:()=>state.indexes,
    dropIndexes:()=>{state.indexes=[{name:"_id_",key:{_id:1}}];state.mutations++;return {ok:1};},
    createIndex:(key,options)=>{state.indexes.push({key,...options});state.mutations++;return options.name;}
};
const db={
    getSiblingDB:(name)=>{assert.equal(name,"ecommerce_benchmark");return database;}
};
const database={
    runCommand:(q)=>{assert.equal(q.collMod,"mock");state.options={validator:q.validator,validationLevel:q.validationLevel,validationAction:q.validationAction};state.mutations++;return {ok:1};},
    getCollectionInfos:()=>[{options:state.options}]
};
const context=vm.createContext({db,process:{env:{}},print:()=>{},printjson:()=>{},EJSON:{stringify:JSON.stringify}});
vm.runInContext(fs.readFileSync(path.join(root,"database/00_common.js"),"utf8"),context);
const s=context.SEG2102;
const original=JSON.stringify(docs);
const expected={
    C1:[1,false,false],
    C2:[2,false,false],
    C3:[2,false,false],
    C4:[3,true,false],
    C5:[3,true,true]
};
for(const [name,[indexes,ttl,validation]] of Object.entries(expected)){
    const result=s.configure(col,name);
    assert.equal(state.indexes.length,indexes);
    assert.equal(state.indexes.some(i=>i.name==="ttl_index"),ttl);
    assert.equal(s.validationEnabled(col),validation);
    assert.equal(result.before,100);assert.equal(result.after,100);
    assert.equal(JSON.stringify(docs),original);
}
assert.deepEqual(Array.from(s.schema.properties.status.enum),["active","inactive","archived","expired"]);
assert.equal(s.configs.C2.compound,"baseline_index");
assert.equal(s.configs.C3.compound,"partial_index");
assert.deepEqual(Array.from(s.schema.required),["sku","name","category","price","stock","status","createdAt"]);
const mutations=state.mutations;
state.unsafe=1;
assert.throws(()=>s.configure(col,"C4"),/Unsafe expiration/);
assert.equal(state.mutations,mutations);
console.log("PASS: JavaScript syntax, C1-C5 mock configuration contract, simulated count preservation, unsafe-expiry rejection before mutation.");
console.log("Mock only. Actual MongoDB execution and screenshots are still required.");
// Pure migration contract unit tests; no live MongoDB or Docker.
vm.runInContext(fs.readFileSync(path.join(root,"migration/02_conversion_contract.js"),"utf8"),context);
const m=context.SEG2102_CONVERSION;
assert.equal(m.sourceFields({}).stock,"stock");
assert.equal(m.sourceFields({SOURCE_NAME_FIELD:"product_name"}).name,"product_name");
assert.throws(()=>m.sourceFields({SOURCE_NAME_FIELD:"$unsafe"}),/Invalid/);
assert.throws(()=>m.sourceFields({SOURCE_NAME_FIELD:"stock"}),/Distinct/);
const now=Date.UTC(2026,11,18);
const expiry=new Date(now-86400000);
const shift=m.safetyShift(expiry,now,720);
assert.equal(shift.shiftMs, (720+24+24)*3600000);
assert.equal(shift.floor.getTime(),now+(720+24)*3600000);
assert.equal(m.safetyShift(new Date(now+1000*3600000),now,720).shiftMs,0);
assert.equal(m.safetyShift(null,now,720).shiftMs,0);
assert.throws(()=>m.safetyShift(expiry,now,0),/Invalid/);
const expression=m.additions(m.sourceFields({SOURCE_NAME_FIELD:"product_name"}),shift.shiftMs);
assert.equal(expression.sku.$toString,"$product_id");
assert.equal(expression.createdAt.$convert.input,"$created_at");
assert.equal(expression.expiresAt.$cond[1],"$$REMOVE");
assert.equal(expression.name,"$product_name");
assert.equal(Object.hasOwn(expression,"status"),false);
assert.equal(Object.hasOwn(expression,"_id"),false);
assert.equal(Object.hasOwn(expression,"expires_at"),false);
assert.equal(m.statusCounts([{_id:"expired",n:5}]).expired,5);
assert.throws(()=>m.statusCounts([{_id:"unknown",n:1}]),/Unexpected/);
console.log("PASS: four-status schema, alias mapping, common TTL shift, null/missing expiration behavior, status/source field preservation contract.");
