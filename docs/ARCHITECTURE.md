# Arquitetura do Nebula Launcher

## Escopo atual

A Fase 1 é um aplicativo Windows local-first. O renderer não recebe acesso direto a Node.js nem ao sistema de arquivos. O processo principal Electron valida pedidos IPC e coordena persistência, diálogos nativos e inicialização de jogos.

## Componentes

- `apps/desktop/src/main`: ciclo de vida da janela, IPC, banco local e serviços do sistema.
- `apps/desktop/src/preload`: ponte pequena e tipada exposta como `window.nebula`.
- `apps/desktop/src/renderer`: interface React em pt-BR e estado de apresentação.
- `packages/shared`: contratos TypeScript compartilhados entre renderer e desktop.
- `docs`: decisões e escopo por fase.

## Fluxo de dados

O renderer chama métodos nomeados da ponte preload. O processo principal valida payloads e responde com contratos serializáveis. SQLite guarda perfil local, preferências e biblioteca. Caminhos de jogos são escolhidos por diálogo nativo; o renderer não pode ler arquivos arbitrários. A inicialização usa `shell.openPath` somente após validação de executável e captura de falhas.

## Segurança

Context isolation habilitado, Node integration desabilitado, sandbox do renderer habilitado e navegação externa bloqueada. IPC usa canais fixos e validação no processo principal. Nenhuma credencial é necessária na Fase 1. O processo de jogo recebe apenas o executável configurado e argumentos locais.

## Persistência

SQLite local fica no diretório de dados do usuário, fora do repositório. `sql.js` executa SQLite via WebAssembly para não depender de compilação nativa no Windows. O banco é exportado para disco após mutações. O schema é inicializado pelo processo principal. Bibliotecas indisponíveis ou bancos incompatíveis devem produzir erro explícito, sem fabricar dados.

## Identidade e perfis (Fase 2)

`ProfileService` isola o modelo de identidade da autenticação e dos provedores. `profile_identity` contém o ID `nebula_…` imutável, username local exclusivo, nome de exibição, status e criação. `profile_details` guarda bio, referências de avatar/banner e enquadramento. `profile_appearance` guarda JSON versionável da aparência; `profile_widgets` persiste cada bloco e suas opções; `profile_privacy` guarda os controles de exibição. Configurações extensíveis ficam em JSON validado, enquanto identidade e ordenação continuam relacionais.

As tabelas novas são adicionadas sem apagar a tabela `profile` legada. A primeira inicialização migra username, biografia e status legado para uma identidade local. Mídia escolhida pelo diálogo nativo é validada por assinatura, extensão, tamanho e dimensões, copiada para `userData/profile-media` com nome aleatório e referenciada pelo banco. Substituir ou remover uma imagem não apaga o arquivo anterior. O renderer recebe apenas URLs de imagem derivadas pelo serviço; não recebe acesso arbitrário ao sistema de arquivos.

Contas online futuras podem associar uma chave remota ao `user_id` local por uma camada de serviço própria. Nenhum fluxo ou credencial de provedor é criado nesta fase.

## Serviço social (Fase 3)

`apps/api` hospeda Fastify e Socket.IO em processo separado. A API usa um SQLite social em `data/social.sqlite`; dados privados não são guardados somente no banco local do desktop. Cada requisição REST e handshake Socket.IO valida uma sessão; conversas e salas Socket.IO verificam membros no servidor. Uploads e downloads passam pelo serviço, com limite e validação de tipo. O processo principal do Electron gerencia token cifrado com `safeStorage`, seleciona arquivos e fornece somente chamadas IPC tipadas e permitidas ao renderer. `SocialExperience` apresenta estados de conexão e consome eventos por uma assinatura limitada do preload.

`npm run dev` cria uma instância de API e desktop. `npm run dev:multi` cria um backend compartilhado e duas janelas com `userData` separado, permitindo logar contas de teste distintas. O orquestrador gera uma chave de desenvolvimento efêmera. A API atual persiste com `sql.js`; a troca futura para PostgreSQL exige adapter e migrações de produção. Redis não é necessário para o modo de desenvolvimento de uma instância da API.

Google/Discord OAuth e login por email ficam fora desta fase. A fronteira `SocialService` separa a sessão temporária dos módulos sociais. O instalador não inclui nem hospeda um servidor público: ambientes de produção precisam implantar a API e definir URL e autenticação apropriadas.

## Comunidades (Fase 4)

Servidores, membros, cargos, associações de cargos, banimentos, categorias, canais, ACLs por canal, convites, mensagens, reações, threads, moderação, denúncias e auditoria são persistidos no SQLite do serviço social. A API mantém a autorização como fonte de verdade: calcula permissões a partir dos cargos armazenados, da hierarquia, da propriedade do servidor e das substituições de canal. O renderer não envia permissões efetivas; solicita operações e recebe `403` quando a sessão não tem autoridade. Acesso a salas Socket.IO e entrega de mensagens também revalidam membro e visibilidade do canal.

Mensagens de comunidade usam tabelas próprias para preservar o escopo servidor/canal/thread, sem misturar conversas privadas da Fase 3. Anexos permitidos passam pelo backend com validação de assinatura e limite de 10 MB; ícones e banners usam chaves aleatórias, limites próprios e leitura autenticada. Os registros de auditoria são gravados junto às mutações administrativas. O catálogo de descoberta retorna apenas servidores públicos, e a prévia de servidor não concede acesso aos canais.

A interface da Fase 4 está em `CommunitiesExperience.tsx`; a lógica REST, Socket.IO e as rotas Fastify ainda residem nos serviços existentes (`SocialService` e `apps/api/src/server.ts`) para reutilizar a sessão e a persistência compartilhadas. Uma futura extração em módulos de domínio poderá manter esses contratos. Voice channels/WebRTC seguem fora do escopo.


## Mídia e biblioteca

O processo principal controla nebula-media, que só serve imagens cadastradas no cache de jogos ou arquivos de mídia do perfil com nomes gerados pelo aplicativo. O renderer não fornece caminhos de leitura. Os widgets de arte usam o JSON de profile_widgets e o mesmo validador de imagens do banner. As URLs são reconstruídas ao carregar o perfil.

A descoberta local fica em discovery.ts. Cada jogo importado recebe um endereço de inicialização da loja como referência. O processo principal só o abre se corresponder a um manifesto encontrado na varredura corrente. A integração opcional de biblioteca com amigos está descrita no README.
