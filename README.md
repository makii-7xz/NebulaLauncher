# Nebula Launcher

**Seus jogos. Sua comunidade. Seu universo.**

Aplicativo Windows em Electron, React e TypeScript. As Fases 1 e 2 oferecem biblioteca de jogos, inicialização de executáveis e perfis locais personalizados. As Fases 3 e 4 adicionam amigos, mensagens, grupos, servidores e comunidades via API local de desenvolvimento.

O projeto também inclui voz, monitoramento, capturas, Spaces e progressão. Consulte [a Fase 10](docs/PHASE10.md) para distribuição, configuração da API pública, atualização e recuperação de dados. O instalador local sem API pública configurada não oferece acesso social online.

Consulte o [guia de implantação online](docs/ONLINE_DEPLOY.md) para configurar a hospedagem e conectar computadores diferentes.

O módulo Nubi e a configuração opcional do Gemini estão documentados na [Fase 11](docs/PHASE11.md).

## Requisitos

- Windows 10/11
- Node.js 20.19+ ou 22.12+ (validado neste workspace com Node.js 24.14.0)
- npm 10+

## Instalar e executar

```powershell
npm install
npm run dev
```

Para gerar o instalador Windows NSIS:

```powershell
npm run build -- --publish never
node scripts/verify-release.mjs
```

Para validar tipos e executar os testes locais:

```powershell
npm run typecheck
npm run test
```

O instalador e os artefatos são gravados em `release/`. SQLite é executado via WebAssembly, sem compilação nativa.

## Uso

Na Biblioteca, selecione **Adicionar jogo** e escolha o `.exe` do jogo. O Nebula não move nem apaga esse arquivo. Use o cartão para iniciar ou abrir os detalhes, onde é possível editar nome, categoria, descrição e argumentos. Entradas com executável movido ou ausente mostram erro e podem ser removidas sem apagar arquivos.

Perfil, configurações, biblioteca e atividade ficam no banco SQLite `nebula.sqlite`, dentro da pasta de dados do usuário do Electron. Não há conta, sincronização ou serviço online na Fase 1.

O perfil da Fase 2 também mantém avatares e banners em `profile-media/` dentro dessa pasta. O editor salva identidade, widgets, aparência e privacidade localmente. GIFs são guardados sem recodificação.

## Social da Fase 3

`npm run dev` inicia a API social e o launcher com quatro contas de desenvolvimento. Para testar Discord localmente, crie `.env` a partir de `.env.example`, defina `NLAUNCHER_DISCORD_CLIENT_ID` e mantenha o redirect `http://127.0.0.1:4317/api/auth/discord/callback` registrado no Developer Portal. A autenticação usa PKCE e não precisa de Client Secret no desktop. `npm run dev:multi` abre duas instâncias independentes para testar recursos sociais entre contas. Os dados sociais ficam em `data/social.sqlite` e `data/attachments`, separados da biblioteca local. Consulte [docs/PHASE3.md](docs/PHASE3.md), [docs/PHASE4.md](docs/PHASE4.md) e [docs/IDENTITY_ROLLOUT.md](docs/IDENTITY_ROLLOUT.md).

O backend atual é para desenvolvimento e testes. Para distribuir social online, hospede `apps/api` e configure `NLAUNCHER_API_URL` e callbacks HTTPS. Google e login por email ainda não estão implementados.

## Estrutura

- `apps/desktop/src/main`: Electron, SQLite, diálogos e inicialização dos jogos.
- `apps/desktop/src/preload`: interface IPC tipada e restrita.
- `apps/desktop/src/renderer`: telas React e sistema visual.
- `apps/desktop/src/main/social-service.ts`: sessão social protegida, chamadas REST e Socket.IO.
- `apps/api/src/server.ts`: API social, comunidades, persistência e eventos realtime.
- `apps/api/src/server.test.ts`: integração de contas, mensagens, grupos, comunidades, permissões e persistência.
- `apps/desktop/src/renderer/CommunitiesExperience.tsx`: descoberta, canais, mensagens e administração de servidores.
- `packages/shared`: contratos compartilhados.
- `docs`: arquitetura, roadmap e escopo.

## Limitações atuais

Catálogos online das lojas, contagem de processos iniciados externamente, voz, overlay e monitoramento não estão disponíveis. O tempo é atualizado ao encerrar um processo iniciado pelo Nebula. O serviço social ainda precisa de hospedagem e autenticação de produção para funcionar fora do ambiente de desenvolvimento. Comunidades não oferecem canais de voz nesta fase.


## Personalização e descoberta local

Em Perfil → Editar perfil → Widgets, adicione uma ou mais vitrines de arte. Cada arquivo fica em profile-media. O tamanho compacto usa a coluna lateral. O editor mantém as imagens originais, inclusive GIF. A aparência do perfil continua local e independente do tema do aplicativo e da identidade social.

A abertura do aplicativo e o comando Buscar jogos instalados consultam libraryfolders.vdf e os manifestos ACF da Steam, além de arquivos .item da Epic. As entradas automáticas usam os protocolos dos clientes oficiais. O launcher procura arte no cache local da Steam e usa ícones de executáveis quando disponíveis. Trocar capa salva uma cópia local. A tabela ignored_games impede que a busca restaure entradas removidas. A inclusão manual por executável continua disponível.

O tempo de jogos manuais usa a duração do processo. Para Steam, o launcher consulta o indicador Running do cliente Windows enquanto o Nebula está aberto. A Epic não fornece essa medição nesta integração.

Jogos em comum com amigos é opcional e fica no fim do perfil. A API local armazena em shared_libraries hashes dos nomes normalizados, por conta. Esses hashes permitem reconhecer títulos conhecidos. O GET /api/library informa a preferência, o PUT /api/library substitui ou remove a lista do usuário autenticado e o GET /api/library/friends filtra amizades e bloqueios. A comparação de nomes pode falhar para títulos renomeados ou edições diferentes. Sem conexão, alterações de privacidade precisam ser sincronizadas ao reconectar.
