// ===========================================================
// move-parser.js — turns spoken or typed text into a legal move.
//
// Works for English, Russian, Kazakh and Chinese at the same time
// (all vocabularies are merged), and for typed notation like
// "Nf3", "exd5", "e2e4", "O-O".
//
// parseMove(text, legalMoves) returns one of:
//   { status: 'ok', move }            exactly one legal move matches
//   { status: 'ambiguous', moves }    several match (e.g. two knights)
//   { status: 'illegal', intent }     understood, but no legal move fits
//   { status: 'unrecognized' }        couldn't understand a move at all
// `legalMoves` = chess.js moves({ verbose: true }).
// ===========================================================

// ---------- Vocabulary (lowercase) ----------

const PIECE_WORDS = {
  n: ['knight', 'night', 'nite', 'horse', 'конь', 'коня', 'конём', 'конем', 'кони', 'ат', 'атпен', '马', '馬'],
  b: ['bishop', 'слон', 'слона', 'слоном', 'піл', 'пил', 'пілмен', '象'],
  r: ['rook', 'rock', 'tower', 'ладья', 'ладью', 'ладьёй', 'ладьей', 'тура', 'туру', 'турой', '车', '車'],
  q: ['queen', 'ферзь', 'ферзя', 'ферзём', 'ферзем', 'королева', 'уәзір', 'уазир', 'уәзир', 'ферзі', '后'],
  k: ['king', 'король', 'короля', 'королём', 'королем', 'патша', 'корол', '王'],
  p: ['pawn', 'пешка', 'пешку', 'пешкой', 'сарбаз', 'пешкамен', '兵', '卒'],
};

// Spoken names of the files a–h. Single letters are only trusted
// when a rank follows ("с" is also the Russian word "with").
const FILE_WORDS = {
  a: ['a', 'ay', 'а'],
  b: ['b', 'be', 'bee', 'б', 'бэ', 'бе'],
  c: ['c', 'see', 'sea', 'si', 'с', 'ц', 'цэ', 'це', 'си'],
  d: ['d', 'dee', 'де', 'д', 'дэ'],
  e: ['e', 'е', 'э'],
  f: ['f', 'ef', 'eff', 'ф', 'эф'],
  g: ['g', 'gee', 'г', 'гэ', 'ж', 'жэ', 'же'],
  h: ['h', 'aitch', 'age', 'х', 'ха', 'аш', 'эйч'],
};

// Number words. Only used right after a file ("bishop to c4": the
// "to" is NOT a 2, because no file comes before it).
const RANK_WORDS = {
  1: ['one', 'won', 'один', 'одна', 'раз', 'бір', 'бир', '一', '幺'],
  2: ['two', 'to', 'too', 'два', 'две', 'екі', 'еки', '二', '两'],
  3: ['three', 'tree', 'три', 'үш', 'уш', '三'],
  4: ['four', 'for', 'fore', 'четыре', 'төрт', 'торт', '四'],
  5: ['five', 'пять', 'бес', '五'],
  6: ['six', 'шесть', 'алты', '六'],
  7: ['seven', 'семь', 'жеті', 'жети', '七'],
  8: ['eight', 'ate', 'восемь', 'сегіз', 'сегиз', '八'],
};

const CAPTURE_WORDS = ['x', 'takes', 'take', 'captures', 'capture', 'бьёт', 'бьет', 'бью', 'берёт', 'берет',
  'ест', 'съедает', 'взятие', 'забирает', 'алады', 'ұрады', 'урады', 'жейді', '吃'];
const CASTLE_WORDS = ['castle', 'castles', 'castling', 'рокировка', 'рокировку', 'рокировки', 'рокировкой', '易位'];
const SHORT_WORDS = ['short', 'kingside', 'короткая', 'короткую', 'короткой', 'қысқа', 'кыска', '短'];
const LONG_WORDS = ['long', 'queenside', 'длинная', 'длинную', 'длинной', 'ұзын', 'узын', '长', '長'];

// Voice commands (not moves).
const COMMAND_WORDS = {
  repeat: ['repeat', 'again', 'pardon', 'повтори', 'повторите', 'повторить', 'ещё', 'еще', 'қайтала', 'қайталаңыз', 'кайтала'],
  time: ['time', 'clock', 'clocks', 'время', 'часы', 'уақыт', 'уакыт'],
  pause: ['pause', 'stop', 'sleep', 'пауза', 'стоп', 'хватит', 'тоқта', 'токта', 'кідір'],
  resume: ['resume', 'continue', 'wake', 'start', 'продолжай', 'продолжить', 'продолжаем', 'жалғастыр', 'жалгастыр', 'жалғастыру'],
};

