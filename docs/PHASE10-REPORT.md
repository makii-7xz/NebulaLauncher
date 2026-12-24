# Relatório técnico da Fase 10

## Resultado

O instalador Windows x64 0.1.3 foi compilado localmente em `release/NebulaLauncher-Setup-0.1.3.exe`. O manifesto e o blockmap acompanham o instalador. O executável local é **não assinado** e não foi publicado.

## Diagnóstico e correções

- A gravação SQLite sobrescrevia diretamente o arquivo. Foram adicionados substituição atômica, validação na abertura, backup de inicialização e migrações versionadas.
- A distribuição dependia do ambiente de desenvolvimento. Foi criado um modo de API de produção que desativa contas de teste e exige configuração Discord e banco persistente. O endereço HTTPS público é incorporado durante a compilação.
- O instalador não usava a marca oficial. O logo foi aplicado à janela, barra lateral, página Sobre, ícone do executável e instalador.
- Dependências antigas apresentavam alertas. Electron, builder, Vite, Vitest, esbuild e updater foram atualizados. Overrides corrigem versões transitivas de `semver`, `tar` e `minimatch`.
- A cópia de imagens foi adaptada à API de clipboard do Electron atualizado. Capturas agora validam a assinatura do formato recebido.
- O monitor passou a usar métricas nativas quando consultas CIM falham. Sensores indisponíveis não recebem valores inventados.
- As páginas pesadas passaram a carregar sob demanda. A versão exibida é obtida do pacote.
- O atualizador exige configuração de publicador, confirma a instalação e impede reinício durante gravações. O workflow exige testes, auditoria, manifesto íntegro e assinatura válida.

## Validação executada

- `npm run typecheck` e compilação Windows NSIS passaram no Windows 10 x64.
- `npm test` passou com 31 testes em 9 arquivos, incluindo recuperação SQLite, permissões, produção, perfis, Spaces e progressão. Um teste de persistência excedeu o limite padrão de cinco segundos em uma execução. O limite específico foi ampliado para acomodar gravações síncronas e o teste passou na repetição.
- `npm run test:voice` passou com quatro processos Electron, áudio e vídeo decodificados, controles e permissões. Os dispositivos de teste eram virtuais e as instâncias estavam na mesma máquina.
- `npm run test:monitor` passou com dados reais de CPU, RAM, discos, GPU, processos e rede. Temperaturas e frequência da GPU estavam indisponíveis neste ambiente.
- `node scripts/verify-release.mjs` confirmou versão, SHA-512 e presença do blockmap.
- `node scripts/packaged-smoke.mjs` verificou marca, navegação e persistência após reiniciar o aplicativo empacotado com dados isolados.
- `npm audit --audit-level=high` informou zero vulnerabilidades na árvore instalada no momento do teste.

## Medição de monitoramento

Três amostras levaram 5.739, 4.254 e 4.449 ms. O processo Node do teste usou 78 ms de CPU e terminou com 63 MiB de RSS. A medição exclui CPU e memória dos processos PowerShell e Electron. Não permite concluir o consumo total em jogos. As consultas CIM continuam relativamente lentas nesta máquina.

## Arquivos e módulos principais

Arquivos novos incluem `assets/nebula-logo.png`, `assets/nebula.ico`, `assets/installer-sidebar.bmp`, `apps/desktop/public/brand/nebula.png`, `packages/shared/src/database-file.ts` e seu teste, `apps/api/src/production.test.ts`, `apps/desktop/postcss.config.cjs`, `scripts/build-electron.mjs`, `scripts/verify-release.mjs`, `scripts/packaged-smoke.mjs`, `scripts/monitor-benchmark.mts` e a documentação da Fase 10.

Foram alterados o processo principal, serviços de captura, monitoramento e social, `App.tsx`, estilos, configuração Vite, API social e testes, scripts de desenvolvimento e monitoramento, `package.json`, `package-lock.json`, README e workflow de release. Alterações anteriores das fases 8 e 9 foram preservadas.

## Pendências e bloqueios

- Assinatura de produção, API HTTPS pública e credenciais Discord precisam ser configuradas. O instalador local não inclui endereço público da API e não verifica atualizações sem publicador configurado.
- A instalação e desinstalação NSIS no sistema, atualização entre versões assinadas, Windows 11, jogos reais em tela cheia e comunicação entre redes diferentes não foram validados nesta execução.
- A revisão visual automatizada cobriu navegação e marca no aplicativo empacotado. Ainda falta revisão manual completa de todas as resoluções e recursos de acessibilidade.
- A medição de consumo exclui processos filhos. Recomenda-se medir o launcher completo durante jogos e gravações.
- O backend SQL.js utiliza uma única instância e exporta o banco inteiro. Antes de escalar para muitos usuários, será necessário migrar a persistência e a presença para infraestrutura apropriada.
- A release pública não foi criada. Configure o workflow descrito em [PHASE10.md](PHASE10.md) e valide uma atualização assinada antes de distribuir.
