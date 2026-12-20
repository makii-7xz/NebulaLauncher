# Fase 6 — Monitor, overlay e capturas

## Implementado

- **Nebula Monitor** consulta CPU, uso e frequência reportados pelo Windows, RAM física, placas de vídeo, uso de GPU e VRAM quando expostos pelos contadores WMI, espaço de discos, tráfego de rede e processos com CPU/memória. Atualiza em intervalo local configurável de 1 a 10 segundos e desenha um gráfico de CPU da sessão. Alertas visuais de CPU e RAM têm limites ajustáveis.
- **Overlay** é uma janela Electron separada em tela inteira, transparente, sem moldura e always-on-top. A camada escurece o jogo e organiza a sessão em painéis, com um dock inferior para Amigos, Capturas de tela, Clipes, Configurações, Mensagens e Nebula Music. `Shift+Tab` abre, alterna entre interação e passagem livre do mouse e fecha. O dock pode ser posicionado pelos quatro cantos; layouts e opacidade são configuráveis. FPS permanece indisponível sem uma fonte de medição confiável.
- **Nebula Music** abre o Spotify instalado ou o Spotify Web. A autorização Spotify, estado da faixa e controles de reprodução não estão implementados; a tela informa essa limitação em vez de exibir estado fictício.
- **Nebula Capture** usa `getDisplayMedia` e `desktopCapturer`, com menu explícito para tela ou janela. Screenshots aceitam PNG/JPG/WEBP e qualidade ajustável. A janela de capturas tem visualizador, busca, filtro por jogo/tipo/favoritos, copiar imagem, abrir, renomear, favoritar e excluir.
- **Nebula Record** grava tela/janela selecionada em WebM, até 1440p/60 FPS, com bitrate configurável. Pausa, retoma e encerra; áudio do sistema é opcional e o microfone requer autorização do Windows após seleção explícita. O indicador fica visível durante a gravação.
- **Replay circular** começa só quando o usuário ativa o buffer e escolhe a fonte. Guarda até cinco minutos em memória com limite de 300 MB e salva manualmente os últimos segundos/minutos selecionados. Desativar ou fechar a tela libera streams e buffers.
- Os quatro MP3 enviados foram instalados como toque de chamada, chamada atendida, notificação social e saída de chamada.

## Arquitetura, armazenamento e segurança

`monitor-service.ts` executa consultas WMI/PowerShell fora do renderer. O renderer recebe snapshots tipados por IPC restrito. A captura e codificação usam APIs de mídia do Chromium/Electron. O seletor nativo atual só concede uma fonte após clique explícito; não há captura silenciosa, injeção no jogo ou leitura de memória.

`capture-service.ts` guarda os arquivos em `userData/Nebula Captures` e os metadados na tabela SQLite `captures`. O renderer recebe URLs `nebula-media://capture/<id>` e IDs para operações; não recebe os caminhos de disco. Screenshots têm limite de 32 MB; gravações têm limite de 2 GB. Gravações incompletas são apagadas ao cancelar ou reiniciar.

Preferências de atualização, alertas e overlay ficam na tabela `runtime_settings`. Preferências de formato/qualidade e áudio de gravação ficam no localStorage local do Electron.

## Limitações intencionais

- O Windows e alguns drivers não fornecem temperaturas/frequência por uma API sem driver privilegiado. Esses campos aparecem como “Não disponível”. Neste computador o uso de GPU e VRAM foram lidos, mas a temperatura não estava exposta.
- FPS, frametime, média, mínimo e 1% low não são inferidos de carga de GPU. Não há medição de FPS para jogos externos sem uma fonte confiável de frame presentation. O overlay indica “Não disponível”. O PresentMon usa ETW e pode ser integrado futuramente como ferramenta assinada/distribuída e testada, sem injetar DLL no jogo.
- Always-on-top é uma janela normal do Windows. Pode aparecer em jogos em janela e sem borda, mas tela cheia exclusiva, anti-cheat, drivers e políticas do jogo podem escondê-la ou bloqueá-la. Não há promessa de compatibilidade universal.
- A gravação atual salva WebM. Captura por região, conversão MP4, layouts com cor/widget customizados e controles de chamada ainda não estão disponíveis. Mensagens no dock abrem a seção existente do launcher; o painel não reproduz conversas dentro do overlay. O Spotify ainda não está vinculado. O replay é limitado por RAM e pode manter menos tempo em vídeo de bitrate muito alto.
- O áudio loopback depende do suporte do Windows/Electron/driver. A gravação do microfone só começa quando o usuário marca a opção e concede permissão.

## Testes

- `npm run typecheck` passou.
- `npm test` passou com 17 testes, incluindo quatro testes de captura e armazenamento restrito.
- Uma leitura real do Windows encontrou CPU, RAM, dois discos, oito processos monitorados e NVIDIA GeForce RTX 2060 com uso/VRAM informados pelos contadores do sistema. Temperatura não estava disponível.
- O seletor de fonte, captura física de tela, gravação de áudio real e compatibilidade com jogos não foram validados com um jogo aberto nesta execução. Esses casos exigem teste manual em Windows 10/11, janela e tela cheia sem borda.

## Fontes técnicas

- [Electron desktopCapturer e fontes de tela/janela](https://www.electronjs.org/docs/latest/api/desktop-capturer)
- [Electron setDisplayMediaRequestHandler](https://www.electronjs.org/docs/latest/api/session#sessetdisplaymediarequesthandlerhandler-opts)
- [Electron BrowserWindow always-on-top](https://www.electronjs.org/docs/latest/api/browser-window#winsetalwaysontopflag-level-relativelevel)
- [PresentMon e ETW](https://github.com/GameTechDev/PresentMon)
- [systeminformation v6 — documentação](https://systeminformation.io/v6/graphics.html) (não adotado: a documentação consultada descreve v6 como release candidate e suporte Windows parcial; esta implementação usa WMI nativo e retorna indisponibilidade quando o driver não expõe um valor).

## Atualizações automáticas

O cliente usa `electron-updater` em versões empacotadas: consulta ao iniciar e ao voltar o foco (com intervalo mínimo de quatro horas), baixa a atualização disponível em segundo plano e oferece reinício quando o download termina. O NSIS mantém o modo instalador por usuário. O renderer recebe somente estados tipados por IPC; a instalação exige ação explícita do usuário e também é aplicada ao sair depois de aceita.

O feed aponta para o repositório público `makii-7xz/NebulaLauncher`. `.github/workflows/release.yml` gera e publica instalador NSIS, `latest.yml` e blockmap em cada tag `v*`, usando `GITHUB_TOKEN` com permissão de conteúdo. A primeira versão com updater é `0.1.1`; instalações `0.1.0` precisam receber essa versão manualmente antes dos updates automáticos. O fluxo precisa de um primeiro push e da tag `v0.1.1` para validar a distribuição real.
