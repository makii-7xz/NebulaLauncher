# Fase 5 — Voz, chamadas e compartilhamento

## Implementado

- Chamadas privadas, grupos e canais de voz usam a mesma sessão WebRTC e o backend Socket.IO.
- O transporte de mídia passa por um SFU mediasoup. Cada instância publica uma faixa por transporte e recebe somente faixas autorizadas pelo servidor.
- Entrada começa com o microfone desligado. O usuário ativa o microfone em ação explícita. Tela e janela usam o seletor nativo do Electron, com consentimento por transmissão. O usuário pode parar a captura pelo launcher ou pelo controle do sistema.
- Vídeo compartilhado pode ser assistido por outros participantes. A interface permite parar de assistir, tela cheia, qualidade, FPS e áudio de sistema quando o Windows/Electron disponibilizam loopback.
- Painel compacto mantém controles e chamada acessíveis enquanto o jogador navega. Há estados de entrada, conexão, reconexão, fim e falha.
- Preferências locais cobrem entrada, saída, ganhos, limiar de voz, push-to-talk, supressão de ruído e cancelamento de eco. As duas últimas usam os recursos de processamento suportados pelo navegador do Electron e pelo dispositivo.
- Canais de voz suportam limite de participantes, permissões por cargo para entrar, falar e transmitir, moderação para silenciar e desconectar, e atualização ao vivo da lista de membros.
- A autorização de transporte, produção, consumo, moderação e entrada é revalidada no backend. Chamadas diretas exigem amizade e bloqueios são respeitados.

## Arquitetura e configuração

O backend executa um worker mediasoup e um router Opus/VP8. Socket.IO transporta controle e sinalização; RTP/ICE transportam áudio e vídeo. Os dados efêmeros de sala e os workers pertencem ao processo API. A preferência de áudio fica no armazenamento local do Electron.

O worker nativo do mediasoup é compatível com Windows e precisa ser incluído na instalação. O serviço de produção deve disponibilizar portas UDP/TCP 41000–41999 e definir `MEDIA_BIND` e `MEDIA_PUBLIC_HOST` para o IP público anunciável. Configure `STUN_URL`, `TURN_URL` e `TURN_SECRET` para conectividade fora de redes permissivas. Credenciais TURN são HMAC temporárias emitidas pelo backend. Sem TURN e portas roteáveis, algumas combinações de NAT/firewall não conectam.

O SFU atual é um processo único. Produção com alta disponibilidade requer supervisão do worker, observabilidade, limites de sala, proteção de rede e implantação de múltiplos nós com roteamento de salas. Isso não é fornecido por hospedagem estática Vercel. O backend social e o SFU precisam de um serviço de longa duração e infraestrutura UDP compatível.

## Persistência e permissões

A migração adiciona `voice_limits(channel_id, capacity)` e as permissões `connectVoice`, `speakVoice`, `shareScreen` e `disconnectVoice` aos cargos aplicáveis. A permissão de entrada, fala e transmissão também considera associação, visibilidade do canal, regras privadas, mute e hierarquia de cargos. Salas e sessões de mídia são efêmeras e são limpas ao sair, perder autorização ou expirar a janela de reconexão.

## Eventos Socket.IO

- RPC `voice`: `join`, `resume`, `leave`, `decline`, `invite`, `mute`, `kick`, `transport`, `connect`, `publish`, `stop`, `consume`, `play`, `unwatch` e `roster`.
- Notificações: `voice:ring`, `voice:end`, `voice:state`, `voice:channel` e estado global `connection:state`.
- `voice:state` inclui participantes, estado de microfone, faixas, autorizações e capacidades de moderação. Toda operação RPC recebe validação e resposta ack.

## Validação executada

`npm run typecheck`, `npm test` e `npm run test:voice` passaram. O último abre quatro processos Electron isolados com sessões distintas, usa o SFU real local, e verifica sinalização, tráfego real de áudio e vídeo, chamadas diretas, grupos, controles de microfone e volume, persistência de preferências, reconexão, capacidade e canal privado.

O ambiente de desenvolvimento usa dispositivos falsos de mídia do Chromium para que o ensaio seja repetível. Isso comprova o transporte WebRTC e os controles, mas não certifica qualidade acústica de microfones reais, áudio de sistema em todo driver Windows, janela de jogo com anti-cheat ou conectividade em redes externas. Push-to-talk atualmente opera com o launcher em foco. Esses cenários precisam de teste em máquinas e redes reais após instalar TURN e publicar o SFU.
