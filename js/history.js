// ===========================================================
// history.js — saves finished games in localStorage so they can
// be reviewed later. Data stays on this device/browser only.
//
// A record looks like:
// { id, date, botId, botName, botElo, playerColor, time,
//   winner, reason, outcome: 'win'|'loss'|'draw',
//   moves: ['e4','e5',...], pgn, illegal }
// ===========================================================

const KEY = 'bct.history.v1';
const MAX_GAMES = 300;          // oldest games are dropped after this

export function loadGames() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}

function store(games) {
  try {
    localStorage.setItem(KEY, JSON.stringify(games.slice(0, MAX_GAMES)));
  } catch {
    /* storage full or unavailable — history just isn't saved */
  }
}

/** Add a game (newest first). */
export function saveGame(record) {
  const games = loadGames();
  games.unshift(record);
  store(games);
}

/** Replace a saved game (e.g. after adding engine analysis). */
export function updateGame(record) {
  store(loadGames().map(g => (g.id === record.id ? record : g)));
}

export function deleteGame(id) {
  store(loadGames().filter(g => g.id !== id));
}

export function clearGames() {
  store([]);
}

/** { win, loss, draw } totals. */
export function stats(games = loadGames()) {
  const s = { win: 0, loss: 0, draw: 0 };
  for (const g of games) if (g.mode !== '2p') s[g.outcome]++;   // only games vs bots
  return s;
}
