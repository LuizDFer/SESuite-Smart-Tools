/* Ativação por domínio uma única vez. Serviço de aquisição somente leitura. */
importScripts("core.js");
const ID=/^[A-Za-z0-9_-]{1,128}$/;
const registryId=host=>"sesmart-"+host.replace(/[^A-Za-z0-9_-]/g,"_")+"-"+[...host].reduce((h,c)=>(Math.imul(h,31)+c.charCodeAt(0))>>>0,0).toString(16);
const inflight=new Map(),recent=new Map();
chrome.action.onClicked.addListener(tab=>{
  try{
    const url=new URL(tab.url);
    if(url.protocol!=="https:"||!tab.id)throw new Error("Abra o domínio HTTPS autorizado.");
    const pattern="https://"+url.hostname+"/*",id=registryId(url.hostname);
    // Requer gesto explícito; nenhuma origem é concedida apenas pela instalação.
    chrome.permissions.request({origins:[pattern]}).then(async granted=>{
      if(!granted){await badge(tab.id,"OFF","#555555");return;}
      const config={id,matches:[pattern],js:["core.js","auto.js"],allFrames:true,runAt:"document_idle",persistAcrossSessions:true};
      const existing=await chrome.scripting.getRegisteredContentScripts({ids:[id]});
      if(existing.length)await chrome.scripting.updateContentScripts([config]);
      else await chrome.scripting.registerContentScripts([config]);
      // Ativação também na aba já aberta. Navegações seguintes são automáticas.
      await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},files:["core.js","auto.js"]});
      await badge(tab.id,"ON","#25834a");
    }).catch(e=>{console.warn("[SESmart]",e.message);badge(tab.id,"ERR","#a42945");});
  }catch(e){console.warn("[SESmart]",e.message);}
});
chrome.permissions.onRemoved.addListener(async p=>{
  const removed=new Set(p.origins||[]);
  const scripts=await chrome.scripting.getRegisteredContentScripts();
  const ids=scripts.filter(x=>x.id.startsWith("sesmart-")&&x.matches?.some(m=>removed.has(m))).map(x=>x.id);
  if(ids.length)await chrome.scripting.unregisterContentScripts({ids});
  recent.clear();
});
async function badge(tabId,text,color){
  await chrome.action.setBadgeText({tabId,text}).catch(()=>{});
  await chrome.action.setBadgeBackgroundColor({tabId,color}).catch(()=>{});
}