// Multi-word / multi-character phrases, replaced before splitting into words.
const PHRASES = [
  [/王车易位|王車易位/g, ' castle '],
  [/短易位/g, ' short castle '],
  [/长易位|長易位/g, ' long castle '],
  [/皇后/g, ' queen '],
  [/国王|國王/g, ' king '],
  [/吃掉/g, ' takes '],
  [/再说一遍|再說一遍|重复|重複/g, ' repeat '],
  [/时间|時間/g, ' time '],
  [/暂停|暫停/g, ' pause '],
  [/继续|繼續/g, ' resume '],
  [/将军|將軍|将死|將死/g, ' '],
  [/king'?s?[\s-]+side/g, ' kingside '],
  [/queen'?s?[\s-]+side/g, ' queenside '],
  [/\b[o0о]-[o0о]-[o0о]\b/g, ' castle long '],
  [/\b[o0о]-[o0о]\b/g, ' castle short '],
  [/\bbefore\b/g, ' b4 '],
  [/ё/g, 'е'],
];

// Build one lookup table: word -> token
const LOOKUP = new Map();
const add = (words, token) => words.forEach(w => { if (!LOOKUP.has(w)) LOOKUP.set(w, token); });
for (const [p, ws] of Object.entries(PIECE_WORDS)) add(ws, { t: 'piece', v: p });
add(CAPTURE_WORDS, { t: 'capture' });
add(CASTLE_WORDS, { t: 'castle' });
add(SHORT_WORDS, { t: 'short' });
add(LONG_WORDS, { t: 'long' });
for (const [c, ws] of Object.entries(COMMAND_WORDS)) add(ws, { t: 'cmd', v: c });
const FILE_LOOKUP = new Map();
for (const [f, ws] of Object.entries(FILE_WORDS)) ws.forEach(w => FILE_LOOKUP.set(w, f));
const RANK_LOOKUP = new Map();
for (const [r, ws] of Object.entries(RANK_WORDS)) ws.forEach(w => RANK_LOOKUP.set(w, r));

// Cyrillic letters that look/sound like file letters ("е2-е4", "ф3").
const CYR_TO_LAT = { 'а': 'a', 'б': 'b', 'ц': 'c', 'с': 'c', 'д': 'd', 'е': 'e', 'э': 'e', 'ф': 'f', 'г': 'g', 'ж': 'g', 'х': 'h' };

// Typed/compact notation: Nf3, exd5, Rad1, e8=Q, Bxc4+
const SAN_RE = /^([nbrqk])?([a-h])?([1-8])?(x|:)?([a-h][1-8])(?:=?([qrbn]))?[+#!?]*$/;
// Coordinate notation: e2e4, e7e8q
const UCI_RE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

// ===========================================================
// Tokenizer
// ===========================================================

export function tokenize(text) {
  let s = ' ' + String(text).toLowerCase() + ' ';
  for (const [re, rep] of PHRASES) s = s.replace(re, rep);
  s = s.replace(/[　-〿＀-￯,.!?;"«»()]/g, ' ');   // punctuation (incl. Chinese)
  s = s.replace(/([一-鿿])/g, ' $1 ');                       // each Chinese char = a word
  s = s.replace(/([a-hа-яә-ө])\s*-\s*(?=[a-hа-я][1-8])/gi, '$1 ');   // "e2-e4" -> "e2 e4"
  s = s.replace(/([1-8])\s*-\s*/g, '$1 ');
  // Split letter-digit glue like "f3" is kept; split "马f3" already done above.

  const words = s.split(/\s+/).filter(Boolean);
  const tokens = [];

  for (const w0 of words) {
    let w = w0;
    // Cyrillic notation like "е4" / "е2е4" -> Latin
    if (/[0-9]/.test(w) && /^[а-яx0-9:=]+$/.test(w)) {
      w = [...w].map(ch => CYR_TO_LAT[ch] ?? ch).join('');
    }

    // Compact notation
    let m = w.match(UCI_RE);
    if (m) {
      tokens.push({ t: 'square', v: m[1] }, { t: 'square', v: m[2] });
      if (m[3]) tokens.push({ t: 'promo', v: m[3] });
      continue;
    }
    m = w.match(SAN_RE);
    if (m) {
      if (m[1]) tokens.push({ t: 'piece', v: m[1] });
      if (m[2]) tokens.push({ t: 'file', v: m[2], strong: true });
      if (m[3]) tokens.push({ t: 'rank', v: m[3], strong: true });
      if (m[4]) tokens.push({ t: 'capture' });
      tokens.push({ t: 'square', v: m[5] });
      if (m[6]) tokens.push({ t: 'promo', v: m[6] });
      continue;
    }

    // A bare digit
    if (/^[1-8]$/.test(w)) { tokens.push({ t: 'rank', v: w, strong: true }); continue; }

    // Number word: only meaningful right after a file
    const prev = tokens.at(-1);
    if (prev?.t === 'file' && RANK_LOOKUP.has(w)) { tokens.push({ t: 'rank', v: RANK_LOOKUP.get(w) }); continue; }

    if (LOOKUP.has(w)) { tokens.push({ ...LOOKUP.get(w) }); continue; }
    if (FILE_LOOKUP.has(w)) { tokens.push({ t: 'file', v: FILE_LOOKUP.get(w) }); continue; }
    // anything else (fillers like "to", "на", "到") is ignored
  }

  // Merge "file rank" into a square: "f" "3" -> f3
  const merged = [];
  for (let i = 0; i < tokens.length; i++) {
    const a = tokens[i], b = tokens[i + 1];
    if (a.t === 'file' && b?.t === 'rank') { merged.push({ t: 'square', v: a.v + b.v }); i++; }
    else merged.push(a);
  }
  return merged;
}

// ===========================================================
// Intent: what the player meant, before checking legality
// ===========================================================

export function parseIntent(text) {
  const tokens = tokenize(text);
  const has = (t) => tokens.some(x => x.t === t);
  const squares = tokens.map((x, i) => ({ ...x, i })).filter(x => x.t === 'square');

  // Castling
  if (has('castle') || ((has('short') || has('long')) && squares.length === 0)) {
    const side = has('long') ? 'long' : has('short') ? 'short' : 'any';
    return { castle: side };
  }
  if (squares.length === 0) return null;

  const toTok = squares.at(-1);
  const intent = {
    to: toTok.v,
    from: squares.length >= 2 ? squares[0].v : null,
    piece: null, fromFile: null, fromRank: null, promo: null,
    capture: has('capture'),
  };

  const pieceIdx = tokens.findIndex((x, i) => x.t === 'piece' && i < toTok.i);
  if (pieceIdx >= 0) intent.piece = tokens[pieceIdx].v;

  for (let i = 0; i < tokens.length; i++) {
    const x = tokens[i];
    if (i < toTok.i) {
      // A lone file/rank between the piece and the target = disambiguation ("Rad1", "e takes d5").
      // Ignore lone letters before the piece word (e.g. the English article "a").
      if (i > pieceIdx && x.t === 'file' && (pieceIdx >= 0 || x.strong || tokens[i + 1]?.t === 'capture' || tokens[i + 1]?.t === 'square')) intent.fromFile = x.v;
      if (i > pieceIdx && x.t === 'rank' && x.strong) intent.fromRank = x.v;
    } else if (i > toTok.i) {
      if (x.t === 'promo') intent.promo = x.v;
      if (x.t === 'piece' && 'qrbn'.includes(x.v)) intent.promo = x.v;   // "e8 queen"
    }
  }
  return intent;
}

// ===========================================================
// Match intent against legal moves
// ===========================================================

export function parseMove(text, legalMoves, defaultPromo = 'q') {
  const intent = parseIntent(text);
  if (!intent) return { status: 'unrecognized' };

  let cands;
  if (intent.castle) {
    cands = legalMoves.filter(m => m.flags.includes('k') || m.flags.includes('q'));
    if (intent.castle === 'short') cands = cands.filter(m => m.flags.includes('k'));
    if (intent.castle === 'long') cands = cands.filter(m => m.flags.includes('q'));
  } else {
    cands = legalMoves.filter(m => m.to === intent.to);
    if (intent.from) {
      cands = cands.filter(m => m.from === intent.from);
      if (intent.piece) cands = cands.filter(m => m.piece === intent.piece);
    } else {
      // Standard notation: no piece named = pawn move.
      const piece = intent.piece ?? 'p';
      cands = cands.filter(m => m.piece === piece);
    }
    if (intent.fromFile) cands = cands.filter(m => m.from[0] === intent.fromFile);
    if (intent.fromRank) cands = cands.filter(m => m.from[1] === intent.fromRank);

    // Promotion: 4 moves share from/to — keep the requested piece.
    if (cands.some(m => m.promotion)) {
      const want = intent.promo ?? defaultPromo;
      cands = cands.filter(m => m.promotion === want);
    }
  }

  if (cands.length === 0) return { status: 'illegal', intent };
  if (cands.length === 1) return { status: 'ok', move: cands[0] };
  return { status: 'ambiguous', moves: cands, intent };
}

/** Returns 'repeat' | 'time' | null for short command phrases. */
export function parseCommand(text) {
  const tokens = tokenize(text);
  if (tokens.some(x => x.t === 'square' || x.t === 'castle')) return null;
  const cmd = tokens.find(x => x.t === 'cmd');
  return cmd ? cmd.v : null;
}
