# Nebula Launcher online

O servidor social precisa permanecer acessível pela internet. Um instalador sozinho não hospeda contas, mensagens ou chamadas.

## Conta e infraestrutura

1. Crie uma conta no [Oracle Cloud Free Tier](https://www.oracle.com/cloud/free/). Consulte os [limites e condições oficiais](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm). O cadastro pode exigir cartão para verificação. Confira os custos antes de criar recursos e evite habilitar serviços pagos sem intenção.
2. Crie uma VM Linux marcada como Always Free, se houver capacidade na região. Ela precisa de IP público, acesso SSH e recursos suficientes para API e mídia. Instâncias ociosas podem ser recolhidas conforme as condições da Oracle.
3. Configure um nome DNS apontando para o IP público. Pode ser um subdomínio de um serviço DNS adequado. HTTPS e o callback do Discord exigem um endereço estável.
4. Instale Docker Engine e o plugin Docker Compose no Linux. Restrinja SSH ao seu IP. Libere TCP 80 e 443, TCP/UDP 3478, TCP/UDP 41000–41999 e UDP 49160–49260 no firewall do sistema e nas regras de rede da VM. Não exponha a porta 4317.

## Implantação

Copie o código para a VM por um meio autenticado. Em `deploy/online`, copie `.env.example` para `.env` e configure o hostname, IP público, Client ID público do Discord e um segredo aleatório gerado com `openssl rand -hex 32`. Configure `TURN_PRIVATE_IP` somente se houver NAT um para um. Proteja o arquivo com `chmod 600 .env` e nunca o envie ao Git.

No Discord Developer Portal, mantenha Public Client habilitado e adicione o redirect exato `https://SEU_HOST/api/auth/discord/callback`. O fluxo usa PKCE; não coloque Client Secret no aplicativo.

```sh
docker compose config --quiet
docker compose up -d --build
curl https://SEU_HOST/health
docker compose ps
```

Caddy obtém TLS quando o DNS e as portas estão acessíveis. O servidor de mídia usa mediasoup e coturn. Redes que bloqueiam as portas de mídia podem exigir TURN sobre TLS em infraestrutura adicional. Teste voz e compartilhamento entre redes distintas antes de distribuir.

O volume `nebula-data` contém o banco social e anexos. Faça backups consistentes com a API parada e teste a restauração em ambiente separado. A implementação usa uma única instância da API por banco SQLite; não escale réplicas sobre o mesmo volume. Valide o build da mídia na arquitetura da VM escolhida.

## Cliente e publicação

Configure a variável de repositório `NLAUNCHER_PUBLIC_API_URL` como `https://SEU_HOST` antes de compilar o cliente. Sem ela, o pacote local inicia apenas o serviço social no próprio computador. Para uma compilação de teste no PowerShell:

```powershell
$env:NLAUNCHER_PUBLIC_API_URL = "https://SEU_HOST"
npm run build -- --publish never
```

O fluxo de release existente também exige certificado de assinatura, nome do publicador e configuração de atualização descritos em [PHASE10.md](PHASE10.md). Publique uma versão superior à instalada depois de validar a API e o instalador. Clientes antigos compilados sem URL pública precisam receber uma versão corrigida.

Contas locais anteriores não são transferidas automaticamente para o banco público. Vincular uma conta Discord no servidor público cria sua identidade online. Uma migração de dados existentes precisa verificar a titularidade e deve ser planejada separadamente.
