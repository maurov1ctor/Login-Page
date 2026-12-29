# Mesa: VTT para Assimilação RPG

Mesa virtual em tempo real, com espaço para outros sistemas. Projeto de fã, sem vínculo com os autores ou a editora, e sem textos ou artes do livro.

## Rodar

Requer Node 22.18 ou mais novo.

```bash
npm install
npm run build
npm start        # http://localhost:3000
```

Para desenvolver com recarga automática: `npm run dev` e abra http://localhost:5173.
Testes: `npm test`. Tipos: `npm run typecheck`.

1. Crie uma conta de **mestre** e uma mesa.
2. Em **Mesa**, copie o convite e mande para o grupo.
3. Cada pessoa cria uma conta de **jogador** pelo link e já cai na mesa.

## O que tem

- **Mapa:** cenas, grade quadrada ou hexagonal, peças, régua, apontador, desenhos, névoa, paredes, portas e visão por peça.
- **Cenas:** importe várias imagens de uma vez ou arquivos `.dd2vtt`/`.uvtt` (paredes e portas vêm junto). Marque a **chegada do grupo** e use "Ativar": todos mudam de mapa e as peças dos jogadores se organizam em volta do ponto, sem atravessar paredes.
- **Direção (mestre):** voz com efeito ao vivo ou gravada, clima e luz, sons, falas de personagem, título na tela, cortina e pedidos de teste que o jogador responde com um toque.
- **Atalhos:** a barra de baixo guarda até 8 rolagens. Clique em um espaço vazio para montar, teclas `1` a `8` para rolar, botão direito para editar.
- **Tema:** claro, escuro ou o do sistema, em **Mesa > Tema**.
- **Dados:** símbolos de Assimilação ou fórmulas (`2d20kh1+5`), rolados no servidor, com opção secreta.
- **Fichas:** Infectado, Ameaça e uma ficha genérica. Arraste para o mapa e a barra de saúde acompanha.
- **Conflito:** ordem de ação e contagens de objetivos, com itens ocultos.
- **Música:** YouTube, Spotify e áudio enviado ou por link, no mesmo ponto para todos.
- **Diário e arquivos:** anotações, documentos para mostrar na tela de todos, biblioteca de imagens e sons.

Chat: `/r 2d6+1d10`, `/rm` (secreta), `/s nome mensagem`, `/tocar link`, `/fila link`, `/pausar`, `/pular`.
Mapa: roda do mouse aproxima, espaço ou botão direito arrasta, Shift seleciona várias peças, Alt+clique aponta, Ctrl ignora a grade, setas movem, `0` enquadra.

## Regras de Assimilação RPG

Conferidas com o livro de regras de 2025; só a mecânica foi usada. Ficam em `shared/systems/assimilacao.ts`.

- Faces dos dados: tabela da pág. 43. Dá para mudar em **Mesa > Faces dos dados**.
- Saúde: 6 níveis de 1 + Potência + Resolução pontos. A perda de Sucesso entra sozinha na rolagem.
- Ao rolar pela ficha dá para usar Empenho, Origens e Agir por Instinto. Os pontos são gastos na hora.

## Limites da música

- **Spotify:** cada pessoa precisa estar conectada à própria conta no navegador; sem isso toca só uma prévia. O volume é ajustado no próprio player.
- **YouTube:** alguns vídeos não permitem tocar em outros sites. Playlists tocam para todos, mas sem sincronia exata.
- O navegador pode pedir um clique em "Ouvir com a mesa" antes de liberar o som.

## Voz

- O navegador só libera o microfone em **HTTPS** ou em `localhost`. Para jogar pela internet, publique com HTTPS.
- Segure o botão ou a tecla **V** para falar com o efeito. Só o mestre transmite: os jogadores ouvem com a mesa aberta, sem entrar em nada, e nunca usam o microfone aqui. Se a conversa for no Discord, fique mudo lá enquanto transmite, senão eles ouvem você duas vezes.
- O áudio vai direto do navegador do mestre para o de cada jogador, então um pode descobrir o IP do outro. Redes mais fechadas precisam de um servidor TURN em `ICE_SERVERS`.

## Hospedar

Um processo só. Tudo que importa fica em `data/` (banco SQLite e arquivos): use disco persistente e faça backup.

```bash
docker build -t mesa . && docker run -p 3000:3000 -v mesa:/app/data mesa
```

| Variável | Uso |
| --- | --- |
| `PORT` | Porta (padrão 3000) |
| `DATA_DIR` | Pasta dos dados |
| `ICE_SERVERS` | JSON com servidores STUN/TURN da voz, como `[{"urls":"turn:exemplo","username":"u","credential":"s"}]` |
| `COOKIE_SECURE=1` | Ligue quando usar HTTPS |
| `TRUST_PROXY=1` | Ligue atrás de um proxy reverso, que deve repassar `Host` e WebSocket |

## Adicionar um sistema

1. Crie `shared/systems/<id>.ts` seguindo `RpgSystem` e registre em `shared/systems/index.ts`.
2. Crie a ficha em `client/src/sheets/` e registre em `client/src/sheets/index.ts`. Sem ela, o sistema usa a ficha genérica.

## Estrutura

- `shared/`: tipos, dados, geometria, links de música e sistemas, usados pelos dois lados.
- `server/rules.ts`: quem vê e quem altera o quê. Peças ocultas nem chegam ao navegador do jogador.
- `server/room.ts`: a mesa em tempo real. `server/index.ts`: contas, mesas e arquivos.
- `client/src/map.ts`: o motor do mapa.
