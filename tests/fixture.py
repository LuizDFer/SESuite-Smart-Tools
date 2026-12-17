"""Estrutura sintética apenas, sem export corporativo."""
import base64
import json
from pathlib import Path
import zipfile
REV="rev_teste_001"; ENT="ent_teste_001"
def item(id,typ,**kw): return dict(idstruct=id,fgtype=typ,nmlabel=id,**kw)
items={
    "g1":item("fdCadastro","7"),"g2":item("fdAnalise","7"),
    "f1":item("txtParecer","3",oidattributemodel="attr1"),
    "f2":item("txtValor","3",oidattributemodel="attr2"),
    "f3":item("chkFlag","2",oidattributemodel="attr3"),
    "b1":item("btnOcultar","23"),"b2":item("btnExibirPreenchidos","23"),"b3":item("btnDesabilitar","23"),
}
doc={"form":{"formData":{REV:{"oid":REV,"idform":"teste"}},"oidentity":ENT,"entityList":{ENT:{"idname":"teste"}},
             "AttListData":{str(i):{"oidattrmodel":"attr"+str(i),"idname":n} for i,n in enumerate(["parecer","valor","flag"],1)},
             "itemList":items,"referenceList":{}}}
designer={"revision":REV,"entity":ENT,"items":[{"oid":oid,"cafeClass":"cafeItem",**row} for oid,row in items.items()]}
if __name__=="__main__":
    out=Path(__file__).parent
    (out/"fixture.json").write_text(json.dumps({"export":doc,"designer":designer},indent=2),encoding="utf-8")
    for method,name in [(zipfile.ZIP_DEFLATED,"fixture.seform"),(zipfile.ZIP_STORED,"fixture-stored.seform")]:
        with zipfile.ZipFile(out/name,"w",compression=method) as z:
            z.writestr("fixture.txt",base64.b64encode(json.dumps(doc).encode()))
