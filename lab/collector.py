"""Captura opcional em navegador separado (login manual, sem tokens nem cookies exportados)."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse
from normalizer import LIMIT, catalog, normalize_designer, normalize_export, read_seform, reconcile

READER = """() => {
  let w=window,revision='',entity='';
  for(let i=0;i<12;i++){try{let u=new URL(w.location.href);
    revision ||= u.searchParams.get('oidrevisionform')||w.document.querySelector('input[name="oidrevisionform"]')?.value||'';
    entity ||= u.searchParams.get('oidentity')||w.document.querySelector('input[name="oidentity"]')?.value||'';
    if(w===w.parent)break;w=w.parent;
  }catch{break;}}
  if(typeof cafeItems==='undefined'||!Array.isArray(cafeItems))return {revision,entity,items:null};
  const keys=['oid','idstruct','nmlabel','cafeName','fgtype','oidattributemodel','oidreference'];
  return {revision,entity,items:cafeItems.filter(x=>x?.cafeClass==='cafeItem').map(x=>Object.fromEntries(keys.map(k=>[k,typeof x[k]==='string'||typeof x[k]==='number'?String(x[k]):''])))};
}"""

def origin(url):
    u=urlparse(url); return (u.scheme,u.hostname,u.port or 443)


def main():
    from playwright.sync_api import sync_playwright
    p=argparse.ArgumentParser()
    p.add_argument("--url", required=True, help="URL HTTPS autorizada do próprio SE")
    p.add_argument("--export", action="store_true", help="Requisição explícita de exportação somente leitura")
    p.add_argument("--revision");p.add_argument("--entity");p.add_argument("--out",type=Path,required=True)
    args=p.parse_args()
    u=urlparse(args.url)
    if u.scheme!="https" or not u.hostname or u.username or u.password:
        p.error("Informe uma URL HTTPS sem credenciais.")
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=False)
        ctx=browser.new_context()
        try:
            page=ctx.new_page();page.goto(args.url)
            input("Faça login normalmente, abra um único designer do SE e pressione Enter aqui. ")
            pages=[x for x in ctx.pages if origin(x.url)==origin(args.url)]
            frames=[]
            for pg in pages:
                for fr in pg.frames:
                    if origin(fr.url)!=origin(args.url): continue
                    try: frames.append(fr.evaluate(READER))
                    except Exception: pass
            hits=[x for x in frames if x.get("items")]
            if len(hits)>1: raise ValueError("Mais de um designer aberto.")
            raw=hits[0] if hits else None
            a=None;b=normalize_designer(raw) if raw else None
            if args.export:
                rev=args.revision or (raw or {}).get("revision")
                ent=args.entity or (raw or {}).get("entity")
                if not rev or not ent: raise ValueError("Informe --revision e --entity (OIDs exatos).")
                if raw and raw.get("revision") and raw["revision"]!=rev: raise ValueError("Revisão divergente.")
                if raw and raw.get("entity") and raw["entity"]!=ent: raise ValueError("Entidade divergente.")
                if not pages: raise ValueError("Nenhuma página na origem autorizada.")
                # Fetch same-origin na sessão, sem exportar cookies; erro em redirects.
                response=ctx.request.post(f"{u.scheme}://{u.netloc}/se/form/efms_export/export_form.php",
                    form={"oidrevisionform":rev,"oidentity":ent},max_redirects=0,timeout=30000)
                if not response.ok: raise ValueError(f"Export HTTP {response.status}")
                data=response.body()
                if len(data)>LIMIT: raise ValueError("Export maior que 32 MiB")
                a=normalize_export(read_seform(data))
                if a["revision"]!=rev or a["entity"]!=ent: raise ValueError("Identidade do export divergente.")
            output=catalog(reconcile(a,b))
            args.out.write_text(json.dumps(output,ensure_ascii=False,indent=2),encoding="utf-8")
            print(f"OK: {len(output['groups'])} grupos, {len(output['fields'])} campos. Revise os avisos no JSON.")
        finally:
            ctx.close();browser.close()

if __name__=="__main__":
    main()
