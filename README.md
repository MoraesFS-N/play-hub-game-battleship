# Batalha Naval

Jogo de estratégia naval para dois jogadores. A interface não contém regras autoritativas: o servidor valida frotas, turno, disparos e resultado e entrega apenas a visão de cada jogador.

## Desenvolvimento

Clone o repositório com `git clone --recurse-submodules` e acesso ao repositório privado do SDK. Com Node.js 22.12 ou superior, execute `npm ci`, `npm test` e `npm run build`. O resultado é um build estático em `dist/` e inclui `game.json`. O SDK é um submódulo fixado; o Vite compila seus módulos necessários.

O jogo é carregado pelo portal em um iframe na mesma origem. O handshake usa o SDK, checa origem e janela, e recebe um ingresso temporário vinculado à sessão e à partida. O cliente recebe revisões por WebSocket e consulta o estado privado por REST. O servidor valida cada comando, assegura turnos e bloqueia jogadas simultâneas incompatíveis. Atualizar a página ou retornar à sala permite reabrir a partida. O modo PRO continua desabilitado por padrão na API.

Uma saída da sala encerra a partida atual e os jogadores precisam se marcar prontos novamente. Assets licenciados estão documentados em `public/assets/README.md`.

## Mapa e avisos

Durante a preparação, passe o cursor ou use o foco do teclado para visualizar a posição do navio. Girar muda a direção entre direita e baixo. No combate, o mapa destaca os eixos do alvo e avisa sobre fogo amigo. As barras mostram as casas intactas de cada navio da sua frota. O radar indica a coordenada em foco, sem detectar embarcações ocultas.

O painel usa a projeção da API. Se chegarem vários disparos juntos, o aviso resume o lote sem presumir uma ordem. Em telas estreitas os controles e a frota ficam abaixo do mapa. A preferência de movimento reduzido desativa as animações.

## Treino solo

O ingresso com `playerId` igual a `practice` seleciona o treino clássico. O jogador pode sortear uma formação antes de confirmar. Após um erro, o cliente aguarda dois segundos e solicita a jogada do computador. Somente a API escolhe o alvo. Sair retorna ao catálogo e abrir outro treino substitui o anterior.

A água usa a textura fornecida com ondulações e reflexos calculados em WebGL 2. Sem WebGL, uma animação CSS move a textura. A espuma junto ao casco usa um vetor original. A flutuação e a linha de água acompanham a orientação do navio e não alteram as coordenadas. Os efeitos de impacto são decorativos, não interceptam cliques e respeitam a preferência de movimento reduzido.

## Combate ao vivo

O indicador Ao vivo confirma a conexão. Ao reconectar ou voltar à aba, o jogo busca uma projeção atualizada. A verificação periódica passa de 30 s para 2,5 s durante desconexões. Treinos dispensam o socket.

Arraste o próximo navio da lista ou mova um já colocado pelo casco antes de confirmar. Soltar fora da grade ou sobre outra embarcação preserva a formação anterior. A seleção por clique ou teclado continua disponível.

Dia, noite, tempestade e neblina são preferências visuais locais. Só o dono vê a fumaça dos navios danificados ainda em combate. O disparo e o impacto juntos duram cerca de 0,85 s na água e 1,1 s em um navio, sem atrasar a próxima ação.

## Vista do tabuleiro

Use **Inclinada** ou **De cima** durante a preparação ou o combate. A escolha fica salva neste navegador. A projeção visual aplica a mesma transformação à água, às casas, às frotas e aos efeitos. As coordenadas e os comandos enviados à API são os mesmos nas duas vistas. Em telas pequenas a inclinação diminui para facilitar o toque.

Na vista inclinada, os cinco modelos vetoriais de `src/deck.ts` projetam casco, convés e estruturas sobre a grade. A altura compensa a transformação do tabuleiro em cada orientação e tamanho de tela. A vista de cima e o painel de frota mantêm as ilustrações originais.

