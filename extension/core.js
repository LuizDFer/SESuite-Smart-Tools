(function (root) {
  "use strict";
  const TYPES = {
    "1": "list", "2": "checkbox", "3": "text", "6": "radio", "7": "fieldset",
    "10": "label", "13": "image", "14": "date", "15": "time", "16": "grid",
    "17": "textarea", "23": "button"
  };
  const clean = v => v == null ? "" : String(v).trim();
  const safe = v => /^[A-Za-z0-9_.-]{1,128}$/.test(v);
  const entries = v => v && typeof v === "object" ? Object.entries(v) : [];
  const unique = list => [...new Set(list)];
  const flag = value => clean(value)==="1" ? true : clean(value)==="2" ? false : null;
  function box(x) {
    const values = ["vlposx","vlposy","vlwidth","vlheight"].map(k=>clean(x[k]));
    const fallback = ["cafeX","cafeY","cafeWidth","cafeHeight"].map(k=>clean(x[k]));
    for (const parts of [values,fallback]) {
      if (parts.some(v=>!v)) continue;
      const [left,top,width,height] = parts.map(Number);
      if ([left,top,width,height].every(Number.isFinite) && width>0 && height>0)
        return {left,top,right:left+width,bottom:top+height,area:width*height};
    }
    return null;
  }
  function mapping(list,oidKey) {
    const map=new Map(),conflict=new Set();
    for(const [key,x] of entries(list)) {
      const oid=clean(x?.[oidKey]||key), name=clean(x?.idname);
      if(!safe(oid)||!safe(name))continue;
      if(map.has(oid)&&map.get(oid)!==name)conflict.add(oid);
      map.set(oid,name);
    }
    for(const oid of conflict)map.delete(oid);
    return map;
  }
  // Normalização
  function normalizeExport(doc) {
    const f = doc?.form;
    if (!f || !f.itemList || typeof f.itemList !== "object" || !f.formData)
      throw new Error("Export inválido: form/itemList/formData ausentes.");
    const revs = entries(f.formData).map(([,v])=>v);
    if (revs.length !== 1) throw new Error("Export precisa identificar uma única revisão.");
    const rev = revs[0];
    if (!rev?.oid) throw new Error("Revisão sem OID.");
    const cols = mapping(f.AttListData,"oidattrmodel");
    const refs = mapping(f.referenceList,"oid");
    const items = entries(f.itemList).map(([oid,x])=>({
      oid:clean(x.oid || oid), id:clean(x.idstruct), label:clean(x.nmlabel), type:clean(x.fgtype),
      column:cols.get(clean(x.oidattributemodel)) || "",
      reference:refs.get(clean(x.oidreference)) || "",
      attrOid:clean(x.oidattributemodel),refOid:clean(x.oidreference),
      refCol:cols.get(clean(x.oidattmodeltoview)) || "",viewOid:clean(x.oidattmodeltoview),
      required:flag(x.fgrequired),hidden:flag(x.fghidden),box:box(x)
    }));
    return {source:"export", revision:clean(rev.oid), entity:clean(f.oidentity),
      table:clean(f.entityList?.[f.oidentity]?.idname), items};
  }
  function normalizeDesigner(raw) {
    if (!raw || !Array.isArray(raw.items)) throw new Error("cafeItems indisponível.");
    return {source:"designer",revision:clean(raw.revision), entity:clean(raw.entity),
      table:"", items:raw.items.map(x=>({oid:clean(x.oid),id:clean(x.idstruct),
        label:clean(x.nmlabel || x.cafeName),type:clean(x.fgtype),
        column:"",reference:"",attrOid:clean(x.oidattributemodel),refOid:clean(x.oidreference),
        refCol:"",viewOid:clean(x.oidattmodeltoview),required:flag(x.fgrequired)??(typeof x.cafeRequired==="boolean"?x.cafeRequired:null),
        hidden:flag(x.fghidden)??(typeof x.cafeHidden==="boolean"?x.cafeHidden:null),box:box(x)}))};
  }
  function reconcile(a,b) {
    if (!a && !b) throw new Error("Nenhuma fonte disponível.");
    if (!a || !b) return {...(a||b), warnings:[a?"Sem conferência do designer.":"Designer sem tabela/colunas confirmadas; use IDs de grupos."]};
    if (!a.revision || !b.revision || a.revision !== b.revision) {
      return {...a, warnings:["Revisões não coincidem ou não identificadas; fontes não combinadas."]};
    }
    if (a.entity && b.entity && a.entity !== b.entity)
      return {...a, warnings:["Entidades não coincidem; fontes não combinadas."]};
    const warnings = [], used = new Set(), result = [];
    for (const x of b.items) {
      let candidates = x.oid ? a.items.filter(y=>y.oid===x.oid) : [];
      if (!candidates.length && x.id) candidates = a.items.filter(y=>y.id===x.id && y.type===x.type);
      const y = candidates.length===1 ? candidates[0] : null;
      if (y && !used.has(y)) {
        used.add(y);
        if (y.type !== x.type || (y.id && x.id && y.id !== x.id)) {
          warnings.push("Item divergente: "+(x.id||x.oid)); continue;
        }
        if ((y.attrOid && x.attrOid && x.attrOid !== y.attrOid) ||
            (y.refOid && x.refOid && x.refOid !== y.refOid) ||
            (y.viewOid && x.viewOid && x.viewOid !== y.viewOid)) {
          warnings.push("Atributo diverge: "+(x.id||x.oid));
          result.push({...x,column:"",reference:"",refCol:""}); continue;
        }
        result.push({...y,...x,id:x.id||y.id,label:x.label||y.label,
          column:y.column,reference:y.reference,refCol:y.refCol,
          attrOid:x.attrOid||y.attrOid,refOid:x.refOid||y.refOid,viewOid:x.viewOid||y.viewOid,
          required:x.required??y.required,hidden:x.hidden??y.hidden,box:x.box||y.box});
      } else {
        warnings.push("Item apenas no designer: "+(x.id||x.oid||"(sem ID)"));
        result.push(x);
      }
    }
    for (const y of a.items) if (!used.has(y)) {
      warnings.push("Item apenas no export salvo: "+(y.id||y.oid));
      result.push(y);
    }
    return {source:"cruzado",revision:a.revision,entity:a.entity,table:a.table,items:result,warnings};
  }
  // Associação espacial do designer clássico: menor quadro que contém o centro.
  const inside = (a,b) => a.left>=b.left && a.top>=b.top && a.right<=b.right && a.bottom<=b.bottom;
  function associate(item,panels) {
    const b=item.box;
    if(!b)return [];
    const x=(b.left+b.right)/2,y=(b.top+b.bottom)/2;
    const candidates=panels.filter(p=>p!==item&&p.box&&p.box.area>b.area&&
      (item.type==="7"?inside(b,p.box):x>=p.box.left&&x<=p.box.right&&y>=p.box.top&&y<=p.box.bottom))
      .sort((a,b)=>a.box.area-b.box.area);
    if(candidates.some((p,i)=>i>0&&(!inside(candidates[i-1].box,p.box)||candidates[i-1].box.area===p.box.area)))return [];
    return candidates.map(p=>p.id);
  }
  // Catálogo
  function catalog(meta) {
    const index = meta.items;
    const count = new Map();
    for (const x of index) if(x.id) count.set(x.id,(count.get(x.id)||0)+1);
    const group = index.filter(x=>x.type==="7" && safe(x.id) && count.get(x.id)===1);
    const panels = index.filter(x=>x.type==="7");
    const buttons = index.filter(x=>x.type==="23" && safe(x.id) && count.get(x.id)===1);
    const fields = new Map(),bindings=[];
    for (const x of index) {
      if (["7","10","13","16","23"].includes(x.type)) continue;
      const key = x.column || x.reference;
      if(safe(key)) {
        const item={...x,key,parents:associate(x,panels).filter(id=>group.some(g=>g.id===id))};
        bindings.push(item);
        const existing = fields.get(key);
        if (!existing) fields.set(key,item);
        else if(existing.type!==x.type || (x.attrOid && existing.attrOid && x.attrOid!==existing.attrOid) ||
          (x.refOid && existing.refOid && x.refOid!==existing.refOid))
          fields.set(key,{...existing,ambiguous:true});
        else fields.set(key,{...existing,parents:unique([...existing.parents,...item.parents]),
          required:existing.required===true||item.required===true?true:existing.required??item.required,
          hidden:existing.hidden===true&&item.hidden===true});
      }
    }
    const warnings=[...(meta.warnings||[])];
    for(const x of index) if(x.type==="7" && (!safe(x.id)||count.get(x.id)!==1))
      warnings.push("Fieldset sem ID válido/único: "+(x.label||x.oid));
    return {source:meta.source,revision:meta.revision,table:meta.table,
      groups:group,buttons,fields:[...fields.values()].filter(x=>!x.ambiguous),
      groupFields:bindings.filter(x=>!fields.get(x.key)?.ambiguous),warnings};
  }
  const quote = s => {
    if (!safe(s)) throw new Error("Identificador inválido: "+s);
    return "'"+s+"'";
  };
  const readValue = (cat,f) => {
    if(f.type==="1" && safe(f.reference) && safe(f.refCol))
      return "VALORLISTA("+[cat.table,f.reference,f.refCol].map(quote).join(";")+")";
    if(["3","14","15","17"].includes(f.type) && safe(f.column) && !f.refOid)
      return "VALORCAMPO("+[cat.table,f.column].map(quote).join(";")+")";
    return "";
  };
  function candidates(cat,id) {
    if(!safe(cat.table))return [];
    const valid=(cat.groupFields||cat.fields).filter(f=>f.hidden!==true&&f.parents?.includes(id)&&readValue(cat,f));
    const rank=f=>(f.parents[0]===id?0:20)-(/executor|solicitante|data|hora/i.test(f.label+" "+f.key)?5:0);
    valid.sort((a,b)=>rank(a)-rank(b)||a.key.localeCompare(b.key));
    const scalar=valid.filter(f=>f.type!=="1"),lists=valid.filter(f=>f.type==="1");
    const required=scalar.find(f=>f.required===true)||lists.find(f=>f.required===true);
    return required?[required]:[...new Map((scalar.length?scalar:lists).map(f=>[readValue(cat,f),f])).values()].slice(0,5);
  }
  function block(id,fs,cat,action,used) {
    const base=/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)?id:"se_"+id.replace(/[^A-Za-z0-9_]/g,"_");
    const lines=[],variables=[];
    for(const f of fs){
      const expr=readValue(cat,f);
      if(!expr)throw Error("Campo sem leitura confirmada: "+f.key);
      let name=base,n=2;
      while(used.has(name.toLowerCase()))name=base+"_"+n++;
      used.add(name.toLowerCase());variables.push(name);lines.push(name+" = "+expr);
    }
    const condition=variables.map(name=>name+" <> ''").join(" OU ");
    return [...lines,"SE("+condition+")","    "+action,"FIM"].join("\n");
  }
  // Regras
  function plan(cat, raw, selected) {
    const tokens = raw.trim().split(/\s+/);
    const command = tokens.shift()?.toLowerCase();
    if (!cat || !Array.isArray(cat.groups)) throw new Error("Capture os metadados primeiro.");
    const field = k => {
      const f=cat.fields.find(x=>x.key===k);
      if(!f) throw new Error("Campo/relacionamento não confirmado: "+k);
      return f;
    };
    const group = k => {
      if(!cat.groups.some(g=>g.id===k)) throw new Error("Fieldset não confirmado: "+k);
      return k;
    };
    function groupLine(id, action) {
      const ops = {
        hide: "Desabilitar,Não requerido,Ocultar,Recarregar",
        show: "Desabilitar,Não requerido,Exibir,Recarregar",
        disable: "Desabilitar,Não requerido,Exibir,Recarregar",
        enable: "Exibir,Habilitar,Recarregar",
        require: "Exibir,Habilitar,Requerido,Recarregar"
      };
      const graphic = {
        hide: "Ocultar,Desabilitar",
        show: "Exibir,Desabilitar",
        disable: "Exibir,Desabilitar",
        enable: "Exibir,Habilitar",
        require: "Exibir,Habilitar"
      };
      const item = `ACAOITEMGRAFICO(${quote(id)};'${graphic[action]}';'')`;
      const groupAction = `ACAOGRUPO(${quote(id)};'${ops[action]}';'')`;
      return `x = ${item} E ${groupAction}`;
    }
    function fieldLine(col, action) {
      quote(col);
      const args = Array(9).fill("");
      const positions = {hide: [1, 3, 5], show: [4], disable: [1], enable: [0,4,7], require: [0,2,4,7]};
      for (const position of positions[action]) args[position] = col;
      return `x = ACAO(${args.map(x => "'" + x + "'").join(";")})`;
    }
    if (["hide", "show", "disable", "enable", "require"].includes(command)) {
      const targets = unique(tokens.length ? tokens : selected ?? cat.groups.map(g => g.id));
      if (!targets.length) throw new Error("Selecione ao menos um fieldset.");
      if(command==="show"){
        const missing=[],fallback=[],lines=[],used=new Set();
        // Reserve IDs of the other fieldsets so fallback variables cannot collide.
        for(const t of targets){
          if(t.startsWith("campo:")){lines.push(fieldLine(field(t.slice(6)).key,command));continue;}
          const id=group(t),fs=candidates(cat,id);
          if(!fs.length){missing.push(id);continue;}
          if(fs[0].required!==true)fallback.push(id);
          const reserved=new Set(cat.groups.filter(g=>g.id!==id).map(g=>g.id.toLowerCase()));
          const local=new Set([...used,...reserved]);
          lines.push(block(id,fs,cat,groupLine(id,"show"),local));
          for(const key of local)if(!reserved.has(key))used.add(key);
        }
        if(!lines.length)throw Error("Sem campos associados com tabela/coluna confirmadas: "+missing.join(", ")+". Verifique a captura.");
        return {code:lines.join("\n\n"),missing,fallback};
      }
      return targets.map(t => t.startsWith("campo:")
        ? fieldLine(field(t.slice(6)).key, command)
        : groupLine(group(t), command)).join("\n");
    }
    if(command==="value") {
      if(tokens.length!==1)throw new Error("Use: value <coluna>");
      const f=field(tokens[0]);
      const expression=readValue(cat,f);
      if(!expression)throw Error("Campo sem leitura confirmada: "+f.key);
      return "seValor = "+expression;
    }
    if(command==="filled" || command==="show-filled") {
      if(tokens.length<2)throw new Error("Use: filled <fieldset> <coluna> [coluna ...]. Associação precisa ser revisada.");
      const id=group(tokens.shift());
      const fs=unique(tokens).map(field);
      return block(id,fs,cat,groupLine(id,"show"),new Set());
    }
    if(command==="load") {
      if(tokens.length)throw new Error("Use: load");
      const ids=["btnOcultar","btnExibirPreenchidos","btnDesabilitar"];
      for (const id of ids) if(!cat.buttons.some(b=>b.id===id))throw new Error("Botão não encontrado: "+id);
      return ["x = EXECUTESCRIPT('btnOcultar';'Clique')","x = EXECUTESCRIPT('btnExibirPreenchidos';'Clique')",
        "seAtividade = ATIVIDADE('Identificador')","SE(seAtividade = '')",
        "    x = EXECUTESCRIPT('btnDesabilitar';'Clique')","FIM"].join("\n");
    }
    throw new Error("Comando não reconhecido.");
  }
  function generate(cat,raw,selected) {
    const result=plan(cat,raw,selected);
    if(typeof result==="string")return result;
    if(result.missing.length)throw Error("Fieldsets sem leitura confirmada: "+result.missing.join(", "));
    return result.code;
  }
  // Leitura do export
  async function decodeSeform(buffer) {
    const bytes=new Uint8Array(buffer), dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const limit=32*1024*1024;
    if(bytes.length<22||bytes.length>limit)throw new Error("Arquivo ZIP vazio ou maior que 32 MiB.");
    let end=-1;
    for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)
      if(dv.getUint32(i,true)===0x06054b50 && i+22+dv.getUint16(i+20,true)===bytes.length){end=i;break;}
    if(end<0||dv.getUint16(end+4,true)||dv.getUint16(end+6,true)||dv.getUint16(end+8,true)!==1||dv.getUint16(end+10,true)!==1)
      throw new Error("ZIP deve conter um único arquivo e não usar múltiplos discos.");
    const cd=dv.getUint32(end+16,true), cdSize=dv.getUint32(end+12,true);
    if(cd+cdSize!==end||cd+46>end||dv.getUint32(cd,true)!==0x02014b50)throw new Error("Diretório ZIP inválido.");
    const flags=dv.getUint16(cd+8,true), method=dv.getUint16(cd+10,true);
    const size=dv.getUint32(cd+20,true), plain=dv.getUint32(cd+24,true), local=dv.getUint32(cd+42,true);
    if((flags&1)||plain>limit||size>limit||![0,8].includes(method))throw new Error("ZIP criptografado, grande ou compressão não suportada.");
    if(local+30>cd||dv.getUint32(local,true)!==0x04034b50)throw new Error("Cabeçalho ZIP inválido.");
    const start=local+30+dv.getUint16(local+26,true)+dv.getUint16(local+28,true);
    if(start+size>cd)throw new Error("Dados ZIP truncados.");
    let raw=bytes.slice(start,start+size);
    if(method===8) {
      const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      const chunks=[];let total=0;
      try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>limit||total>plain)throw new Error("Limite de descompressão excedido.");chunks.push(value);}}
      finally{await reader.cancel().catch(()=>{});}
      raw=new Uint8Array(total);let offset=0;for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.length;}
    }
    if(raw.length!==plain)throw new Error("Tamanho ZIP divergente.");
    const encoded=new TextDecoder("utf-8",{fatal:true}).decode(raw).trim();
    const decoded=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(decoded));
  }
  const core={normalizeExport,normalizeDesigner,reconcile,catalog,generate,plan,decodeSeform,TYPES};
  root.SECore=core;
  if(typeof module!=="undefined")module.exports=core;
})(globalThis);
