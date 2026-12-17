/* Content script isolado: sem popup, sem clique por regra, sem envio de texto da regra. */
(function(root){
  "use strict";
  if(root.SEAuto)return;
  const ID=/^[A-Za-z0-9_-]{1,128}$/;
  function context(){
    let w=window;
    for(let depth=0;depth<15;depth++){
      try{
        const u=new URL(w.location.href);
        if(/\/generic\/gn_editor\/1\.0\//i.test(u.pathname)&&
            u.searchParams.get("classname")==="formeditor"){
          const revision=u.searchParams.get("oidrevisionform")||"";
          if(ID.test(revision)){
            const event=[u.searchParams.get("idfield")||"",u.searchParams.get("cdformula")||"",u.searchParams.get("oidstructform")||"",u.searchParams.get("cdfield")||""].join("|");
            return {revision,key:revision+"|"+event};
          }
        }
        if(w===w.parent)break;w=w.parent;
      }catch{break;}
    }
    return null;
  }
  function eligible(el){
    if(!(el instanceof HTMLTextAreaElement)||el.disabled||el.readOnly||
       el.closest(".monaco-editor,.CodeMirror,.cm-editor,.ace_editor")||!el.getClientRects().length)return false;
    return true;
  }
  function target(el){
    if(!eligible(el))return false;
    const visible=[...document.querySelectorAll("textarea")].filter(eligible);
    const named=visible.filter(x=>/^(txformula|formula)$/i.test(x.id)||/^(txformula|formula)$/i.test(x.name));
    return named.length ? named.length===1&&el===named[0] : visible.length===1&&el===visible[0];
  }
  let state=null,serial=0,observing=false;
  function refresh(force=false){
    const ctx=context();
    if(!ctx){state=null;if(observing){observer.disconnect();observing=false;}return;}
    if(!observing){observer.observe(document.documentElement,{childList:true,subtree:true});observing=true;}
    if(state?.key===ctx.key && !force)return;
    const version=++serial;
    state={...ctx,cat:null,error:null,pending:true};
    chrome.runtime.sendMessage({type:"se-smart-metadata",revision:ctx.revision,key:ctx.key}).then(r=>{
      if(version!==serial||context()?.key!==ctx.key)return;
      state.pending=false;
      if(!r?.ok){state.error=r?.error||"Metadados indisponíveis";console.warn("[SESmart]",state.error);return;}
      if(r.catalog?.revision!==ctx.revision){state.error="Revisão divergente";return;}
      state.cat=r.catalog;console.info("[SESmart] metadados prontos",r.catalog.source,r.catalog.groups.length,"fieldsets",r.catalog.fields.length,"campos");
      if(r.catalog.warnings?.length)console.warn("[SESmart]",r.catalog.warnings);
    }).catch(e=>{if(version===serial){state.pending=false;state.error=e.message;console.warn("[SESmart]",e.message);}});
  }
  document.addEventListener("focusin",()=>refresh(),true);
  window.addEventListener("pageshow",()=>refresh(),true);
  window.addEventListener("popstate",()=>refresh(),true);
  // Só observa URL/revisão em mudanças estruturais, sem disparar export continuamente.
  let timer;
  const observer=new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(()=>refresh(),120);});
  document.addEventListener("keydown",e=>{
    if(e.defaultPrevented||e.isComposing||e.key!=="Tab"||e.ctrlKey||e.shiftKey||e.altKey||e.metaKey)return;
    const ctx=context(),el=e.target;
    if(!ctx||!target(el)||el.selectionStart!==el.selectionEnd)return;
    const start=el.selectionStart,left=el.value.lastIndexOf("\n",start-1)+1;
    const next=el.value.indexOf("\n",start),right=next<0?el.value.length:next;
    if(start!==right)return;
    const line=el.value.slice(left,right);
    const match=line.match(/^(\s*)((?:hide|show|disable|enable|value|filled|show-filled|load)(?:\s+[^\n]*)?)$/i);
    if(!match)return;
    // Comando explícito. Se não houver dados, preserva o texto e permite tentar de novo.
    e.preventDefault();e.stopImmediatePropagation();
    if(state?.key!==ctx.key){refresh();return;}
    if(!state.cat){
      console.warn("[SESmart]",state.pending?"Carregando metadados; tente Tab novamente.":state.error||"Sem metadados; reabra a regra.");
      return;
    }
    try{
      const code=root.SECore.generate(state.cat,match[2]).split("\n").map(x=>match[1]+x).join("\n");
      el.setRangeText(code,left,right,"end");
      el.dispatchEvent(new Event("input",{bubbles:true}));
    }catch(err){console.warn("[SESmart]",err.message);}
  },true);
  root.SEAuto={refresh};
  refresh(); // coleta imediatamente ao abrir um frame conhecido do editor
})(globalThis);