O mapa aproveita as margens disponíveis no portal. A largura dos cascos na vista inclinada aumenta dentro da faixa de cada navio, preservando o comprimento em casas.

## Câmera, frota 3D e som

Na vista inclinada, abra **Câmera** para girar o mapa, alterar a inclinação ou aproximar até 165%. Com zoom, use a rolagem, o toque ou arraste com o botão central do mouse. **Restaurar** recupera o enquadramento inicial. A vista de cima mantém as ilustrações. Os ajustes de câmera duram até sair do jogo.

O jogo carrega o módulo Three.js separadamente. A frota procedural usa a mesma projeção das casas e reage às ondas do mar. Reflexos, espuma, sombras, luzes e destroços são locais. Sem WebGL 2 a vista inclinada mantém os modelos vetoriais. A licença MIT do Three.js acompanha o build. A preferência de movimento reduzido desativa trajetórias animadas, oscilação, relâmpagos e partículas.

O botão de som ativa o áudio sintetizado no navegador. O som começa desligado e pausa quando a aba fica oculta. O cliente mostra apenas navios próprios e destroços que o servidor já revelou. A origem de um disparo recebido é ilustrativa. A câmera e os efeitos não enviam comandos nem mudam a vez.

O oceano, a chuva, a névoa e a iluminação ocupam todo o painel central. A projeção da água acompanha o giro e o zoom. Somente as casas delimitadas pela grade aceitam jogadas.

### Ambientação e disparos

O cenário **Ciclo dia e noite** alterna a iluminação em três minutos. O farol e os rochedos aparecem nos cantos livres da vista inclinada. O jogo oculta esses elementos ao ampliar ou girar para um ângulo sem espaço suficiente. As gaivotas se recolhem durante a tempestade.

Na vista 3D, os canhões de uma embarcação própria disponível giram e recuam. A câmera mantém o enquadramento escolhido durante os disparos. Impactos e pingos de chuva perturbam a superfície com WebGL 2. Marcas de desgaste, danos e fragmentos são decorativos. Os efeitos usam somente a projeção autorizada. O X vermelho marca acertos e o cinza indica água. Os cantos dourados indicam o último disparo observado individualmente. Passe o cursor na casa para consultar o resultado.

### Sala e frota

No multiplayer o cenário é fixo. A escolha de pintura e bandeira durante a preparação vale para a frota inteira e é salva ao confirmar. O treino permite experimentar cenários e cores sem salvar na conta.

O relógio usa remainingMs do servidor. Ao zerar, o jogo busca a revisão atual e evita repetir um tiro antigo em partidas cronometradas. A conexão permanece ativa após o resultado para solicitar, aceitar, cancelar ou recusar revanche. A troca de roundId limpa a formação e os marcadores.

### Ambientação naval

O mar mantém até quatro ondas de disparos simultâneas. A iluminação do céu e dos reflexos acompanha o cenário. A vista inclinada usa reflexos 3D com WebGL e o feixe do farol pode ultrapassar a camada da costa. Os aviões de patrulha são ilustrações originais e não interceptam cliques.

O fogo e a fumaça usam apenas danos da frota visível. A posição estéreo acompanha a projeção da câmera e o áudio começa desligado. A preferência de movimento reduzido desativa os voos e relâmpagos.

## Organização do cliente

Use Node 22.13+ e inicialize o submódulo sdk. Execute `npm ci`, `npm run lint`, `npm run format:check`, `npm test` e `npm run build`. A CI verifica o SDK separadamente. Para um SDK privado, configure SDK_READ_TOKEN de leitura.

O módulo match define as representações da API. client controla a sessão por partida e live acompanha as revisões. main coordena o ciclo do iframe. board preserva as casas entre jogadas e reconstrói a grade na preparação ou troca de rodada. fleet3d e sea mantêm os recursos gráficos. style.css ordena as camadas de estilo. O servidor decide turnos, acertos e resultado.
