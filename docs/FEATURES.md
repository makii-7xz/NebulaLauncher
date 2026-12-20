# Escopo funcional

## Disponível na Fase 1

- Navegação local entre Início, Biblioteca, Perfil e Configurações.
- Cadastro manual de jogo escolhendo um executável em diálogo do Windows.
- Inicialização do executável configurado, com argumentos editáveis.
- Remoção da entrada da biblioteca sem remover arquivos do jogo.
- Busca, favoritos, categoria, detalhes, estatísticas e atividade local.
- Preferências visuais e perfil local persistidos em SQLite.
- Estados de carregamento, vazio e erro nas ações principais.

## Disponível na Fase 2

- Identidade local com ID permanente, username local exclusivo, nome de exibição e quatro estados.
- Upload e remoção de avatar/banner PNG, JPG, WEBP ou GIF, com GIF mantido sem conversão e enquadramento vertical ajustável.
- Paleta HEX livre, fundo sólido ou gradiente linear/radial, direção, intensidade, opacidade e estilo do avatar.
- Editor com prévia ao vivo, salvar/cancelar e restauração do visual padrão.
- Widgets configuráveis individualmente, com ordem por controles ou arrastar, ativação, tamanhos, fundos, cor, opacidade, contorno, cantos, brilho e conteúdo de cartões/links.
- Estatísticas derivadas da biblioteca real e preferências locais de privacidade.
- Widgets de conquistas e XP são identificados como indisponíveis até a Fase 9.

## Implementação local da Fase 6

- Nebula Monitor lê dados reais de CPU, memória, GPU/VRAM quando expostos, discos, rede e processos no Windows.
- Overlay transparente always-on-top com Shift+Tab, passagem de mouse, layout, opacidade e posições configuráveis. Tela cheia exclusiva e FPS externo não têm garantia.
- Capturas PNG/JPG/WEBP e gravação WebM com fonte escolhida explicitamente, bitrate, resolução, FPS, áudio do sistema/microfone opcional e replay circular ativado pelo usuário.
- Biblioteca local com busca, favoritos, nome, prévia, copiar, abrir e excluir.
- Os sons `nebula_call_ringtone.mp3`, `nebula_call_join.mp3`, `nebula_notification.mp3` e `nebula_call_leave.mp3` estão integrados.
- Temperatura e FPS são marcados indisponíveis quando não existe fonte confiável. Consulte `PHASE6.md` para os limites e testes.

## Fora do escopo desta fase

Descoberta automática de catálogos, Steam/Epic, conta online, amigos, mensagens, comunidades, voz, streaming, overlay, monitoramento de hardware, mods e loja de temas. Essas telas ou ações devem ser explicitamente sinalizadas como futuras se forem exibidas.

## Limitações conhecidas planejadas

- Tempo de jogo é registrado enquanto o launcher observa a sessão iniciada; processos já abertos fora dele não são contabilizados.
- Descoberta automática depende de fontes e integrações a serem avaliadas em fase posterior.
- O perfil é apenas local, sem sincronização ou recuperação de conta.

