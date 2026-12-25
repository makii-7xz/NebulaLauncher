# Rede entre computadores

Cada launcher instalado inicia seu próprio backend social em `127.0.0.1:4317`. A federação adiciona uma entrada HTTP separada em `127.0.0.1:4318`, que aceita apenas `POST /federation/v1/inbox`. Nunca exponha a porta 4317. A chave privada de identidade é cifrada no SQLite com AES-GCM. A chave do cofre fica protegida pelo armazenamento seguro do Windows.

## Preparar cada computador

1. Instale a versão com federação e entre com sua conta Discord.
2. Configure um nome DNS público para o computador e HTTPS na porta 443. Se o roteador permitir, encaminhe TCP 80 e 443 ao computador. CGNAT pode impedir conexões recebidas. Nesse caso será necessário um túnel ou retransmissor externo confiável.
3. Configure um proxy HTTPS, como Caddy, para encaminhar somente a rota de federação. Exemplo de `Caddyfile`, substituindo o nome pelo seu DNS.

```caddyfile
seu-host.example.com {
  handle /federation/v1/inbox {
    reverse_proxy 127.0.0.1:4318
  }
  handle {
    respond 404
  }
}
```

4. Em **Amigos → Rede entre computadores**, salve a origem HTTPS pública. Copie seu convite e compartilhe com o amigo. Cole o convite recebido e aguarde a aceitação.

O proxy e o DNS devem permanecer disponíveis enquanto o computador estiver ligado. Mensagens de texto pendentes são tentadas novamente quando os pares voltam a ficar acessíveis. Presença expira após 90 segundos sem atualização. Chamadas individuais e compartilhamento usam WebRTC direto e exigem consentimento para microfone e tela. A descoberta ICE consulta o STUN público do Google. Redes restritivas podem exigir TURN, ainda não configurado nesta implementação.

## Limites atuais

Convites são autenticados por uma chave de identidade local. Confirme o convite com o amigo por um canal confiável. A identidade federada não comprova criptograficamente o vínculo com uma conta Discord remota. O texto é protegido por HTTPS em trânsito e armazenado nos bancos dos dois participantes. Não há criptografia ponta a ponta do histórico.

Somente amizades, presença, mensagens privadas de texto e chamadas individuais são encaminhadas. Anexos, edição/exclusão de mensagens remotas, grupos, comunidades, Spaces, chamadas em grupo, descoberta global e retransmissão TURN ainda não são federados. A configuração do proxy, DNS e roteador exige intervenção do proprietário da rede.