// Executada no MAIN do frame autorizado. Nenhum corpo de regra ou valor dos campos é retornado.
async function acquire(revision){
  const valid=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
  const origin=location.origin, visited=new Set(),queue=[], candidates=new Set(),designers=[];
  const keys=["oid","idstruct","nmlabel","cafeName","fgtype","oidattributemodel","oidreference"];
  const add=w=>{if(w&&!visited.has(w)&&queue.length<100)queue.push(w);};
  function revOf(w){
    try{
      for(let i=0;i<15;i++){
        if(w.location.origin!==origin)return "";
        const u=new URL(w.location.href),x=u.searchParams.get("oidrevisionform")||
          w.document.querySelector('input[name="oidrevisionform"]')?.value||"";
        if(valid(x))return x;
        if(w===w.parent)break;
        w=w.parent;
      }
    }catch{}
    return "";
  }
  function discover(w){
    if(w.location.origin!==origin||revOf(w)!==revision)return;
    const u=new URL(w.location.href);
    for(const name of ["oidentity","oidentityform"]){
      const facts=[u.searchParams.get(name),w.document.querySelector('input[name="'+name+'"]')?.value,w[name]];
      for(const v of facts)if(valid(v))candidates.add(v);
    }
    let list=w===window&&typeof cafeItems!=="undefined"?cafeItems:w.cafeItems;
    if(Array.isArray(list)){
      const items=list.filter(x=>x?.cafeClass==="cafeItem").map(x=>Object.fromEntries(keys.map(k=>[k,typeof x[k]==="string"||typeof x[k]==="number"?String(x[k]):""])));
      if(items.length)designers.push(items);
    }
  }
  add(window);
  try{add(window.top);add(window.opener);}catch{}
  while(queue.length&&visited.size<100){
    const w=queue.shift();if(visited.has(w))continue;visited.add(w);
    try{
      if(w.location.origin!==origin)continue;
      discover(w);
      // FO005 lista a revisão e entidade lado a lado no valor da linha.
      // Só use a linha cujo primeiro componente é exatamente a revisão aberta.
      if(/gn_defaultframe|form_frame/i.test(w.location.pathname+"?"+w.location.search)){
        for(const tr of w.document.querySelectorAll("tr[value]")){const [rv,en]=(tr.getAttribute("value")||"").split(";");if(rv===revision&&valid(en))candidates.add(en);}
      }
      add(w.parent);add(w.opener);
      for(let i=0;i<Math.min(w.frames.length,50);i++)add(w.frames[i]);
    }catch{}
  }
  // A página clássica de dados é conhecida no MCP. A presença do OID da entidade nela
  // não é garantida: extrai somente parâmetros/inputs explícitos, nunca executa seu HTML.
  if(candidates.size===0){
    try{
      const u=new URL("/se/form/efms_form_ribbon/form_main_frame.php",origin);
      u.search=new URLSearchParams({action:"2",oidrevisionform:revision,fgresponsiveform:"0",cdprod:"49"});
      const r=await fetch(u,{credentials:"same-origin",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
      if(r.ok){
        const html=await r.text();
        if(html.length<4*1024*1024){
          const template=document.createElement("template");template.innerHTML=html;const doc=template.content;
          for(const name of ["oidentity","oidentityform"]){
            for(const el of doc.querySelectorAll('input[name="'+name+'"]'))if(valid(el.value))candidates.add(el.value);
            for(const el of doc.querySelectorAll("[src],[href],[action]")){
              const raw=el.getAttribute("src")||el.getAttribute("href")||el.getAttribute("action");
              try{const x=new URL(raw,u);if(x.origin===origin){const v=x.searchParams.get(name),rv=x.searchParams.get("oidrevisionform");if(valid(v)&&rv===revision)candidates.add(v);}}catch{}
            }
          }
        }
      }
    }catch{}
  }
  if(candidates.size>1)throw new Error("Entidades divergentes para a revisão; captura cancelada.");
  const entity=[...candidates][0]||"";
  let designer=designers.length===1?{revision,entity,items:designers[0]}:null,encoded="",error="";
  if(entity){
    try{
      const u=new URL("/se/form/efms_export/export_form.php",origin);
      const r=await fetch(u,{method:"POST",body:new URLSearchParams({oidrevisionform:revision,oidentity:entity}),
        credentials:"same-origin",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(30000)});
      if(!r.ok)throw new Error("Export HTTP "+r.status);
      const reader=r.body.getReader();let total=0;const chunks=[];
      try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>32*1024*1024)throw new Error("Export excede 32 MiB");chunks.push(value);}}
      finally{await reader.cancel().catch(()=>{});}
      const bytes=new Uint8Array(total);let offset=0;
      for(const v of chunks){bytes.set(v,offset);offset+=v.length;}
      const parts=[];for(let i=0;i<bytes.length;i+=8192)parts.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
      encoded=btoa(parts.join(""));
    }catch(e){error=e.message;}
  } else error="OID da entidade não descoberto automaticamente.";
  if(designers.length>1)error+=(error?" ":"")+"Mais de um designer; cafeItems não combinado.";
  return {entity,designer,encoded,error};
}
async function getCatalog(msg,sender){
  const tab=sender.tab,frameId=sender.frameId;
  if(!tab?.id||!Number.isInteger(frameId)||!ID.test(msg.revision)||typeof msg.key!=="string"||!msg.key.startsWith(msg.revision+"|")||msg.key.length>1024)throw new Error("Contexto inválido.");
  const u=new URL(sender.url);
  if(u.protocol!=="https:")throw new Error("Origem não autorizada.");
  const permission="https://"+u.hostname+"/*";
  if(!(await chrome.permissions.contains({origins:[permission]})))throw new Error("Autorize o domínio uma vez pelo ícone da extensão.");
  const registered=await chrome.scripting.getRegisteredContentScripts({ids:[registryId(u.hostname)]});
  if(!registered.length)throw new Error("Domínio ainda não ativado.");
  const key=tab.id+"|"+u.origin+"|"+msg.key;
  const now=Date.now();
  for(const [k,v] of recent)if(now-v.at>2000)recent.delete(k);
  // Coalesce frames que abrem juntos; novo editor depois de 2s faz nova consulta.
  if(recent.has(key))return recent.get(key).catalog;
  if(inflight.has(key))return inflight.get(key);
  const job=(async()=>{
    const result=await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[frameId]},world:"MAIN",func:acquire,args:[msg.revision]});
    const data=result[0]?.result;
    if(!data)throw new Error("Captura não retornada.");
    let a=null,b=null;const warnings=[data.error].filter(Boolean);
    if(data.encoded){
      try{
        const bytes=Uint8Array.from(atob(data.encoded),c=>c.charCodeAt(0));
        a=SECore.normalizeExport(await SECore.decodeSeform(bytes.buffer));
        if(a.revision!==msg.revision||a.entity!==data.entity)throw new Error("Export não corresponde ao contexto.");
      }catch(e){a=null;warnings.push(e.message);}
    }
    if(data.designer)b=SECore.normalizeDesigner(data.designer);
    if(!a&&!b)throw new Error(warnings.join(" ")||"Nenhuma fonte estrutural encontrada.");
    const cat=SECore.catalog(SECore.reconcile(a,b));
    cat.warnings.push(...warnings);
    if(cat.revision!==msg.revision)throw new Error("Catálogo de outra revisão.");
    if(!(await chrome.permissions.contains({origins:[permission]})))throw new Error("Permissão revogada.");
    recent.set(key,{at:Date.now(),catalog:cat});
    await badge(tab.id,cat.fields.length?"OK":"PAR","#25834a");
    return cat;
  })();
  inflight.set(key,job);
  try{return await job;}finally{inflight.delete(key);}
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(msg?.type!=="se-smart-metadata")return;
  getCatalog(msg,sender).then(catalog=>reply({ok:true,catalog}),async e=>{
    if(sender.tab?.id)await badge(sender.tab.id,"ERR","#a42945");
    reply({ok:false,error:e.message});
  });
  return true;
});
