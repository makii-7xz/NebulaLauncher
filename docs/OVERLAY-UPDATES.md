# Overlay e atualizações

O overlay usa uma janela transparente independente, sempre no topo, com o atalho configurado nas preferências. Ao iniciar um jogo pelo launcher, a janela principal é minimizada. Os painéis de amigos e mensagens permanecem no overlay. Esc ou o atalho fecham a janela. Jogos em tela cheia exclusiva podem impedir a sobreposição. O launcher não injeta código nos jogos.

## Atualização no Windows

Na versão instalada, **Verificar atualizações** consulta o publicador configurado pelo electron-updater. Uma versão nova é baixada e validada pelo atualizador. Após 30 segundos sem jogo, gravação ou chamada ativa, o aplicativo executa a atualização silenciosa e reinicia. É possível antecipar o reinício pelo aviso. O instalador NSIS é usado internamente, sem exigir que o usuário baixe ou execute um instalador manualmente.

A partir da versão 0.1.9, o canal público `makii-7xz/NebulaLauncher` é fixado no processo principal, inclusive quando `app-update.yml` estiver ausente. A assinatura do manifesto e o hash do instalador continuam obrigatórios. Instalações anteriores dependem do atualizador que já contêm e precisam de uma release superior publicada nesse canal.

A distribuição precisa de uma release GitHub com `latest.yml`, instalador, `blockmap` e `nebula-update-signature.json`. O launcher verifica a assinatura Ed25519 do manifesto e o SHA-512 do instalador antes de reiniciar. A chave pública está em `update-public-key.ts`. A chave privada fica protegida por DPAPI em `%LOCALAPPDATA%\NebulaLauncher\release-keys\update-key.dpapi`. Preserve essa chave com segurança para futuras versões. A assinatura de atualização não substitui Authenticode para o Windows.

Para uma nova versão, compile com `npm run build -- --publish never`, execute `node scripts/sign-update.mjs` e `node scripts/verify-release.mjs` e publique os quatro arquivos da release. Se usar um diretório de saída diferente, defina `NEBULA_RELEASE_DIR`. A verificação de CI em `.github/workflows/release.yml` executa os testes. Versões antigas sem a chave pública e o novo fluxo podem exigir uma instalação manual inicial.
