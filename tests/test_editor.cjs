const assert=require("node:assert/strict"),test=require("node:test"),fs=require("node:fs"),vm=require("node:vm");
const C=require("../extension/core.js"),fixture=require("./fixture.json");
const source=fs.readFileSync(require.resolve("../extension/auto.js"),"utf8");
const RAW="https://example.test/se/generic/gn_editor/1.0/editor_frame.php?classname=formeditor&oidrevisionform=rev_teste_001&idfield=5";
function makeCat(){
  const doc=structuredClone(fixture.export),m=doc.form.itemList;
  const geo=(x,y,w,h)=>({vlposx:x,vlposy:y,vlwidth:w,vlheight:h});
  Object.assign(m.g1,geo(0,0,300,200));Object.assign(m.g2,geo(400,0,300,200));
  Object.assign(m.f1,geo(10,20,100,20),{fgrequired:"1"});Object.assign(m.f2,geo(410,20,100,20),{fgrequired:"2"});
  return C.catalog(C.reconcile(C.normalizeExport(doc),C.normalizeDesigner(fixture.designer)));
}
function harness({url=RAW,reply=true,delay=false,catalog=makeCat(),confirm=true}={}){
  const listeners={},calls=[];let observe,resolvePending,notification;const prompts=[];
  class Textarea{
    constructor(value,name="txformula"){this.value=value;this.name=name;this.id=name;this.selectionStart=this.selectionEnd=value.length;}
    closest(){return null;}getClientRects(){return [1];}
    setRangeText(code,a,b){this.value=this.value.slice(0,a)+code+this.value.slice(b);this.selectionStart=this.selectionEnd=a+code.length;}
    dispatchEvent(e){this.fired=e.type;}
  }
  const el=new Textarea("// regra anterior\nhide"),others=[el];
  const doc={querySelectorAll:()=>others,documentElement:{},addEventListener:(k,f)=>listeners[k]=f};
  const w={location:{href:url},document:doc,addEventListener:(k,f)=>listeners[k]=f,confirm:msg=>{prompts.push(msg);return confirm},alert:msg=>prompts.push(msg)};w.parent=w;
  const env={SECore:C,document:doc,window:w,URL,HTMLTextAreaElement:Textarea,Event:class{constructor(t){this.type=t}},
    MutationObserver:class{constructor(f){observe=f;}observe(){}disconnect(){}},setTimeout:f=>{f();return 1;},clearTimeout(){},
    console:{info(){},warn(){}},
    chrome:{runtime:{onMessage:{addListener:f=>notification=f},sendMessage:m=>{calls.push(m);const r=reply?{ok:true,catalog,expiresAt:Date.now()+1200000}:{ok:false,error:"sem dados"};return delay?new Promise(resolve=>{resolvePending=()=>resolve(r)}):Promise.resolve(r);}}}};
  vm.createContext(env);vm.runInContext(source,env);
  const fire=(target,opts)=>{const e={target,key:"Tab",preventDefault(){this.prevented=true},stopImmediatePropagation(){},...opts};listeners.keydown(e);return e;};
  return {el,others,Textarea,calls,fire,prompts,refresh:()=>listeners.focusin(),modifyURL:u=>w.location.href=u,observe:()=>observe(),resolve:()=>resolvePending(),notify:()=>notification({type:"se-smart-refresh",revision:"rev_teste_001"})};
}
const tick=()=>new Promise(r=>setImmediate(r));
test("entrada no editor consulta cache, Tab expande",async()=>{
  const h=harness();assert.equal(h.calls.length,1);await tick();
  const e=h.fire(h.el);assert.ok(e.prevented);assert.match(h.el.value,/^\/\/ regra anterior\nx = ACAOITEMGRAFICO\('fdCadastro'/);assert.match(h.el.value,/fdAnalise/);assert.equal(h.el.fired,"input");
});
test("foco e mutações no mesmo evento não disparam requisições repetidas",async()=>{
  const h=harness();await tick();h.refresh();h.observe();h.refresh();assert.equal(h.calls.length,1);
});
test("mudança de regra da mesma revisão não consulta de novo",async()=>{
  const h=harness();await tick();h.modifyURL(RAW.replace("idfield=5","idfield=4"));h.observe();
  assert.equal(h.calls.length,1);
});
test("mudança de revisão consulta apenas cache local",async()=>{
  const h=harness();await tick();h.modifyURL(RAW.replace("rev_teste_001","rev_teste_002"));h.observe();
  assert.equal(h.calls.length,2);assert.equal(h.calls[1].revision,"rev_teste_002");
});
test("captura manual notifica editor para ler cache",async()=>{
  const h=harness();await tick();h.notify();await tick();
  assert.equal(h.calls.length,2);
});
test("fora do editor formado não coleta nem expande",()=>{
  const h=harness({url:"https://example.test/se/other.php?oidrevisionform=rev_teste_001"});assert.equal(h.calls.length,0);const old=h.el.value;h.fire(h.el);assert.equal(h.el.value,old);
});
test("dados pendentes ou erro preservam o comando",async()=>{
  let h=harness({delay:true});const old=h.el.value;h.fire(h.el);assert.equal(h.el.value,old);h.resolve();await tick();h.fire(h.el);assert.notEqual(h.el.value,old);
  h=harness({reply:false});await tick();h.fire(h.el);assert.equal(h.el.value,old);
});
test("não toca em textarea de descrição nem em alvo ambíguo",async()=>{
  const h=harness();await tick();const other=new h.Textarea("hide","descricao");h.others.push(other);h.fire(other);assert.equal(other.value,"hide");
  const otherFormula=new h.Textarea("hide","formula");h.others.push(otherFormula);const old=h.el.value;h.fire(h.el);assert.equal(h.el.value,old);
});

test("preEditor_tx, version-agnostic path, show and require expand in native textarea",async()=>{
  const h=harness({url:RAW.replace("1.0","2.0")});await tick();
  const e=new h.Textarea("    show","preEditor_tx"),other=new h.Textarea("descrição","descricao");h.others.splice(0,1,e,other);
  h.fire(e);
  assert.match(e.value,/^    fdCadastro = VALORCAMPO/);
  assert.match(e.value,/\n        x = ACAOITEMGRAFICO/);
  assert.match(e.value,/fdAnalise = VALORCAMPO/);
  assert.equal(other.value,"descrição");assert.equal(h.prompts.length,0);
  e.value="require fdCadastro";e.selectionStart=e.selectionEnd=e.value.length;h.fire(e);assert.match(e.value,/Exibir,Habilitar,Requerido,Recarregar/);
});
test("partial show requires confirmation; declining preserves command and accepting inserts only valid blocks",async()=>{
  const c=makeCat();c.groupFields=c.groupFields.filter(f=>!f.parents.includes("fdAnalise"));
  for(const confirm of [false,true]){
    const h=harness({catalog:c,confirm});await tick();
    h.el.value="show";h.el.selectionStart=h.el.selectionEnd=4;h.fire(h.el);
    assert.match(h.prompts[0],/fdAnalise/);
    if(confirm)assert.match(h.el.value,/fdCadastro = VALORCAMPO/);else assert.equal(h.el.value,"show");
  }
});
