# Fase 10 — estabilização e distribuição

## Diagnóstico e decisões

O projeto usa Electron e React no desktop, Fastify e Socket.IO na API, SQL.js/SQLite para persistência e mediasoup para mídia. O processo principal controla arquivos, atalhos, autenticação e IPC. O renderer permanece isolado e com sandbox.

Na auditoria, o backend era iniciado pelo ambiente de desenvolvimento, a gravação SQLite sobrescrevia o arquivo diretamente, o instalador não tinha a marca oficial e havia dependências antigas com alertas de segurança. O aplicativo também apresentava uma versão fixa na página Sobre. O ambiente público ainda depende de hospedagem, configuração OAuth e assinatura de código.

## Persistência e recuperação

Os bancos `nebula.sqlite` e `social.sqlite` são independentes. A gravação agora usa arquivo temporário, flush e renomeação. Na abertura, `PRAGMA quick_check` valida a imagem. Uma cópia `.bak` válida é mantida na inicialização. Se a imagem principal estiver danificada, ela é preservada com sufixo `.corrupt-*` e o backup é restaurado. Sem backup válido, o aplicativo interrompe a abertura para preservar os dados.

Antes de recuperar manualmente, feche o launcher ou a API e copie todo o diretório de dados. Restaure uma cópia válida apenas com o processo encerrado. O backup é uma fotografia da última abertura, podendo não incluir alterações da sessão atual. Mídias e anexos devem ser incluídos no backup externo.

As migrações versionadas por escopo são registradas em `schema_migrations`. Alterações são transacionais e versões futuras são recusadas. Os índices acrescentados cobrem consultas de mensagens e capturas. As tabelas legadas continuam compatíveis. SQL.js exporta o banco inteiro a cada gravação, o que limita a escalabilidade do backend.

## Produção e contas

Use um banco novo e diretórios persistentes exclusivos para produção. Nunca reutilize dados de desenvolvimento. Configure no servidor `NLAUNCHER_MODE=production`, `NLAUNCHER_SOCIAL_DB`, `NLAUNCHER_ATTACHMENT_DIR`, `NLAUNCHER_DISCORD_CLIENT_ID` e `NLAUNCHER_DISCORD_REDIRECT_URI` com callback HTTPS registrado no Discord. `NLAUNCHER_API_HOST` e `NLAUNCHER_API_PORT` controlam a escuta. Publique atrás de um proxy TLS com limites de requisição, backups e suporte a WebSocket. O servidor usa um único processo para SQLite e presença.

Instale as dependências com `npm ci` e inicie a API com `npm run start:api`. O modo de produção desativa contas de teste e limita tentativas de autenticação. A chave de desenvolvimento não deve ser distribuída. Para mídia em redes distintas configure SFU, portas UDP/TCP, STUN/TURN e credenciais temporárias conforme `docs/PHASE5.md`. A instalação atual da API usa TSX e exige dependências de desenvolvimento.

Na compilação do desktop, defina `NLAUNCHER_PUBLIC_API_URL` como origem HTTPS da API. O endereço é público e fica incorporado ao aplicativo. Sem essa variável, o instalador local não tem serviço social público configurado. O cliente instalado não usa contas de desenvolvimento. Google e email ainda não estão disponíveis.

## Compilação e atualização

Em Windows x64, execute `npm ci`, `npm test` e `npm run build -- --publish never`. Os arquivos ficam em `release/`. Execute `node scripts/verify-release.mjs` para conferir versão, SHA-512 e blockmap. O instalador NSIS permite escolher o diretório, cria atalhos e preserva os dados na desinstalação.

O atualizador consulta exclusivamente as releases públicas de `makii-7xz/NebulaLauncher`. O electron-updater verifica a integridade do download pelo manifesto. O usuário confirma a instalação e gravações ativas impedem o reinício. A instalação não ocorre automaticamente ao fechar. Sem publicador configurado, a verificação de atualizações fica desativada. Para proteção de identidade do publicador, configure assinatura Authenticode e verificação de assinatura nas instalações distribuídas. O artefato local sem certificado é não assinado.

O workflow de release exige tag correspondente à versão, testes, auditoria, URL pública configurada em `NLAUNCHER_PUBLIC_API_URL` nas variáveis do repositório e verificação do manifesto. Configure `WINDOWS_CSC_LINK` e `WINDOWS_CSC_KEY_PASSWORD` em secrets para assinar. Defina `WINDOWS_PUBLISHER_NAME` como o nome do certificado nas variáveis do repositório. O nome é incorporado ao cliente para verificar assinaturas nas atualizações. O workflow publica o instalador, seu blockmap e `latest.yml` quando uma tag válida é enviada. Não substitua releases existentes. Teste uma atualização real entre versões assinadas antes de anunciar a distribuição.

## Limitações e diagnóstico

O overlay não cobre todos os jogos em tela cheia exclusiva. Sensores indisponíveis permanecem sem valor. O monitor usa métricas nativas quando as consultas CIM falham ou excedem o tempo limite. O FPS depende de uma fonte de medição compatível. Compartilhamento de áudio e dispositivos depende do Windows e do hardware.

Se o social ficar desconectado, confirme a URL HTTPS, disponibilidade da API e callback OAuth. Se o atualizador falhar, confira a release pública, `latest.yml`, instalador e blockmap. Não inclua tokens ou arquivos de sessão em relatórios de suporte.
