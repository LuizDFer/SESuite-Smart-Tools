"""Gera apenas texto de fórmula: não salva nem compila remotamente."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
from normalizer import IDENT


def q(value):
    if not IDENT.fullmatch(value): raise ValueError("Identificador inválido: "+value)
    return "'"+value+"'"


def generate(cat, command, selected=None):
    cmd,*tokens=command.strip().split()
    cmd=cmd.lower()
    def group(k):
        if not any(x["id"]==k for x in cat["groups"]): raise ValueError("Fieldset não confirmado: "+k)
        return k
    def field(k):
        f=next((x for x in cat["fields"] if x["key"]==k),None)
        if f is None: raise ValueError("Campo/relacionamento não confirmado: "+k)
        return f
    def groups(id,action):
        ops={"hide":"Desabilitar,Não requerido,Ocultar","show":"Exibir","disable":"Desabilitar","enable":"Habilitar"}
        return [f"x = ACAOGRUPO({q(id)};'{ops[action]}';'')",
                f"x = ACAOITEMGRAFICO({q(id)};'{('Ocultar' if action=='hide' else ops[action])}';'')"]
    def fields(col,action):
        q(col);args=[""]*9
        for i in {"hide":[1,3,5],"show":[4],"disable":[1],"enable":[0]}[action]:args[i]=col
        return ["x = ACAO("+";".join("'"+x+"'" for x in args)+")"]
    if cmd in {"hide","show","disable","enable"}:
        targets=list(dict.fromkeys(tokens or (selected if selected is not None else [x["id"] for x in cat["groups"]])))
        if not targets: raise ValueError("Selecione ao menos um fieldset.")
        return "\n".join(line for t in targets for line in (fields(field(t[6:])["key"],cmd) if t.startswith("campo:") else groups(group(t),cmd)))
    if cmd=="value":
        if len(tokens)!=1:raise ValueError("Use: value <coluna>")
        f=field(tokens[0])
        if f["reference"]: raise ValueError("Lista exige coluna exibida; não confirmada.")
        return f"seValor = VALORCAMPO({q(cat['table'])};{q(f['key'])})"
    if cmd in {"filled","show-filled"}:
        if len(tokens)<2:raise ValueError("Use: filled <fieldset> <coluna> [coluna ...]")
        g=group(tokens[0]);fs=[field(k) for k in dict.fromkeys(tokens[1:])]
        if any(f["reference"] or f["type"] in {"2","6","1"} for f in fs):raise ValueError("Semântica não confirmada.")
        lines=[f"seV{i} = VALORCAMPO({q(cat['table'])};{q(f['key'])})" for i,f in enumerate(fs,1)]
        cond=" OU ".join(f"(seV{i} <> NULO E seV{i} <> '')" for i in range(1,len(fs)+1))
        return "\n".join(lines+[f"SE({cond})"]+["    "+x for x in groups(g,"show")]+["SENAO","    x = 0","FIM"])
    if cmd=="load" and not tokens:
        ids=["btnOcultar","btnExibirPreenchidos","btnDesabilitar"]
        if any(not any(b["id"]==i for b in cat["buttons"]) for i in ids):raise ValueError("Botões auxiliares incompletos.")
        return "\n".join(["x = EXECUTESCRIPT('btnOcultar';'Clique')","x = EXECUTESCRIPT('btnExibirPreenchidos';'Clique')",
                         "seAtividade = ATIVIDADE('Identificador')","SE(seAtividade = NULO OU seAtividade = '')",
                         "    x = EXECUTESCRIPT('btnDesabilitar';'Clique')","SENAO","    x = 0","FIM"])
    raise ValueError("Comando desconhecido.")


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("catalog",type=Path);p.add_argument("command");p.add_argument("--return",action="store_true",dest="ret")
    args=p.parse_args()
    print(generate(json.loads(args.catalog.read_text(encoding="utf-8")),args.command))
    if args.ret: print("RETORNO VERDADEIRO")
