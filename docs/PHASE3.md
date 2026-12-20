# Fase 3 — Sistema social

## Execução local

`npm run dev` inicia a API Fastify/Socket.IO, o Vite e uma janela Electron. `npm run dev:multi` inicia uma API compartilhada e duas janelas Electron com diretórios de usuário isolados. Em cada janela, selecione uma conta de teste diferente para validar sessões independentes.

A API escuta em `127.0.0.1:4317`; os dados ficam em `data/social.sqlite` e `data/attachments`. O diretório `data/` é local e está no `.gitignore`. A orquestração de desenvolvimento gera uma chave aleatória de sessão e a compartilha entre API e Electron. Ao iniciar a API isoladamente, defina `NLAUNCHER_DEV_AUTH_KEY` com pelo menos 16 caracteres e, opcionalmente, `NLAUNCHER_API_PORT`, `NLAUNCHER_SOCIAL_DB` e `NLAUNCHER_API_URL`.

Contas de teste fornecidas pela API, somente após apresentar a chave de desenvolvimento:

| ID local | Username | Nome |
| --- | --- | --- |
| `nebula_aster` | `aster` | Aster |
| `nebula_luna` | `luna` | Luna |
| `nebula_orion` | `orion` | Orion |

As sessões duram sete dias. O token é mantido no processo principal e cifrado com `safeStorage` do Electron; o renderer só recebe o usuário e estados serializáveis. A API guarda apenas o hash SHA-256 do token. A API de desenvolvimento requer a chave compartilhada; não há sessão anônima.

## Rotas REST

- `GET /health`, `GET /api/dev/accounts`, `POST /api/auth/dev-session`, `GET /api/me`
- `GET /api/users/search?q=...`
- `GET /api/friends`, `GET /api/friends/requests`, `POST /api/friends/requests`, `POST /api/friends/requests/:id/:action`, `DELETE /api/friends/:userId`
- `GET /api/blocks`, `POST /api/blocks/:userId`, `DELETE /api/blocks/:userId`, `POST /api/reports`
- `GET /api/conversations`, `POST /api/conversations/direct`, `POST /api/groups`, `PATCH /api/groups/:id`, `POST /api/groups/:id/members`, `DELETE /api/groups/:id/members/:userId`
- `GET /api/conversations/:id/messages`, `GET /api/conversations/:id/messages/search?q=...`, `POST /api/conversations/:id/messages`, `POST /api/conversations/:id/read`
- `PATCH /api/messages/:id`, `DELETE /api/messages/:id`, `POST /api/messages/:id/pin`, `POST /api/messages/:id/reactions`
- `GET /api/conversations/:id/attachments/:key`, `POST /api/presence`, `GET/PUT /api/preferences`, `GET /api/notifications`

Rotas privadas validam sessão. Histórico, envio e download exigem participação na conversa; alterações de grupo exigem papel de administrador. Uploads têm limite de 10 MB, extensão/MIME permitidos e verificações de assinatura para formatos binários. O processo principal abre o seletor local e grava downloads no caminho escolhido pelo jogador.

## Socket.IO

- Cliente autentica o handshake com token temporário.
- `conversation:join` só entra em sala após checar associação.
- Cliente `typing` exige participação e informa `conversation:typing` aos membros da sala.
- Servidor emite `conversation:message`, `conversation:read`, `message:updated`, `message:deleted`, `message:pinned`, `friend:request`, `friend:accepted`, `presence:changed` e `notification:new`.
- Socket.IO tenta reconectar automaticamente; desconexão remove o status online após a última conexão do usuário.

## Banco social

O banco do serviço é separado do SQLite de biblioteca e perfis locais. Tabelas: `users`, `sessions`, `friend_requests`, `friendships`, `blocks`, `conversations`, `members`, `messages`, `reactions`, `reads`, `preferences` e `reports`. Operações usam chaves estrangeiras, unicidade nas solicitações/amizades/reação/participação e persistem o arquivo SQLite após cada mutação. O schema relacional e a separação da API permitem migrar o adaptador para PostgreSQL; o servidor atual usa `sql.js` para persistência sem dependências nativas no Windows.

## Troca futura da autenticação

O social usa `SocialService` no processo principal como fronteira de identidade. A autenticação de desenvolvimento só cria sessão para os IDs semeados. A substituição futura deve trocar `accounts()` e `login()` por um provedor OAuth/email e validar tokens de acesso no Fastify, preservando os endpoints sociais, `nebula_user_id` e armazenamento cifrado. Nenhum OAuth, senha ou credencial de Steam/Discord é implementado aqui.

## Limitações desta etapa

- O backend está pronto para desenvolvimento e testes locais. Um ambiente de produção ainda precisa hospedar a API e configurar `NLAUNCHER_API_URL`; o instalador desktop não inclui uma API pública hospedada.
- Os handlers de domínio ainda estão agrupados no bootstrap `apps/api/src/server.ts`; antes da expansão online, separar Users, Friends, Conversations, Messages, Groups, Presence, Notifications e Reports em plugins Fastify independentes.
- A tela ainda não oferece visualização detalhada de perfil social, respostas a mensagens, manutenção de membros de grupo ou prévia inline de mídia. Os dados/rotas principais de grupos e mensagens já têm controle de acesso; falta completar essas interações de UI.
- O login de desenvolvimento expõe três usuários de teste e não é mecanismo de produção.
- Denúncias são persistidas, mas ainda não existe console de moderação; voz, comunidades e Nebula Spaces seguem para as fases definidas no roadmap.
- O repositório não contém um adaptador PostgreSQL em execução, Redis ou migrações de produção; a persistência social presente usa SQLite no serviço.

### Diagnóstico do launcher instalado

O cliente desktop usa `NLAUNCHER_API_URL` quando essa variável existe; sem ela, usa `http://127.0.0.1:4317`, endereço iniciado pelo script de desenvolvimento, não pelo instalador. Portanto a conta Discord local pode continuar visível enquanto amigos e mensagens ficam desconectados. O desktop agora traduz falhas de transporte em uma mensagem que identifica a API ausente e diferencia execução local de uma API hospedada. Para ativar o social no instalador é necessário publicar a API com banco persistente e definir um endereço HTTPS para builds de produção; não configure o launcher para aparentar conexão quando esse serviço não existe.
