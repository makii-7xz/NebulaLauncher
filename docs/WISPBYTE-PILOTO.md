# Piloto social no Wispbyte

O piloto compartilha contas Discord, amizades e mensagens privadas. Chamadas, espaços, grupos e anexos estão desativados. A criptografia AES-256-GCM protege o texto armazenado no servidor. O servidor possui a chave e pode ler as mensagens, portanto não há criptografia ponta a ponta.

O cliente recebe a origem HTTPS durante a compilação por `NLAUNCHER_PUBLIC_API_URL`. A origem do piloto é `https://nebula-social-7b6ec660.wispbyte.app`. O URI de retorno registrado no aplicativo Discord termina em `/api/auth/discord/callback`.

Para preparar os arquivos execute `node scripts/build-wispbyte-pilot.mjs https://nebula-social-7b6ec660.wispbyte.app`. O script lê somente o Client ID público do Discord em `.env` e gera os arquivos em `release/wispbyte-pilot`. Envie `index.js`, `server.cjs` e `sql-wasm.wasm` ao diretório raiz do servidor Node.js 22. O diretório `nebula-data` é criado no servidor e contém o banco e a chave de criptografia. Faça backups privados protegidos desse diretório. Nunca publique seu conteúdo.

Confira `/health` via HTTPS. O campo `voice` deve ser `false`. O plano gratuito exige atividade periódica na conta Wispbyte e oferece recursos limitados. Para produção pública, avalie disponibilidade, backups e limites antes de ampliar o uso.
