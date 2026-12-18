# SESuite Smart Tools — 0.4.0

Extensão Manifest V3 para Edge/Chrome. Carregue somente a pasta `extension` como extensão sem pacote.

## Uso

1. Em ambiente autorizado para homologação, abra uma regra de formulário clássico.
2. Clique no ícone da extensão e conceda acesso apenas ao domínio pretendido. A captura é manual.
3. Digite um comando na linha da fórmula e pressione Tab: `hide`, `show`, `disable`, `enable`, `require`, `value <coluna>`, `filled <fieldset> <coluna>` ou `load`. Os cinco primeiros aceitam IDs de fieldsets e alvos `campo:<coluna>`.
4. Revise e compile a fórmula antes de salvar.

## Comandos principais

| Comando | Fieldsets |
| --- | --- |
| `hide` | Ocultar, desabilitar, não requerer, recarregar |
| `disable` | Exibir, desabilitar, não requerer, recarregar |
| `show` | Exibir somente para leitura quando houver valor em campo associado |
| `enable` | Exibir, habilitar, recarregar (mantém obrigatoriedade) |
| `require` | Exibir, habilitar, requerer, recarregar |
| `load` | Executar os três botões padrão, com comparação de atividade vazia |

`show` usa primeiro um campo obrigatório confirmado, priorizando campos comuns (texto, data, hora, texto longo). Se não houver, considera uma lista obrigatória com relacionamento e coluna exibida confirmados. Na ausência de obrigatórios, seleciona até cinco campos comuns do próprio fieldset ou de filhos, ou listas quando não houver campos comuns. Testa os valores com `<> ''` unidos por `OU`, sem `NULO`, `SENAO` ou `x = 0`. Usa uma variável por campo e um bloco SE por fieldset. A associação usa a geometria do layout clássico (menor quadro que contém o centro, rejeitando sobreposições ambíguas). A obrigatoriedade de projeto pode ser diferente da obrigatoriedade dinâmica em execução. Campos com valor inicial, padrão ou automático podem satisfazer a condição: revise os marcadores escolhidos antes de publicar.

Se faltarem colunas/tabela ou associação, não inventa um identificador. Se apenas alguns fieldsets estiverem sem marcador, pede confirmação antes de inserir os blocos restantes. Sem nenhum marcador, preserva o comando e informa a falha. Alvos explícitos `campo:` mantêm o funcionamento por ACAO; `filled` permite escolher marcadores confirmados manualmente. A seleção padrão de fieldsets inclui os filhos. `require` aplica obrigatoriedade ao alvo inteiro: use somente quando desejado. A compilação e o salvamento continuam nativos.

O catálogo fica na memória da sessão do navegador por 20 minutos, por origem e revisão. Trocar de regra não realiza chamadas HTTP. Para atualizar o catálogo, clique no ícone; há intervalo mínimo de 1 minuto entre capturas da mesma revisão. A captura reaproveita um objeto SEFORM completo já carregado e associado à revisão, quando encontrado. Caso contrário, pode fazer um GET de descoberta e um POST de exportação, sem repetição automática, usando a sessão existente. O ícone indica quantos fieldsets, campos e associações estão disponíveis. Na atualização para 0.4.0, clique no ícone para criar o novo catálogo; a estrutura antiga não possui geometria. Não usa token, API pública, servidor externo, envio de regras nem gravação automática. Desative a extensão e reinicie o navegador ao trocar de conta ou revogar a autorização.

`ACAOITEMGRAFICO(...) E ACAOGRUPO(...)` é o formato solicitado; confirme que o compilador da sua versão executa ambas as funções. A extração usa rotas internas do formulário clássico; compatibilidade com o responsivo não está homologada.

Referência técnica: [sesuite-mcp](https://github.com/brayanspagnol/sesuite-mcp). Não é uma integração oficial da SoftExpert. Use somente quando aprovado pela TI responsável.

## Testes

Execute `node --test tests/*.cjs` (Node 22+) para verificar normalização, geometria, geração de regras, cache e expansão em um editor simulado. Não há acesso ao SESuite real nos testes.
