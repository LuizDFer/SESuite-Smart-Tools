const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const C=require("../extension/core.js");
const data=fs.readFileSync(require.resolve("./fixture.json"));
const zip=fs.readFileSync(require.resolve("./fixture.seform")).toString("base64");
const {designer}=JSON.parse(data);
function harness({allow=true,bad=false,noEntity=false}={}){
  const registered=[],calls=[],events={};
  const env={SECore:C,importScripts(){},console:{warn(){}},URL,Date,Uint8Array,atob,Map,Number,
    chrome:{
      action:{onClicked:{addListener:f=>events.click=f},setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{}},
      permissions:{request:async p=>{calls.push(["permission",p]);return allow;},contains:async()=>allow,onRemoved:{addListener:f=>events.removed=f}},
      scripting:{getRegisteredContentScripts:async({ids}={})=>registered.filter(x=>!ids||ids.includes(x.id)),registerContentScripts:async list=>registered.push(...list),updateContentScripts:async()=>{},unregisterContentScripts:async()=>{},executeScript:async o=>{
        calls.push(["execute",o]);return o.func?[{result:noEntity?{designer,entity:"",encoded:"",error:"OID ausente"}:{designer,entity:bad?"outra_entidade":"ent_teste_001",encoded:zip,error:""}}]:[];}},
      runtime:{onMessage:{addListener:f=>events.message=f}}
    }};
  vm.createContext(env);vm.runInContext(fs.readFileSync(require.resolve("../extension/background.js"),"utf8"),env);
  const tab={id:1,url:"https://intranet.example/se/"};
  const sender={tab,frameId:2,url:"https://intranet.example/se/generic/gn_editor/1.0/editor_frame.php"};
  const request=(key="rev_teste_001|5")=>new Promise(resolve=>events.message({type:"se-smart-metadata",revision:"rev_teste_001",key},sender,resolve));
  return {calls,registered,events,request,tab};
}
const tick=()=>new Promise(r=>setImmediate(r));
test("ação solicita somente origem atual e registra scripts persistentes sem popup",async()=>{
  const h=harness();h.events.click(h.tab);await tick();await tick();
  assert.deepEqual(Array.from(h.calls[0][1].origins),["https://intranet.example/*"]);assert.equal(h.registered.length,1);assert.ok(h.registered[0].persistAcrossSessions);assert.ok(h.registered[0].allFrames);
});
test("sem autorização, captura negada",async()=>{
  const h=harness({allow:false});h.events.click(h.tab);await tick();assert.equal(h.registered.length,0);assert.equal((await h.request()).ok,false);
});
test("mesmo evento coalesce requisições; outro evento refaz captura",async()=>{
  const h=harness();h.events.click(h.tab);await tick();await tick();
  const [a,b]=await Promise.all([h.request(),h.request()]);assert.ok(a.ok);assert.ok(b.ok);assert.equal(a.catalog.fields.length,3);
  assert.equal(h.calls.filter(x=>x[0]==="execute"&&x[1].func).length,1);
  assert.ok((await h.request("rev_teste_001|4")).ok);
  assert.equal(h.calls.filter(x=>x[0]==="execute"&&x[1].func).length,2);
});
test("export divergente e ausência de OID não inventam colunas",async()=>{
  for(const params of [{bad:true},{noEntity:true}]){
    const h=harness(params);h.events.click(h.tab);await tick();await tick();const r=await h.request();assert.ok(r.ok);assert.equal(r.catalog.fields.length,0);assert.equal(r.catalog.groups.length,2);
  }
});
