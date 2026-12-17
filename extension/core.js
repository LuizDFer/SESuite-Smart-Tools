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
  // Normalização
  function normalizeExport(doc) {
    const f = doc?.form;
    if (!f || !f.itemList || typeof f.itemList !== "object" || !f.formData)
      throw new Error("Export inválido: form/itemList/formData ausentes.");
    const revs = entries(f.formData).map(([,v])=>v);
    if (revs.length !== 1) throw new Error("Export precisa identificar uma única revisão.");
    const rev = revs[0];
    if (!rev?.oid) throw new Error("Revisão sem OID.");
    const cols = new Map(entries(f.AttListData).filter(([,x])=>x.oidattrmodel).map(([,x])=>[clean(x.oidattrmodel),clean(x.idname)]));
    const refs = new Map(entries(f.referenceList).filter(([,x])=>x.oid).map(([,x])=>[clean(x.oid),clean(x.idname)]));
    const items = entries(f.itemList).map(([oid,x])=>({
      oid:clean(x.oid || oid), id:clean(x.idstruct), label:clean(x.nmlabel), type:clean(x.fgtype),
      column:cols.get(clean(x.oidattributemodel)) || "",
      reference:refs.get(clean(x.oidreference)) || "",
      attrOid:clean(x.oidattributemodel),refOid:clean(x.oidreference)
    }));
    return {source:"export", revision:clean(rev.oid), entity:clean(f.oidentity),
      table:clean(f.entityList?.[f.oidentity]?.idname), items};
  }
  function normalizeDesigner(raw) {
    if (!raw || !Array.isArray(raw.items)) throw new Error("cafeItems indisponível.");
    return {source:"designer",revision:clean(raw.revision), entity:clean(raw.entity),
      table:"", items:raw.items.map(x=>({oid:clean(x.oid),id:clean(x.idstruct),
        label:clean(x.nmlabel || x.cafeName),type:clean(x.fgtype),
        column:"",reference:"",attrOid:clean(x.oidattributemodel),refOid:clean(x.oidreference)}))};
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
        if ((y.attrOid && x.attrOid !== y.attrOid) || (y.refOid && x.refOid !== y.refOid)) {
          warnings.push("Atributo diverge: "+(x.id||x.oid));
          result.push({...x,column:"",reference:""}); continue;
        }
        result.push({...y,...x,column:y.column,reference:y.reference});
      } else {
        warnings.push("Item apenas no designer: "+(x.id||x.oid||"(sem ID)"));
        result.push(x);
      }
    }
    for (const y of a.items) if (!used.has(y))
      warnings.push("Item apenas no export (não incluído): "+(y.id||y.oid));
    return {source:"cruzado",revision:a.revision,entity:a.entity,table:a.table,items:result,warnings};
  }
  // Catálogo
  function catalog(meta) {
    const index = meta.items;
    const count = new Map();
    for (const x of index) if(x.id) count.set(x.id,(count.get(x.id)||0)+1);
    const group = index.filter(x=>x.type==="7" && safe(x.id) && count.get(x.id)===1);
    const buttons = index.filter(x=>x.type==="23" && safe(x.id) && count.get(x.id)===1);
    const fields = new Map();
    for (const x of index) {
      if (["7","10","13","16","23"].includes(x.type)) continue;
      const key = x.column || x.reference;
      if(safe(key)) {
        const existing = fields.get(key);
        if (!existing) fields.set(key,{...x,key});
        else if(existing.type!==x.type || (x.attrOid && existing.attrOid && x.attrOid!==existing.attrOid))
          fields.set(key,{...existing,ambiguous:true});
      }
    }
    const warnings=[...(meta.warnings||[])];
    for(const x of index) if(x.type==="7" && (!safe(x.id)||count.get(x.id)!==1))
      warnings.push("Fieldset sem ID válido/único: "+(x.label||x.oid));
    return {source:meta.source,revision:meta.revision,table:meta.table,
      groups:group,buttons,fields:[...fields.values()].filter(x=>!x.ambiguous),warnings};
  }
  const quote = s => {
    if (!safe(s)) throw new Error("Identificador inválido: "+s);
    return "'"+s+"'";
  };
  // Regras
  function generate(cat, raw, selected) {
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
        enable: "Habilitar"
      };
      const graphic = {
        hide: "Ocultar,Desabilitar",
        show: "Exibir,Desabilitar",
        disable: "Exibir,Desabilitar",
        enable: "Habilitar"
      };
      const item = `ACAOITEMGRAFICO(${quote(id)};'${graphic[action]}';'')`;
      const groupAction = `ACAOGRUPO(${quote(id)};'${ops[action]}';'')`;
      return `x = ${item} E ${groupAction}`;
    }
    function fieldLine(col, action) {
      quote(col);
      const args = Array(9).fill("");
      const positions = {hide: [1, 3, 5], show: [4], disable: [1], enable: [0]};
      for (const position of positions[action]) args[position] = col;
      return `x = ACAO(${args.map(x => "'" + x + "'").join(";")})`;
    }
    if (["hide", "show", "disable", "enable"].includes(command)) {
      const targets = unique(tokens.length ? tokens : selected ?? cat.groups.map(g => g.id));
      if (!targets.length) throw new Error("Selecione ao menos um fieldset.");
      return targets.map(t => t.startsWith("campo:")
        ? fieldLine(field(t.slice(6)).key, command)
        : groupLine(group(t), command)).join("\n");
    }
    if(command==="value") {
      if(tokens.length!==1)throw new Error("Use: value <coluna>");
      const f=field(tokens[0]);
      if(f.reference)throw new Error("Lista exige coluna exibida; VALORLISTA não gerado sem confirmação.");
      return "seValor = VALORCAMPO("+quote(cat.table)+";"+quote(f.key)+")";
    }
    if(command==="filled" || command==="show-filled") {
      if(tokens.length<2)throw new Error("Use: filled <fieldset> <coluna> [coluna ...]. Associação precisa ser revisada.");
      const id=group(tokens.shift());
      const fs=unique(tokens).map(field);
      if(fs.some(f=>f.reference||["2","6","1"].includes(f.type)))throw new Error("Checkbox, opções e listas exigem semântica específica; não inferida.");
      const lines=fs.map((f,i)=>"seV"+(i+1)+" = VALORCAMPO("+quote(cat.table)+";"+quote(f.key)+")");
      const condition=fs.map((_,i)=>"(seV"+(i+1)+" <> NULO E seV"+(i+1)+" <> '')").join(" OU ");
      return [...lines, `SE(${condition})`, `    ${groupLine(id, "show")}`, "SENAO", "    x = 0", "FIM"].join("\n");
    }
    if(command==="load") {
      if(tokens.length)throw new Error("Use: load");
      const ids=["btnOcultar","btnExibirPreenchidos","btnDesabilitar"];
      for (const id of ids) if(!cat.buttons.some(b=>b.id===id))throw new Error("Botão não encontrado: "+id);
      return ["x = EXECUTESCRIPT('btnOcultar';'Clique')","x = EXECUTESCRIPT('btnExibirPreenchidos';'Clique')",
        "seAtividade = ATIVIDADE('Identificador')","SE(seAtividade = NULO OU seAtividade = '')",
        "    x = EXECUTESCRIPT('btnDesabilitar';'Clique')","SENAO","    x = 0","FIM"].join("\n");
    }
    throw new Error("Comando não reconhecido.");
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
  const core={normalizeExport,normalizeDesigner,reconcile,catalog,generate,decodeSeform,TYPES};
  root.SECore=core;
  if(typeof module!=="undefined")module.exports=core;
})(globalThis);
