# Fase 8 — Nebula Spaces

## Organização

Spaces utiliza a comunidade existente como base. O identificador do Space é o identificador do servidor. Membros, cargos, canais, mensagens, convites e permissões continuam sendo administrados pelos serviços da Fase 4. Associar uma comunidade existente mantém seus dados. Desassociá-la remove a configuração específica de Spaces e preserva a comunidade.

O módulo `apps/api/src/spaces.ts` registra os recursos específicos da fase. Os contratos ficam em `packages/shared/src/spaces.ts`. A interface está em `apps/desktop/src/renderer/SpacesExperience.tsx`, com estilos em `spaces.css`. O processo principal encaminha apenas as rotas necessárias pelo serviço social existente.

## Dados

O SQLite social existente recebe as tabelas abaixo.

| Tabela | Conteúdo |
| --- | --- |
| space_profiles | Regras, categoria e associação ao servidor |
| space_rooms | Tipo de sala associado a um canal existente |
| space_favorites | Spaces favoritos por usuário |
| space_invitations | Convites direcionados e estado de resposta |
| space_items | Atividades, eventos e competições |
| space_enrollments | Inscrições, fila de espera e lembretes |
| space_results | Pontos, referência informada, autor e data de cada registro |
| space_history | Histórico de operações e atividades |

Datas são armazenadas em UTC e apresentadas no horário local. A ordem de inscrição determina a lista de espera. Quando uma vaga é liberada, a próxima inscrição é promovida. Os resultados preservam os registros anteriores e a classificação considera o registro mais recente de cada participante por competição. A referência é informada pelo organizador e não é verificada automaticamente em plataformas de jogos.

## API e eventos

As operações usam a sessão social existente.

| Método e rota | Uso |
| --- | --- |
| GET, POST /api/spaces | Descoberta, listagem, criação ou associação |
| GET, PATCH, DELETE /api/spaces/:id | Detalhes, edição e exclusão ou desassociação |
| PUT /api/spaces/:id/favorite | Favorito |
| POST /api/spaces/:id/join ou /leave | Entrada e saída |
| POST /api/spaces/:id/invitations | Convite para amigo |
| POST /api/spaces/invitations/:id/accept ou /decline | Resposta ao convite |
| POST /api/spaces/:id/rooms | Criar sala |
| PATCH, DELETE /api/spaces/:id/rooms/:roomId | Editar ou excluir sala |
| POST /api/spaces/:id/items | Criar atividade, evento ou competição |
| PATCH /api/spaces/:id/items/:itemId | Editar registro |
| PUT /api/spaces/:id/items/:itemId/participation | Inscrição, cancelamento e lembrete |
| GET /api/spaces/:id/items/:itemId/participants | Participantes |
| GET, POST /api/spaces/:id/items/:itemId/results | Consultar ou registrar resultados |

O Socket.IO utiliza `spaces:changed` para atualizar a interface dos membros. Mensagens usam `server:channel:join` e `server:message`. Convites e lembretes usam `notification:new`. As chamadas reutilizam o fluxo de comunicação existente.

## Operação e limites

O serviço social precisa estar em execução e acessível a todos os participantes. A configuração padrão do projeto usa um serviço local de desenvolvimento. Para uso público, é necessário hospedar a API social e disponibilizar a infraestrutura de identidade e mídia já utilizada pelo launcher. Esta fase não publica infraestrutura nem altera o login Discord.

Os lembretes e mudanças de estado são processados a cada minuto enquanto a API está ativa. Para produção com múltiplas réplicas, será necessário um agendador compartilhado e armazenamento transacional apropriado. O SQLite atual é destinado a uma instância da API.

A seleção de jogo e a imagem opcional são informadas pelo organizador. Recomendações priorizam jogos correspondentes à biblioteca local. A apresentação e as conversas aproveitam as comunidades existentes. A referência visual utiliza uma lista lateral de salas e painéis de membros no estilo de plataformas sociais.

## Verificação

Execute `npm run typecheck`, `npm test` e `npm run build:electron`. O teste de integração de Spaces inicia uma API, usa quatro sessões independentes e um cliente Socket.IO real, troca mensagens, cria inscrições e resultados e reabre o banco persistido.
