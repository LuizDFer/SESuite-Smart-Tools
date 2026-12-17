const assert=require("node:assert/strict"),test=require("node:test"),fs=require("node:fs"),vm=require("node:vm");
const C=require("../extension/core.js"),fixture=require("./fixture.json");
const source=fs.readFileSync(require.resolve("../extension/auto.js"),"utf8");
const RAW="https://example.test/se/generic/gn_editor/1.0/editor_frame.php?classname=formeditor&oidrevisionform=rev_teste_001&idfield=5";
const makeCat=()=>C.catalog(C.reconcile(C.normalizeExport(fixture.export),C.normalizeDesigner(fixture.designer)));
function harness({url=RAW,reply=true,delay=false}={}){
  const listeners={},calls=[];let observe,resolvePending;
  class Textarea{
    constructor(value,name="txformula"){this.value=value;this.name=name;this.id=name;this.selectionStart=this.selectionEnd=value.length;}
    closest(){return null;}getClientRects(){return [1];}
    setRangeText(code,a,b){this.value=this.value.slice(0,a)+code+this.value.slice(b);this.selectionStart=this.selectionEnd=a+code.length;}
    dispatchEvent(e){this.fired=e.type;}
  }
  const el=new Textarea("// regra anterior\nhide"),others=[el];
  const doc={querySelectorAll:()=>others,documentElement:{},addEventListener:(k,f)=>listeners[k]=f};
  const w={location:{href:url},document:doc,addEventListener:(k,f)=>listeners[k]=f};w.parent=w;
  const env={SECore:C,document:doc,window:w,URL,HTMLTextAreaElement:Textarea,Event:class{constructor(t){this.type=t}},
    MutationObserver:class{constructor(f){observe=f;}observe(){}disconnect(){}},setTimeout:f=>{f();return 1;},clearTimeout(){},
    console:{info(){},warn(){}},
    chrome:{runtime:{sendMessage:m=>{calls.push(m);const r=reply?{ok:true,catalog:makeCat()}:{ok:false,error:"sem dados"};return delay?new Promise(resolve=>{resolvePending=()=>resolve(r)}):Promise.resolve(r);}}}};
  vm.createContext(env);vm.runInContext(source,env);
  const fire=(target,opts)=>{const e={target,key:"Tab",preventDefault(){this.prevented=true},stopImmediatePropagation(){},...opts};listeners.keydown(e);return e;};
  return {el,others,Textarea,calls,fire,refresh:()=>listeners.focusin(),modifyURL:u=>w.location.href=u,observe:()=>observe(),resolve:()=>resolvePending()};
}
const tick=()=>new Promise(r=>setImmediate(r));
test("entrada no editor dispara captura sem clique e Tab expande",async()=>{
  const h=harness();assert.equal(h.calls.length,1);await tick();
  const e=h.fire(h.el);assert.ok(e.prevented);assert.match(h.el.value,/^\/\/ regra anterior\nx = ACAOGRUPO\('fdCadastro'/);assert.match(h.el.value,/fdAnalise/);assert.equal(h.el.fired,"input");
});
test("foco e mutações no mesmo evento não disparam requisições repetidas",async()=>{
  const h=harness();await tick();h.refresh();h.observe();h.refresh();assert.equal(h.calls.length,1);
});
test("mudança de evento dispara nova coleta",async()=>{
  const h=harness();await tick();h.modifyURL(RAW.replace("idfield=5","idfield=4"));h.observe();assert.equal(h.calls.length,2);assert.doesNotMatch(h.calls[0].key,/\|4\|/);assert.match(h.calls[1].key,/\|4\|/);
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
