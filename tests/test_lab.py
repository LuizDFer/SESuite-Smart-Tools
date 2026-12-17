import json,sys,unittest,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"lab"))
from normalizer import read_seform,normalize_export,normalize_designer,reconcile,catalog
from generator import generate
F=json.loads((Path(__file__).with_name("fixture.json")).read_text())
class Tests(unittest.TestCase):
    def setUp(self):
        self.a=normalize_export(F["export"]); self.b=normalize_designer(F["designer"])
        self.c=catalog(reconcile(self.a,self.b))
    def test_zip(self):
        for n in ("fixture.seform","fixture-stored.seform"):
            self.assertEqual(read_seform(Path(__file__).with_name(n).read_bytes()),F["export"])
    def test_catalog(self):
        self.assertEqual(len(self.c["groups"]),2); self.assertEqual(len(self.c["fields"]),3)
    def test_wrong_revision(self):
        self.b["revision"]="outra"; self.assertEqual(reconcile(self.a,self.b)["source"],"export")
    def test_designer_only(self):
        self.assertEqual(catalog(reconcile(None,self.b))["fields"],[])
    def test_bad_zip(self):
        with self.assertRaises(Exception): read_seform(b"<html>not a zip</html>")
    def test_bad_id(self):
        with self.assertRaises(ValueError): generate(self.c,"hide desconhecido")
    def test_parity(self):
        commands=["hide","show fdCadastro","disable fdAnalise","enable fdCadastro","disable campo:parecer","value parecer","load","filled fdAnalise parecer valor"]
        node="""const C=require('./extension/core.js'),f=require('./tests/fixture.json');let c=C.catalog(C.reconcile(C.normalizeExport(f.export),C.normalizeDesigner(f.designer)));console.log(JSON.stringify({catalog:c,formulas:JSON.parse(process.argv[1]).map(x=>C.generate(c,x))}));"""
        got=json.loads(subprocess.check_output(["node","-e",node,json.dumps(commands)],cwd=ROOT,text=True))
        self.assertEqual(got["catalog"],self.c)
        self.assertEqual(got["formulas"],[generate(self.c,x) for x in commands])
if __name__=="__main__":unittest.main()
