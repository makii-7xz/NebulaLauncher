# NebulaIA e Nubi

O Nubi aparece na barra superior. Clique para abrir o painel ou use o botão direito para opções de visibilidade. As configurações ficam em Configurações → NebulaIA.

## Arquitetura

O SVG local usa dois olhos e animações CSS. O histórico e as preferências ficam no SQLite do dispositivo, separados por identidade. A documentação local pode ser pesquisada sem IA.

O cliente autenticado consulta GET /api/ai/status e envia solicitações consentidas a POST /api/ai/respond. A API social valida a sessão, os limites e o conteúdo antes de chamar o Gemini. A chave permanece no servidor. O cliente recebe apenas o estado e o modelo. Com consentimento, até 12 mensagens recentes e trechos relevantes da documentação podem ser enviados ao Google. A seção atual é incluída quando a opção de contexto está habilitada. Arquivos, tokens e mensagens sociais não são enviados automaticamente.

## Ativação em produção

1. Revogue qualquer chave compartilhada em conversa e crie outra no [Google AI Studio](https://aistudio.google.com/apikey). Confira as cotas e condições de cobrança.
2. No servidor da API, configure as variáveis de ambiente abaixo. No Docker Compose deste projeto, o arquivo é deploy/online/.env. Copie o exemplo na máquina do servidor e proteja o arquivo com permissões restritas.
3. Reinicie a API com a configuração e publique clientes compilados com a URL HTTPS dessa API. Consulte [ONLINE_DEPLOY.md](ONLINE_DEPLOY.md).
4. Entre com uma conta no launcher e marque a autorização de envio ao Google no painel do Nubi.

~~~
GEMINI_API_KEY=COLOQUE_A_NOVA_CHAVE_NO_SERVIDOR
NLAUNCHER_GEMINI_ENABLED=1
NLAUNCHER_GEMINI_MODEL=gemini-2.5-flash
~~~

Nunca coloque a chave no código, no instalador, no Git ou no computador de cada jogador. O arquivo .env da raiz serve para desenvolvimento. O ambiente de produção deve ser configurado no servidor. Sem API hospedada e acessível, outros computadores não poderão usar o Nubi com Gemini.

## Limitações

O proxy retorna respostas completas. Streaming ainda requer transporte incremental. Os limites atuais são 10 solicitações por minuto por usuário e 60 por minuto por instância, com até 8 simultâneas. Para lançamento público, configure também alertas de consumo, orçamento no provedor e monitoramento. A conexão real depende de credenciais válidas e não foi testada automaticamente.
