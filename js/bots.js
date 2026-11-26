// ===========================================================
// bots.js — bot personalities and how strong each one plays.
//
// Stockfish's built-in strength limiter (UCI_Elo) only goes
// down to 1320, so the weaker bots use a mix of:
//   - skill:      Stockfish "Skill Level" (0..20), lower = more mistakes
//   - depth:      how many plies it searches (tiny = shortsighted)
//   - randomRate: chance to play a completely random legal move
// Stronger bots use limitElo (UCI_LimitStrength + UCI_Elo).
//
// avatar = path to an image (relative to index.html).
// Elo values are approximate, "chess.com-bot" style labels.
// To add a bot, just add an object to this list.
// ===========================================================

export const BOTS = [
  { id: 'balapan', name: '操你妈', avatar: 'img/avatars/balapan.jpg', elo: 400,
    blurb: 'Just learned how the pieces move.',
    skill: 0, depth: 1, randomRate: 0.35 },

  { id: 'bota', name: '傻逼', avatar: 'img/avatars/bota.jpg', elo: 800,
    blurb: 'Knows a few tricks, misses a lot.',
    skill: 3, depth: 2, randomRate: 0.15 },

  { id: 'tulki', name: '屌', avatar: 'img/avatars/tulki.jpg', elo: 1200,
    blurb: 'Sly club player.',
    skill: 6, depth: 5, randomRate: 0.03 },

  { id: 'qasqyr', name: '婊子', avatar: 'img/avatars/qasqyr.jpg', elo: 1600,
    blurb: 'Solid and patient.',
    limitElo: 1600 },

  { id: 'burkit', name: '溜', avatar: 'img/avatars/burkit.jpg', elo: 2000,
    blurb: 'Sees tactics from far away.',
    limitElo: 2000 },

  { id: 'tulpar', name: '牛逼', avatar: 'img/avatars/tulpar.jpg', elo: 2500,
    blurb: 'Master strength. Good luck.',
    limitElo: 2500 },
];

export function getBot(id) {
  return BOTS.find(b => b.id === id) ?? BOTS[2];
}
