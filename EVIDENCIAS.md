# Evidências e homologação — 2026-12-17, v0.2.0

## Fontes técnicas

- [sesuite-mcp/README.md](https://github.com/brayanspagnol/sesuite-mcp/blob/main/README.md): descreve sessões de navegador, endpoints internos, compatibilidade relatada no 2.2.4 e responsivos como pendência.
- [rules.py](https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/rules.py#L504): função _compile abre o editor em generic/gn_editor/1.0/editor_frame.php, com classname=formeditor, oidrevisionform, idfield, cdformula, oidstructform e cdfield. Fundamenta a detecção da regra; nunca chamamos o endpoint de compilação/gravação.
- [api.py](https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/api.py#L360): rota HTTP POST export_form.php e parâmetros oidrevisionform/oidentity.
- [revision.py](https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/revision.py): _form_page usa GET form_main_frame.php?action=2&oidrevisionform=...&fgresponsiveform=0&cdprod=49; _form_row relaciona revisão e entidade pela primeira e segunda partes do value da linha FO005. A tentativa de obter entidade pela página de dados é **hipótese não validada**, baseada somente em indicadores explícitos presentes no HTML.
- [designer.py](https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/designer.py#L47): designer clássico e cafeItems com cafeClass/cafeItem, oid, idstruct, fgtype, nmlabel, oidattributemodel.
- [formats/seform.py](https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/formats/seform.py): ZIP de um TXT Base64/JSON, códigos de tipos observados na versão de export 2.02.04.
- [formulas.py](https://github.com/brayanspagnol/sesuite-mcp/blob/main/src/sesuite_mcp/formulas.py): junção itemList/AttListData via OID do atributo; referenceList para listas.
- [docs/REGRAS.md](https://github.com/brayanspagnol/sesuite-mcp/blob/main/docs/REGRAS.md): fórmulas de ACAOGRUPO/ACAOITEMGRAFICO, ACAO, VALORCAMPO, opções textuais, EXECUTESCRIPT/ATIVIDADE, NULO.
- [Chrome — permissions](https://developer.chrome.com/docs/extensions/reference/api/permissions), [declare permissions](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions/), [scripting](https://developer.chrome.com/docs/extensions/reference/api/scripting): autorização opcional por origem e registro dinâmico persistente de scripts MV3.
- [MDN — DecompressionStream](https://developer.mozilla.org/en-US/docs/Web/API/DecompressionStream/DecompressionStream): descompressão deflate-raw nativa.
- [API pública SoftExpert](https://developer.softexpert.com/docs/data-integration/getting-started/platform-overview/): portal localizado, acesso ao conteúdo indisponível nesta pesquisa; não foi confirmado endpoint público de metadados do designer nem autenticação por token para a rota interna.

As fontes SoftExpert/MCP acima são documentação de um projeto independente e código público, não certificação de compatibilidade com a instalação do usuário. O projeto é implementação própria. A extension não chama rotas de gravação/compilação. Os formatos variam potencialmente por versão.

## Gate de validação

| Critério | Estado | Evidência |
|---|---|---|
| Manifest V3 sem default_popup e sintaxe JS | PASS | quatro arquivos, node --check |
| Autorização limitada ao host escolhido | PASS simulado | test_background.cjs |
| Captura iniciada ao abrir contexto clássico, sem clicar por regra | PASS simulado | test_editor.cjs |
| Troca de evento faz nova coleta; foco/mutação repetida não gera tempestade de requests | PASS simulado | test_editor.cjs e test_background.cjs |
| Deduplicação entre frames, bloqueio sem autorização | PASS simulado | test_background.cjs |
| ZIP, normalização, revisão divergente, referência inválida, seleção | PASS | test_core.cjs |
| Paridade Python/JS, 8 comandos | PASS | test_lab.py |
| Expansão Tab preserva texto anterior e não afeta outros campos | PASS simulado | test_editor.cjs |
| Validação de instalação/Edge real e requisições de rede | NOT_RUN/BLOCKED | ambiente anterior sem binário Chromium; simulação não substitui browser/SE real |
| Descoberta de entidade no editor clássico/de dados e suporte de cafeItems | NOT_RUN | não foi possível testar na instância corporativa |
| Compilação de fórmulas no SE real e form responsivo | NOT_RUN | sem acesso ao ambiente autorizado |
| Identificação automática de parentesco seção-campo | NOT_RUN | filled precisa de associação explícita |

Resultado: 22 testes Node e 7 testes Python passaram (29 total).

## Homologação

1. Use um formulário sintético clássico e autorize apenas o domínio de homologação pelo ícone.
2. Abra regra Carregar. Observe badge e console [SESmart]. Confirme que a coleta inicia sem clique.
3. DevTools Network: confira GET de descoberta (se necessário) e POST export_form; nenhuma requisição de escrita. Confirme revisão/entidade; inspecione apenas metadados, nunca exponha credenciais ou export corporativo.
4. No textarea, escreva hide + Tab; compare a contagem e IDs com o designer. Use show, disable, enable e value. Confirme que nenhuma mensagem normal de Tab fora da fórmula é alterada.
5. Abra outra regra e confira nova consulta, sem repetição por foco. Teste duas revisões, entidade ausente, OID divergente, fieldset sem identificador, erro HTTP, contexto de consulta.
6. Compile no SE real e revise antes de salvar. Não publique/libere nada a partir dos testes. Form responsivo é um alvo separado e não declarado suportado.
7. Se o editor possuir frame/URL diferente, textarea customizado ou OID secundário indisponível, investigue o DOM e as requisições da própria sessão autorizada, depois adapte a função de detecção. Não use senhas ou tokens para contornar permissões.

Rollback: desative a extensão ou remova sua permissão de site. Feche a aba para eliminar script já injetado. Nenhum dado é gravado pela extensão.
