"""Normalização offline. Nenhum segredo, valor preenchido ou fórmula é persistido."""
from __future__ import annotations
import base64
import io
import json
import re
import zipfile

LIMIT = 32 * 1024 * 1024
IDENT = re.compile(r"^[A-Za-z0-9_.-]{1,128}$")


def clean(value):
    return "" if value is None else str(value).strip()


def values(value):
    return value.values() if isinstance(value, dict) else value or []


def read_seform(data: bytes) -> dict:
    if len(data) > LIMIT:
        raise ValueError("Export excede 32 MiB")
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        members = z.infolist()
        if len(members) != 1 or members[0].file_size > LIMIT:
            raise ValueError("ZIP inválido: esperado um arquivo com até 32 MiB")
        with z.open(members[0]) as f:
            raw = f.read(LIMIT + 1)
        if len(raw) > LIMIT:
            raise ValueError("Limite de descompressão")
    return json.loads(base64.b64decode(raw.strip(), validate=True).decode("utf-8"))


def normalize_export(doc: dict) -> dict:
    f = doc["form"]
    revisions = list(values(f["formData"]))
    if len(revisions) != 1 or not revisions[0].get("oid"):
        raise ValueError("Revisão não identificada de forma única")
    cols = {clean(a.get("oidattrmodel")): clean(a.get("idname")) for a in values(f.get("AttListData")) if a.get("oidattrmodel")}
    refs = {clean(a.get("oid")): clean(a.get("idname")) for a in values(f.get("referenceList")) if a.get("oid")}
    items = []
    for oid, x in f["itemList"].items():
        attr = clean(x.get("oidattributemodel"))
        items.append(dict(oid=clean(x.get("oid") or oid), id=clean(x.get("idstruct")), label=clean(x.get("nmlabel")),
                          type=clean(x.get("fgtype")), column=cols.get(attr, ""),
                          reference=refs.get(clean(x.get("oidreference")), ""), attrOid=attr,refOid=clean(x.get("oidreference"))))
    return dict(source="export", revision=clean(revisions[0]["oid"]), entity=clean(f.get("oidentity")),
                table=clean(f.get("entityList", {}).get(f.get("oidentity"), {}).get("idname")), items=items)


def normalize_designer(raw: dict) -> dict:
    return dict(source="designer", revision=clean(raw.get("revision")), entity=clean(raw.get("entity")), table="",
                items=[dict(oid=clean(x.get("oid")), id=clean(x.get("idstruct")),
                            label=clean(x.get("nmlabel") or x.get("cafeName")), type=clean(x.get("fgtype")),
                            column="", reference="", attrOid=clean(x.get("oidattributemodel")),refOid=clean(x.get("oidreference"))) for x in raw["items"]])


def reconcile(a, b):
    if not a and not b:
        raise ValueError("Sem fontes")
    if not a or not b:
        return {**(a or b), "warnings": ["Sem conferência do designer." if a else "Designer sem tabela/colunas confirmadas; use IDs de grupos."]}
    if not a["revision"] or not b["revision"] or a["revision"] != b["revision"]:
        return {**a, "warnings": ["Revisões não coincidem ou não identificadas; fontes não combinadas."]}
    if a["entity"] and b["entity"] and a["entity"] != b["entity"]:
        return {**a, "warnings": ["Entidades não coincidem; fontes não combinadas."]}
    warnings, used, result = [], set(), []
    for x in b["items"]:
        matches = [i for i,y in enumerate(a["items"]) if x["oid"] and y["oid"]==x["oid"]]
        if not matches and x["id"]:
            matches = [i for i,y in enumerate(a["items"]) if y["id"]==x["id"] and y["type"]==x["type"]]
        if len(matches)==1 and matches[0] not in used:
            i=matches[0]; used.add(i); y=a["items"][i]
            if y["type"]!=x["type"] or (y["id"] and x["id"] and y["id"]!=x["id"]):
                warnings.append("Item divergente: "+(x["id"] or x["oid"])); continue
            if (y["attrOid"] and x["attrOid"]!=y["attrOid"]) or (y["refOid"] and x["refOid"]!=y["refOid"]):
                warnings.append("Atributo diverge: "+(x["id"] or x["oid"])); result.append({**x,"column":"","reference":""});continue
            result.append({**y,**x,"column":y["column"],"reference":y["reference"]})
        else:
            warnings.append("Item apenas no designer: "+(x["id"] or x["oid"] or "(sem ID)")); result.append(x)
    for i,y in enumerate(a["items"]):
        if i not in used: warnings.append("Item apenas no export (não incluído): "+(y["id"] or y["oid"]))
    return dict(source="cruzado",revision=a["revision"],entity=a["entity"],table=a["table"],items=result,warnings=warnings)


def catalog(meta):
    from collections import Counter
    items=meta["items"];counts=Counter(x["id"] for x in items if x["id"])
    valid=lambda x: bool(IDENT.fullmatch(x["id"])) and counts[x["id"]]==1
    fields={}; warnings=list(meta.get("warnings",[]))
    for x in items:
        if x["type"]=="7" and not valid(x): warnings.append("Fieldset sem ID válido/único: "+(x["label"] or x["oid"]))
        if x["type"] in {"7","10","13","16","23"}: continue
        key=x["column"] or x["reference"]
        if not IDENT.fullmatch(key): continue
        old=fields.get(key)
        if not old: fields[key]={**x,"key":key}
        elif old["type"]!=x["type"] or (x["attrOid"] and old["attrOid"] and x["attrOid"]!=old["attrOid"]):
            old["ambiguous"]=True
    return dict(source=meta["source"],revision=meta["revision"],table=meta["table"],groups=[x for x in items if x["type"]=="7" and valid(x)],
                buttons=[x for x in items if x["type"]=="23" and valid(x)], fields=[x for x in fields.values() if not x.get("ambiguous")],warnings=warnings)


if __name__ == "__main__":
    import argparse
    from pathlib import Path
    p=argparse.ArgumentParser()
    p.add_argument("--seform", type=Path);p.add_argument("--designer",type=Path);p.add_argument("--out",type=Path,required=True)
    args=p.parse_args()
    a=normalize_export(read_seform(args.seform.read_bytes())) if args.seform else None
    b=normalize_designer(json.loads(args.designer.read_text(encoding="utf-8"))) if args.designer else None
    args.out.write_text(json.dumps(catalog(reconcile(a,b)),ensure_ascii=False,indent=2),encoding="utf-8")
