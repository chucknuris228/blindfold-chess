# ♞ Blindfold Chess Trainer

**Play it:** https://chucknuris228.github.io/blindfold-chess/

Play chess against Stockfish bots on an **empty board**. Pieces are hidden, so you have to keep the position in your head.

## Features (MVP)
- Blindfold board: click the "from" square, then the "to" square
- Over-the-board illegal-move rules (FIDE 7.5.5): the 1st illegal move gives the opponent +2:00, the 2nd one loses. Strict and practice modes are in Settings.
- 6 bots from about 400 to 2500 Elo (Stockfish 19 WASM, runs in your browser)
- Clocks: 3+2, 5+0, 10+0, 15+10, or no clock
- Settings for coordinates, showing pieces, last-move highlight and the move list
- **Voice input**: say moves in English, Russian, Kazakh or Chinese ("knight f3", "конь эф три", "ат эф үш", "马 f3")
- **Voice output**: the bot announces its moves; say "repeat" or "time" any time
- Colour themes + custom colour pickers
- Game history (saved in the browser) with move-by-move review and PGN copy
- **Stockfish game review**: eval bar, best-move arrows, accuracy, inaccuracies / mistakes / blunders
- **Two-player mode**: two people on one device, both blindfold
- **Online mode**: play a friend on another device: share a 6-letter code or invite link (peer-to-peer via WebRTC/PeerJS, no server or account)
- Installable on a phone ("Add to Home Screen")

## Run locally
ES modules and the engine worker don't work from `file://`, so serve the folder:

```bash
python3 serve.py
# open http://localhost:8000   (serve.py turns off caching, so refresh always shows the latest files)
```

## Project structure
```
index.html        layout + dialogs
css/style.css     styles (colours in CSS variables)
js/main.js        app flow: wires everything together
js/board.js       board rendering + click input
js/game.js        chess.js wrapper + illegal-move rules
js/clock.js       chess clock with increment
js/engine.js      Stockfish Web Worker (UCI)
js/bots.js        bot list and strength settings
js/net.js         online play between two devices (PeerJS / WebRTC)
js/history.js     saved games (localStorage)
js/analysis.js    engine review maths (eval, accuracy, move labels)
js/settings.js    settings + colour presets (localStorage)
js/move-parser.js spoken/typed text -> legal move
js/voice-lang.js  phrases the app says, per language
js/speech-in.js   microphone (Web Speech recognition)
js/speech-out.js  speech synthesis
img/pieces/       cburnett piece set (CC BY-SA 3.0, Colin M.L. Burnett)
img/avatars/      bot avatars
fonts/            Montserrat (SIL Open Font License)
lib/chess.js      chess.js 1.4.0 (BSD-2)
lib/peerjs.min.js PeerJS 1.5.5 (MIT)
engine/           Stockfish 19 lite single-threaded (GPLv3, see COPYING.txt)
```

## Voice tips
Voice works best in **Chrome**. It needs `localhost` or HTTPS (GitHub Pages is fine).
From the browser console you can test parsing without a mic: `bct.hear('knight f3')`.

## Credits
- [chess.js](https://github.com/jhlywa/chess.js) by Jeff Hlywa
- [Stockfish.js](https://github.com/nmrugg/stockfish.js) by Nathan Rugg, built on [Stockfish](https://stockfishchess.org)
- Pieces: cburnett set by Colin M.L. Burnett (CC BY-SA 3.0)
- Font: [Montserrat](https://github.com/JulietaUla/Montserrat) (SIL OFL)
- [PeerJS](https://peerjs.com) for peer-to-peer connections (MIT)
