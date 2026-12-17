# SESuite Smart Tools Auto — v0.2.0

Versão **sem popup nem painel**. Autorize uma única vez seu domínio HTTPS do SE Suite (se a política da empresa permitir). Depois, ao abrir uma regra clássica, a extensão tenta descobrir revisão/entidade, ler metadados e expandir pseudocomandos com Tab automaticamente. Não é integração oficial SoftExpert e não está homologada no ambiente real.

## Instalar e usar

1. Extraia o ZIP em pasta autorizada. Se já carregou a 0.1, desative/remova aquela versão para evitar interceptadores duplicados.
2. Abra `edge://extensions` (Chrome: `chrome://extensions`), habilite modo desenvolvedor se permitido, carregue a pasta **extension** sem compactação.
3. Na aba do SE Suite autorizado, clique **uma única vez** no ícone da extensão e confirme acesso àquele domínio HTTPS. O badge ON indica registro do script. Não há popup. A permissão é persistente para o host aprovado; pode revogá-la no gerenciador de extensões. Isso substitui a autorização temporária activeTab da versão anterior.
4. Abra qualquer regra **clássica identificada pelo contexto `generic/gn_editor/1.0/` + `classname=formeditor`**. A captura começa automaticamente, antes de digitar. O badge OK significa catálogo com campos confirmados; PAR = apenas dados parciais; ERR = não conseguiu capturar. Diagnóstico no DevTools Console: mensagens [SESmart]. Sem tela extra.
5. Em uma linha vazia da fórmula, escreva `hide` e pressione Tab. Se ainda estiver carregando, aguarde e pressione Tab de novo. Em caso de falha, o texto original permanece. Revise e use o compilador/salvamento nativo.
6. Ao abrir outra regra, o script reconhece o novo evento (ou novo documento) e coleta novamente. Solicitações simultâneas de frames do mesmo evento são unificadas por até 2 segundos; não há polling HTTP. Em uma aba que permaneceu aberta após revogar acesso, feche/reabra ou desative a extensão.

Nenhum botão ou atalho de ativação é necessário por regra. Esta versão é independente, não uma modificação do código privado da extensão atual.

## Comandos

| Digite e pressione Tab | Expansão |
|---|---|
| `hide` | Oculta/desabilita/remove obrigatoriedade de todos os fieldsets identificados |
| `show` | Exibe todos os fieldsets |
| `disable` ou `enable` | Bloqueia/libera edição dos fieldsets |
| `hide fdCadastro` | Só o fieldset indicado |
| `disable campo:parecer` | ACAO no campo confirmado |
| `value parecer` | VALORCAMPO com tabela e coluna confirmadas |
| `filled fdAnalise parecer valor` | Exibição condicionada a campos explicitamente relacionados por você (não infere parentesco) |
| `load` | Chamadas dos três botões auxiliares padrão, se encontrados |

Atalhos são distintos da linguagem SE. `hide` significa ocultar e `show` significa exibir. O trecho gerado não introduz RETORNO VERDADEIRO no meio de uma regra. Variáveis auxiliares precisam ser revisadas se já estiverem em uso. Não há salvamento, execução de etapas, alteração de dados, token, servidor externo, analytics ou biblioteca JavaScript externa.

## Captura automática

- O content script só inicia a consulta quando encontra um editor clássico reconhecido por URL/revisão.
- Procura OID da entidade e itens do designer (`cafeItems`) na própria janela, em ancestrais e em opener/frames acessíveis da mesma origem, restritos à revisão aberta. Se houver várias entidades candidatas, aborta.
- Se o OID da entidade não for encontrado, tenta a rota GET da página de dados clássica (descrita no MCP); extrai somente inputs ou referências explícitas. Este fallback de descoberta ainda é hipótese não validada no servidor real.
- Quanto houver OID de entidade, POST somente leitura no export: `/se/form/efms_export/export_form.php`. Redirecionamentos recusados; sessão normal do navegador, sem copiar cookies ou ler credenciais.
- Normaliza o .seform ZIP/B64, valida identidade e cruza com o designer quando a revisão coincide. Campo sem coluna confirmada não vira VALORCAMPO. Designer clássico isolado é fallback parcial para fieldsets com IDs válidos.
- Não há cache persistente de metadados; o service worker guarda resultados brevemente em memória para evitar exportações duplicadas entre frames.
- Só modifica o textarea elegível do editor clássico (txformula/formula ou único textarea visível); outros textareas, contexto ambíguo, Monaco/CodeMirror/Ace e formulários responsivos não foram confirmados/não são interceptados. Não resolve essa lacuna fingindo compatibilidade.

## Quatro arquivos, nenhum build

- manifest.json — autorização de domínio e service worker
- background.js — registro dos scripts, descoberta e exportação
- core.js — normalização, cruzamento e gerador (também usado pelo Node)
- auto.js — detecção do editor e comando + Tab

A permissão opcional declarada é `https://*/*` para que o usuário possa autorizar um domínio desconhecido durante o desenvolvimento. O código solicita **apenas** o host da aba aberta após o clique. Não injeta globalmente em todos os sites por padrão. Desative/remova a extensão pelo próprio navegador para rollback.

## Laboratório Python preservado (opcional)

```powershell
uv run python lab/normalizer.py --seform tests/fixture.seform --out catalogo-teste.json
uv run python lab/generator.py catalogo-teste.json "hide"
uv run python lab/generator.py catalogo-teste.json "value parecer"
```

O collector.py opcional utiliza Playwright em navegador separado e login manual:
```powershell
uv run --with playwright playwright install chromium
uv run --with playwright python lab/collector.py --url https://SEU-SE-AUTORIZADO --out catalogo-local.json
```
Para solicitar exportação explicitamente, informe `--export --revision OID_REVISAO --entity OID_ENTIDADE`. Não persista catálogos corporativos em repositórios pessoais. Não há dependência de Python na extensão.

## Verificação

```powershell
node --test tests/test_core.cjs tests/test_editor.cjs tests/test_background.cjs
uv run python -m unittest discover -s tests -p test_lab.py -v
```

**29 testes locais aprovados:** 22 Node + 7 Python. Simulam navegador e APIs Chrome, verificam declaração/ativação, captura ao abrir regra, troca de evento, deduplicação, bloqueio de contexto incorreto, manutenção de texto no erro e paridade JS/Python. Não equivalem a teste real da extensão em Edge ou SE Suite. O ambiente anterior não possuía Chromium executável. Teste a primeira regra na homologação antes do uso normal; confira OIDs/campos, compile e valide o comportamento. Veja EVIDENCIAS.md.

## Token

O token Windows não é necessário para o mecanismo estudado. Não há acesso ao Credential Manager. Se uma API pública com token for confirmada posteriormente, deverá ser um módulo isolado e autorizado; não faça o token trafegar até a página.
