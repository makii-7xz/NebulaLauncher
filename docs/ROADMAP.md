# Roadmap

## Fase 1 — Fundação (concluída)

- [x] Arquitetura inicial documentada.
- [x] Roadmap e limites funcionais documentados.
- [x] Janela Electron e navegação.
- [x] Home, biblioteca, detalhes, perfil e configurações.
- [x] Persistência local de jogos e preferências.
- [x] Adição manual e inicialização de executáveis.
- [x] Atividade e tempo de jogo local.

## Fase 2 — Identidade (concluída localmente)

- [x] ID local estável e username exclusivo.
- [x] Perfil visual, mídia local, widgets e privacidade.
- [x] Persistência e migração do perfil da Fase 1.
- [ ] Contas, autenticação e perfis online (escopo futuro; provedores serão definidos em especificação própria).

## Fase 3 — Social

- [x] API Fastify, persistência social SQLite separada e Socket.IO com sessão temporária.
- [x] Solicitações, amizades, bloqueios, conversas, grupos e anexos.
- [x] Presença, mensagens ao vivo, histórico, reações, edição, exclusão, fixação e indicadores de digitação/leitura.
- [x] UI de amigos e mensagens, preferências de notificação e testes de API/socket.
- [ ] Hospedar backend compartilhado para distribuição e substituir login temporário por autenticação de produção.

## Fase 4 — Comunidades (implementada; consultar `PHASE4.md`)

- [x] Servidores, membros, descoberta, privacidade, personalização e transferência de propriedade.
- [x] Categorias, canais de texto/anúncios/fórum e ACLs por canal.
- [x] Cargos múltiplos, hierarquia e autorização no backend.
- [x] Convites limitados, revogáveis e com expiração.
- [x] Mensagens de canal, anexos, reações, pins, respostas, threads, busca e eventos realtime.
- [x] Moderação, denúncias e auditoria.
- [x] Testes de integração para quatro usuários, acesso privado e reinicialização da API.
- [ ] Hospedar API compartilhada e migrar persistência de desenvolvimento SQLite para PostgreSQL antes da distribuição online.

## Fase 5 — Comunicação (implementada; consultar `PHASE5.md`)

- [x] Chamadas de voz individuais e grupos com SFU mediasoup.
- [x] Canais de voz, permissões, controles de áudio e compartilhamento de tela.
- [x] Quatro processos Electron verificados com tráfego de mídia local real.
- [ ] Hospedar SFU/TURN e validar em redes externas.

## Fase 6 — Desempenho (implementação local; consultar `PHASE6.md`)

- [x] Monitoramento de hardware Windows e alertas locais.
- [x] Overlay Electron com atalho global configurável.
- [x] Screenshots, gravação WebM, biblioteca e replay circular consentido.
- [x] Sons de chamada e notificação enviados pelo usuário.
- [ ] Validar captura real e overlay com jogos em janela e sem borda.
- [ ] Integrar e validar telemetria de FPS por PresentMon.

## Fase 7 — Modding

Gerenciador de mods, perfis e integrações autorizadas.

## Fase 8 — Nebula Spaces

Atividades compartilhadas, eventos, classificações e histórico de partidas.

Implementação local e limites operacionais documentados em [PHASE8.md](PHASE8.md).

## Fase 9 — Gamificação e integrações

XP, conquistas, missões, rankings, cosméticos e consulta pública Steam. Consulte [PHASE9.md](PHASE9.md) para os limites da vinculação de contas e da integração Epic.

## Fase 10 — Lançamento

Validação, otimização, instalador, atualização automática e documentação de operação.

