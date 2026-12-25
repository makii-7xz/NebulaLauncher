# Social online de teste no Alwaysdata

O plano gratuito é destinado a uso pessoal e possui 256 MB de RAM e 1 GB de disco. Este piloto atende testes pequenos de contas, amizades e mensagens privadas. Chamadas, grupos, comunidades, anexos e compartilhamento de tela ficam desativados. Para distribuição pública com mídia, será necessário um serviço que permita os transportes UDP/TCP do SFU e do TURN. Consulte os [limites do plano](https://www.alwaysdata.com/en/offers/) antes de distribuir.

## Preparar os arquivos

Execute `node scripts/build-hosted-pilot.mjs`. Envie `release/alwaysdata-pilot/server.cjs` e `sql-wasm.wasm` ao diretório privado da conta. O bundle contém código e dependências HTTP, sem segredos. Não envie `.env`, o banco local ou as chaves de atualização.

## Configurar a hospedagem

1. Em **Web → Sites**, crie um site Node.js com Node 22 ou superior e anote a origem HTTPS atribuída.
2. Configure o comando `node /home/CONTA/nebula/server.cjs`, ajustando o caminho para o diretório dos arquivos. O serviço recebe `IP` e `PORT` do Alwaysdata.
3. Configure no ambiente do site `NEBULA_PUBLIC_ORIGIN` com a origem HTTPS, `NEBULA_DATA_DIR` com um caminho absoluto privado e gravável para banco e anexos, e `NLAUNCHER_DISCORD_CLIENT_ID` com o Client ID público da aplicação Discord.
4. No Discord Developer Portal, adicione a URL exata `https://ORIGEM/api/auth/discord/callback` aos redirects da aplicação. Mantenha Public Client habilitado. Nenhum Client Secret deve ir para o launcher.
5. Reinicie o site e consulte `/health`. O campo `voice` deve ser `false`. Não publique o banco nem os anexos como arquivos estáticos.

## Cliente de teste

Defina `NLAUNCHER_PUBLIC_API_URL` como a origem HTTPS antes de executar a compilação Electron. A variável precisa estar no ambiente do processo de build. Todos os clientes devem apontar para a mesma origem. Cada usuário entra com Discord e procura os amigos em **Social → Encontrar**. Contas locais anteriores não são migradas automaticamente.

O piloto usa SQLite em uma única instância e mantém arquivos no diretório configurado. O texto é criptografado em repouso com AES-256-GCM. O servidor consegue descriptografá-lo para participantes autorizados, portanto não há criptografia ponta a ponta. O HTTPS protege o tráfego entre cliente e servidor. A chave `message-key.bin` é criada no diretório privado e precisa de backup protegido separado do banco. Sem ela o histórico não pode ser recuperado. Faça backups privados e monitore memória e espaço. O plano gratuito pode aplicar limites de tráfego e processamento. Nenhuma release é publicada por esses scripts.
