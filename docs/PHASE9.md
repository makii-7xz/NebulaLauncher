# Fase 9 — Progressão e integrações

## Funcionamento

O módulo social da API mantém a progressão por conta no SQLite existente. O registro de XP contém origem, valor, horário da atividade e horário do registro. As origens são derivadas dos registros existentes de amizades, comunidades, mensagens em comunidades, Spaces, atividades e inscrições. O cliente não envia valores de XP.

As regras começam na data de ativação registrada em `progress_meta`. A implantação não concede XP retroativo. A biblioteca local e a presença informada pelo cliente não geram XP porque o servidor não consegue verificar a execução de jogos.

As regras, limites diários, conquistas, missões, catálogo e temporadas ficam em `apps/api/src/progression-config.ts`. O nível começa em 1. A primeira faixa exige 100 XP e cada faixa seguinte exige 50 XP adicionais. Missões diárias renovam à meia-noite e semanais às segundas, no fuso `America/Sao_Paulo`. Missões permanentes e especiais são concluídas uma vez.

O serviço reconcilia os registros após operações existentes, ao abrir a progressão e periodicamente para usuários conectados. Recompensas possuem origem única. Itens desbloqueados podem ser equipados por categoria e alteram a apresentação do perfil sem sobrescrever a personalização local.

## Dados e serviços

As tabelas novas são `progress_meta`, `progress_users`, `progress_ledger`, `progress_achievements`, `progress_missions`, `progress_cosmetics`, `progress_levels`, `progress_notices`, `progress_ranks`, `progress_platform_refs` e `progress_platform_catalog`.

As rotas sob `/api/progression` fornecem visão geral, histórico paginado, preferências, seleção de conquistas, equipamento, rankings e catálogo de plataformas. O evento `progress:changed` atualiza a interface. As notificações usam `notification:new` e o armazenamento social existente.

Rankings permitem filtros por métrica, amigos, período e temporada. A participação pública é opcional. O serviço registra uma posição diária de XP global para participantes públicos e também guarda posições consultadas para outros filtros. Temporadas são opcionais e são definidas em `progressionConfig.seasons` com datas ISO em UTC. Sem configuração, a interface informa que não há temporadas.

## Plataformas

A detecção local de instalações Steam e Epic continua em `apps/desktop/src/main/discovery.ts`.

A consulta Steam usa `ISteamUser/GetPlayerSummaries` e `IPlayerService/GetOwnedGames`. O usuário informa um SteamID64 e pode salvar e atualizar uma referência pública e o catálogo retornado. A referência não comprova propriedade da conta. Uma biblioteca privada pode não ser retornada. O catálogo externo não cria executáveis locais nem concede licenças.

Para habilitar a consulta, configure `NLAUNCHER_STEAM_WEB_API_KEY` somente no ambiente do processo da API. Sem a chave, a interface informa a indisponibilidade. Não inclua essa variável em arquivos de configuração distribuídos com o desktop.

A vinculação verificada por Steam OpenID ainda não está integrada. A Epic disponibiliza EOS Account Services e Ecom para produtos configurados no Developer Portal. A consulta de propriedade depende do produto, das permissões e do consentimento. A interface mostra as instalações locais e não oferece um vínculo Epic fictício.

Referências oficiais

- [Steam Web API e OpenID](https://steamcommunity.com/dev)
- [Steam IPlayerService](https://partner.steamgames.com/doc/webapi/iplayerservice)
- [Epic Account Services](https://dev.epicgames.com/docs/epic-online-services/accounts-and-social/eos-epic-account-services/auth-interface/auth-guide/auth-intro)
- [Epic Ecom](https://dev.epicgames.com/docs/epic-games-store/services/ecom/ecom-overview)

## Operação e limites

O serviço social existente precisa estar disponível. A configuração local do projeto atende uma instância da API. Para uso público com múltiplas réplicas, o armazenamento e os agendamentos precisarão de infraestrutura compartilhada. A API externa real depende de uma chave Steam válida e da visibilidade do perfil. O teste automatizado do provedor utiliza respostas controladas.

Execute `npm run typecheck`, `npm test` e `npm run build:electron` para verificar o projeto. A suíte de progressão cobre curva de níveis, calendários, recompensas, renovação, conquistas, inventário, rankings, persistência e respostas da consulta Steam.
