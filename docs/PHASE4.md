# Fase 4 — Servidores e comunidades

## Implementação

A seção **Comunidades** está conectada à API social já existente. Ela inclui descoberta e prévia pública, criação e administração de servidores, entrada/saída, membros, canais, cargos, convites, mensagens e moderação. O estado local de cada instância do Electron mantém apenas a sessão; os dados compartilhados ficam no SQLite do backend.

### Persistência

O schema social adiciona `servers`, `server_members`, `server_roles`, `server_member_roles`, `server_bans`, `server_categories`, `server_channels`, `server_channel_roles`, `server_invites`, `server_threads`, `server_messages`, `server_reactions`, `server_moderation`, `server_audit` e `server_reports`. Identificadores são gerados no backend. Assets ficam no diretório de anexos do serviço e são referenciados por chave aleatória no banco.

### REST

Todas as rotas abaixo exigem sessão temporária válida. O backend confere associação, permissão, hierarquia e escopo do recurso antes de cada mutação ou leitura privada.

- `GET /api/servers`, `GET /api/discovery/servers`, `POST /api/servers`
- `GET/PATCH/DELETE /api/servers/:id`, `POST /api/servers/:id/transfer`, `/join`, `/leave`, `/assets`
- `GET /api/servers/:id/members`, `/audit`, `/moderation`, `/reports`, `/bans`
- `POST/PATCH/DELETE /api/servers/:id/roles`, `PUT .../members/:userId/roles`
- `POST/PATCH/DELETE /api/servers/:id/categories`
- `POST/PATCH/DELETE /api/servers/:id/channels`, `PUT/GET .../channels/:channelId/permissions/:roleId`
- `POST/GET/DELETE /api/servers/:id/invites`, `POST /api/invites/:code/accept`
- `GET/POST .../channels/:channelId/messages`, busca, anexos, edição, exclusão, pin, reações e threads
- `POST .../members/:userId/{kick,ban,unban,mute,warn}`; `POST/PATCH .../reports`

Mensagens de canal aceitam texto e anexos PNG/JPG/WEBP/GIF/PDF/TXT/ZIP, limitados a 10 MB e verificados no backend. Ícone/banner aceita formatos de imagem com limite de 5/10 MB. Não há canal de voz.

### Socket.IO

- `server:channel:join(serverId, channelId, ack)` entra somente se o usuário for membro autorizado e puder ver o canal.
- `server:channel:typing(serverId, channelId, typing)` transmite digitação após validação de associação e `sendMessages`.
- `server:message` transmite mensagens a membros com acesso vigente ao canal; a elegibilidade é reavaliada no envio.
- `server:typing` informa digitação no canal autorizado.

O cliente usa a reconexão já configurada pelo Socket.IO. Depois de conectar, a tela selecionada reentra no canal e recarrega seu histórico da API.

### Autorização

As permissões são armazenadas por cargo; cada membro pode ter vários cargos. O dono tem autoridade administrativa máxima. Para operações administrativas, cargos do ator precisam superar a hierarquia do cargo/alvo. ACL por canal pode conceder ou negar acesso com base nos cargos. Canais privados têm negação padrão para o cargo `Membro`; o dono pode conceder visibilidade a cargos específicos. Nenhum campo de permissão enviado pelo renderer é tratado como autoridade.

### Execução e validação

```powershell
npm install
npm run dev
npm run dev:multi
npm run typecheck
npm test -- --run
npm run build
```

`dev:multi` abre duas janelas independentes conectadas à mesma API; use contas temporárias diferentes. Os testes automatizados criam quatro sessões independentes e cobrem criação de servidor/canal/cargo, convites, ACL privada, mensagens Socket.IO, denúncias, kick, auditoria, revogação/expiração de convites e persistência após reiniciar a API.

## Limitações conhecidas

- O backend de desenvolvimento ainda usa SQLite/`sql.js`; não há serviço público hospedado nem migração PostgreSQL de produção.
- A autenticação temporária continua sendo usada. OAuth Google/Discord e contas por email não fazem parte desta fase.
- A API social permanece concentrada em `apps/api/src/server.ts`; a interface da Fase 4 está em `apps/desktop/src/renderer/CommunitiesExperience.tsx`. A separação por domínio é documentada para extração gradual sem quebrar contratos.
- Denúncias são persistidas e podem ser revisadas/resolvidas pela administração do servidor; não existe equipe global de confiança e segurança.
- Threads são persistentes e associadas a uma mensagem/canal; recursos de voz, vídeo e streaming continuam na Fase 5 ou posteriores.
- O teste de realtime usa clientes Socket.IO de sessões distintas contra a mesma API; o fluxo `dev:multi` permite validar manualmente as duas janelas Electron.
