# SESuite Smart Tools

Extensão Manifest V3 para Edge/Chrome. Carregue somente a pasta `extension` como extensão sem pacote.

## Uso

1. Em ambiente autorizado para homologação, abra uma regra de formulário clássico.
2. Clique no ícone da extensão e conceda acesso apenas ao domínio pretendido. A captura é manual.
3. Digite um comando na linha da fórmula e pressione Tab: `hide`, `show`, `disable`, `enable`, `value <coluna>`, `filled <fieldset> <coluna>` ou `load`. Os quatro primeiros aceitam IDs de fieldsets e alvos `campo:<coluna>`.
4. Revise e compile a fórmula antes de salvar.

O catálogo fica na memória da sessão do navegador por 20 minutos, por origem e revisão. Trocar de regra não realiza chamadas HTTP. Para atualizar o catálogo, clique no ícone; há intervalo mínimo de 1 minuto entre capturas da mesma revisão. A captura pode fazer um GET de descoberta e um POST de exportação, sem repetição automática, usando a sessão existente. Não usa token, API pública, servidor externo, envio de regras nem gravação automática. Desative a extensão e reinicie o navegador ao trocar de conta ou revogar a autorização.

`ACAOITEMGRAFICO(...) E ACAOGRUPO(...)` é o formato solicitado; confirme que o compilador da sua versão executa ambas as funções. A extração usa rotas internas do formulário clássico; compatibilidade com o responsivo não está homologada.

Referência técnica: [sesuite-mcp](https://github.com/brayanspagnol/sesuite-mcp). Não é uma integração oficial da SoftExpert. Use somente quando aprovado pela TI responsável.
