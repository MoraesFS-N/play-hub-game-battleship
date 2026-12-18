# Batalha Naval

Jogo de estratégia naval para dois jogadores. A interface não contém regras autoritativas: o servidor valida frotas, turno, disparos e resultado e entrega apenas a visão de cada jogador.

## Desenvolvimento

Clone o repositório com `git clone --recurse-submodules` e acesso ao repositório privado do SDK. Com Node.js 22.12 ou superior, execute `npm ci`, `npm test` e `npm run build`. O resultado é um build estático em `dist/` e inclui `game.json`. O SDK é um submódulo fixado; o Vite compila seus módulos necessários.

O jogo é carregado pelo portal em um iframe na mesma origem. O handshake usa o SDK, checa origem e janela, e recebe um ingresso temporário vinculado à sessão e à partida. Após entrar, a interface consulta a API periodicamente; o servidor valida cada comando, assegura turnos e bloqueia jogadas simultâneas incompatíveis. Atualizar a página ou retornar à sala permite reabrir a partida. O modo PRO continua desabilitado por padrão na API.

Uma saída da sala encerra a partida atual e os jogadores precisam se marcar prontos novamente. Assets licenciados estão documentados em `public/assets/README.md`.
