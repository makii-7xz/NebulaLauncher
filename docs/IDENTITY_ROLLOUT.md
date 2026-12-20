# Preparação para contas Nebula

## Estado atual

Login Discord local foi implementado com Authorization Code + PKCE S256. O backend gera `state` e `code_verifier`, troca o código no Discord, valida o `iss`, busca o perfil pela API oficial, cria/vincula identidade por ID Discord e associa o resultado a uma chave aleatória de uso único entregue ao Electron no início. O Electron troca esse código por sessão e guarda o token com `safeStorage`. Login Google ainda não foi implementado. O login de desenvolvimento continua restrito à chave local e às contas semeadas.

O backend resolve sessões pelo hash do token no SQLite; uma sessão válida continua válida após reiniciar o processo. Logout remove o registro persistido. Tokens Socket.IO usam a mesma validação.

## Fluxo-alvo

1. O Electron abre o navegador padrão; o Client Secret não fica no renderer, preload ou instalador.
2. O backend gera e valida `state` e PKCE S256, troca o código OAuth e valida o emissor Discord.
3. O backend encontra ou cria um `nebula_user_id`, indexado pelo ID Discord estável em `auth_identities`.
4. A janela original consulta POST /api/auth/complete com a chave privada da tentativa por até três minutos. A API retorna 202 enquanto aguarda e emite uma sessão uma única vez após o consentimento; tokens Discord não são usados como sessão social.
5. O renderer vê somente estado da sessão e perfil público do NLauncher. As APIs sociais continuam identificando o usuário pela sessão Nebula.

Não mesclar contas automaticamente apenas porque dois provedores retornaram emails iguais. O vínculo do segundo provedor deve ocorrer depois de autenticação explícita numa conta Nebula existente; o email pode ajudar a orientar o usuário, nunca a provar posse da outra conta. A interface de vínculo e recuperação será definida antes de liberar cadastro público.

## Ações externas necessárias

1. Registrar um domínio que você controle. Ainda não há domínio para NLauncher, então não existe callback público final.
2. Publicar no domínio uma página que descreva o produto e uma política de privacidade; a página inicial precisa representar o produto e ligar para a política.
3. Criar projeto OAuth Google e manter a aplicação OAuth Discord. Para o ambiente local, Discord usa `http://127.0.0.1:4317/api/auth/discord/callback` e escopo `identify`. Para produção, registrar callback HTTPS exato após hospedar a API.
4. Escolher uma hospedagem para API com HTTPS e secrets de ambiente. O backend desta workspace não é um serviço de produção.
5. Provisionar PostgreSQL e backups. A persistência social atual é SQLite/`sql.js`, apropriada ao ambiente local de desenvolvimento.

Nunca colocar client secret, chave de sessão ou URL de banco com senha em `.env.example`, Git ou renderer. O arquivo `.env.example` lista nomes e exemplos apenas; variáveis reais devem ser definidas no secret manager do ambiente.

## Próximos passos de implementação

- Separar `IdentityService` da autenticação temporária e criar adaptadores Google/Discord independentes.
- Persistir estados OAuth PKCE em vez de memória ao migrar o callback para múltiplas réplicas.
- Criar rotação de sessão e UI para vincular/remover provedores.
- Migrar API para PostgreSQL antes de aceitar contas públicas e manter `nebula_user_id` estável na migração.
- Adicionar política de vínculo/desvínculo, exclusão de conta e recuperação sem depender de um único provedor.

## Verificação

O teste de OAuth simula o endpoint do Discord e verifica PKCE, callback, perfil, criação de sessão de uso único e rejeição de `state` inválido. Ele não substitui um consentimento real em navegador. O fluxo local exige `npm run dev` e o Client ID em `.env`; não habilita cadastro público através de um backend hospedado.
