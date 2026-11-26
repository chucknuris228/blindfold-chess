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
//   { status: 'unsure', guess }       heard a square but missed a word that may have been the piece
// plus two hints for when speech recognition probably misheard:
//   guess: a legal move it MIGHT have been (ask "did you mean…?"), or null
//   clean: true if every word was understood exactly (no guessing involved)
// `legalMoves` = chess.js moves({ verbose: true }).
// ===========================================================

// ---------- Vocabulary (lowercase) ----------
// Includes common speech-recognition mishearings ("rock" for rook,
// "tax" for takes, "pond" for pawn...).

const PIECE_WORDS = {
  n: ['knight', 'night', 'nite', 'knights', 'nights', 'horse', 'horsey', 'конь', 'коня', 'конём', 'конем', 'кони', 'коник', 'кон',
      'ат', 'атпен', 'атты', '马', '馬'],
  b: ['bishop', 'bishops', 'bishup', 'слон', 'слона', 'слоном', 'слоник', 'офицер', 'офицером', 'офицера',
      'піл', 'пил', 'пілмен', 'пілді', '象'],
  r: ['rook', 'rooks', 'rock', 'rocks', 'brook', 'ruk', 'tower', 'ладья', 'ладью', 'ладьёй', 'ладьей', 'ладьи', 'лодья',
      'тура', 'туру', 'турой', 'турамен', '车', '車'],
  q: ['queen', 'queens', 'quinn', 'quin', 'ферзь', 'ферзя', 'ферзём', 'ферзем', 'ферзи', 'королева', 'королевой', 'дама',
      'уәзір', 'уазир', 'уәзир', 'ферзі', 'уәзірмен', '后'],
  k: ['king', 'kings', 'король', 'короля', 'королём', 'королем', 'корол', 'патша', 'патшамен', '王'],
  p: ['pawn', 'pawns', 'pond', 'porn', 'paul', 'pon', 'pown', 'пешка', 'пешку', 'пешкой', 'пешкамен', 'сарбаз', '兵', '卒'],
};

// Spoken names of the files a–h.
// "weak" names are also ordinary words ("see", "the", "a"), so they only
// count when a rank follows straight away ("see four" = c4).
const FILE_WORDS = {
  a: { strong: ['a', 'а', 'эй'], weak: ['ay', 'eh'] },
  b: { strong: ['b', 'б', 'бэ', 'бе', 'би'], weak: ['be', 'bee', 'bi'] },
  c: { strong: ['c', 'ц', 'цэ', 'це', 'си'], weak: ['see', 'sea', 'si', 'cee', 'she', 'с'] },
  d: { strong: ['d', 'д', 'дэ', 'де', 'ди'], weak: ['dee', 'the', 'de'] },
  e: { strong: ['e', 'е', 'э'], weak: ['ee', 'he'] },
  f: { strong: ['f', 'ф', 'эф'], weak: ['ef', 'eff', 'if', 'of'] },
  g: { strong: ['g', 'г', 'гэ', 'ж', 'жэ', 'же', 'джи'], weak: ['gee', 'ji', 'jee'] },
  h: { strong: ['h', 'х', 'ха', 'аш', 'эйч'], weak: ['aitch', 'age', 'each', 'ache', 'edge'] },
};

// Number words. Only used right after a file ("bishop to c4": the
// "to" is NOT a 2, because no file comes before it).
const RANK_WORDS = {
  1: ['one', 'won', 'juan', 'один', 'одна', 'раз', 'бір', 'бир', '一', '幺'],
  2: ['two', 'to', 'too', 'tu', 'два', 'две', 'екі', 'еки', '二', '两'],
  3: ['three', 'tree', 'free', 'три', 'үш', 'уш', '三'],
  4: ['four', 'for', 'fore', 'four.', 'четыре', 'төрт', 'торт', '四'],
  5: ['five', 'fife', 'пять', 'бес', '五'],
  6: ['six', 'sics', 'sex', 'шесть', 'алты', '六'],
  7: ['seven', 'семь', 'жеті', 'жети', '七'],
  8: ['eight', 'ate', 'восемь', 'сегіз', 'сегиз', '八'],
};

const CAPTURE_WORDS = ['x', 'takes', 'take', 'taking', 'captures', 'capture', 'tax', 'tex', 'tics',
  'бьёт', 'бьет', 'бью', 'бить', 'берёт', 'берет', 'беру', 'ест', 'съедает', 'съел', 'взятие', 'забирает', 'забираю',
  'алады', 'ұрады', 'урады', 'жейді', '吃'];
const CASTLE_WORDS = ['castle', 'castles', 'castling', 'cassel', 'kassel', 'рокировка', 'рокировку', 'рокировки', 'рокировкой',
  'рокируюсь', 'рокирую', '易位'];
const SHORT_WORDS = ['short', 'kingside', 'короткая', 'короткую', 'короткой', 'короткий', 'қысқа', 'кыска', '短'];
const LONG_WORDS = ['long', 'queenside', 'длинная', 'длинную', 'длинной', 'длинный', 'ұзын', 'узын', '长', '長'];

// Voice commands (not moves).
const COMMAND_WORDS = {
  repeat: ['repeat', 'again', 'pardon', 'повтори', 'повторите', 'повторить', 'ещё', 'еще', 'қайтала', 'қайталаңыз', 'кайтала'],
  time: ['time', 'clock', 'clocks', 'время', 'часы', 'уақыт', 'уакыт'],
  pause: ['pause', 'stop', 'sleep', 'пауза', 'стоп', 'хватит', 'тоқта', 'токта', 'кідір'],
  resume: ['resume', 'continue', 'wake', 'start', 'продолжай', 'продолжить', 'продолжаем', 'жалғастыр', 'жалгастыр', 'жалғастыру'],
  yes: ['yes', 'yeah', 'yep', 'yup', 'correct', 'right', 'sure', 'да', 'ага', 'верно', 'точно', 'иә', 'ия', 'иа', 'йә', 'ия', 'әрине', '是', '对', '對', '好'],
  no: ['no', 'nope', 'nah', 'wrong', 'нет', 'не', 'неверно', 'жоқ', 'жок', 'не', '不'],
};

// Words that carry no meaning for a move — don't treat them as "misheard".
const FILLERS = new Set(['to', 'the', 'and', 'on', 'at', 'move', 'play', 'goes', 'go', 'my', 'please', 'okay', 'ok', 'um', 'uh',
  'check', 'mate', 'checkmate', 'square', 'на', 'в', 'ход', 'хожу', 'иду', 'пойду', 'шах', 'мат', 'поле', 'клетку',
  'жүріс', 'жүремін', 'шах', 'мат', '到', '走', '去', '的', '了']);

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
  [/不是|不对|不對|不要/g, ' no '],
  [/是的|对的|對的|没错|沒錯/g, ' yes '],
  [/将军|將軍|将死|將死/g, ' '],
  [/king'?s?[\s-]+side/g, ' kingside '],
  [/queen'?s?[\s-]+side/g, ' queenside '],
  [/\b[o0о]-[o0о]-[o0о]\b/g, ' castle long '],
  [/\b[o0о]-[o0о]\b/g, ' castle short '],
  [/\bbefore\b/g, ' b4 '],
  [/\bafter (?=three|3\b)/g, ' f '],     // "knight after three" = knight f3
  [/ё/g, 'е'],
];

// ---------- Lookup tables ----------
const LOOKUP = new Map();
const add = (words, token) => words.forEach(w => { if (!LOOKUP.has(w)) LOOKUP.set(w, token); });
for (const [p, ws] of Object.entries(PIECE_WORDS)) add(ws, { t: 'piece', v: p });
add(CAPTURE_WORDS, { t: 'capture' });
add(CASTLE_WORDS, { t: 'castle' });
add(SHORT_WORDS, { t: 'short' });
add(LONG_WORDS, { t: 'long' });
for (const [c, ws] of Object.entries(COMMAND_WORDS)) add(ws, { t: 'cmd', v: c });

const FILE_LOOKUP = new Map();   // word -> { v: 'c', weak: bool }
for (const [f, { strong, weak }] of Object.entries(FILE_WORDS)) {
  strong.forEach(w => FILE_LOOKUP.set(w, { v: f, weak: false }));
  weak.forEach(w => { if (!FILE_LOOKUP.has(w)) FILE_LOOKUP.set(w, { v: f, weak: true }); });
}
const RANK_LOOKUP = new Map();
for (const [r, ws] of Object.entries(RANK_WORDS)) ws.forEach(w => RANK_LOOKUP.set(w, r));

// Words long enough to fuzzy-match against (catches typos like "bishup", "ладя").
const FUZZY_WORDS = [...LOOKUP.keys()].filter(w => w.length >= 4 && /^[a-zа-яәіңғүұқөһ]+$/.test(w));

// Cyrillic letters that look/sound like file letters ("е2-е4", "ф3").
const CYR_TO_LAT = { 'а': 'a', 'б': 'b', 'ц': 'c', 'с': 'c', 'д': 'd', 'е': 'e', 'э': 'e', 'ф': 'f', 'г': 'g', 'ж': 'g', 'х': 'h' };

// Typed/compact notation: Nf3, exd5, Rad1, e8=Q, Bxc4+
const SAN_RE = /^([nbrqk])?([a-h])?([1-8])?(x|:)?([a-h][1-8])(?:=?([qrbn]))?[+#!?]*$/;
// Coordinate notation: e2e4, e7e8q
const UCI_RE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

// Files that sound alike — speech recognition confuses these a lot.
const RHYMES = { b: 'cdeg', c: 'bdeg', d: 'bceg', e: 'bcdg', g: 'bcde', a: 'h', h: 'a', f: '' };

/** Edit distance where swapping two neighbouring letters counts as 1 ("kinght" ~ "knight"). */
function lev(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
    }
  }
  return dp[a.length][b.length];
}

/** Closest known word within a small edit distance, or null. */
function fuzzy(w) {
  if (w.length < 4) return null;
  const maxD = w.length >= 7 ? 2 : 1;
  let best = null, bestD = maxD + 1;
  for (const k of FUZZY_WORDS) {
    if (Math.abs(k.length - w.length) > maxD) continue;
    const d = lev(w, k);
    if (d < bestD) { best = k; bestD = d; }
  }
  return bestD <= maxD ? best : null;
}

// ===========================================================
// Tokenizer
// ===========================================================

/**
 * Split text into tokens: piece, file, rank, square, capture, castle,
 * short, long, promo, cmd. Returns { tokens, unknown, fuzzyUsed }.
 */
export function tokenizeDetailed(text) {
  let s = ' ' + String(text).toLowerCase() + ' ';
  for (const [re, rep] of PHRASES) s = s.replace(re, rep);
  s = s.replace(/[　-〿＀-￯,.!?;"«»()]/g, ' ');   // punctuation (incl. Chinese)
  s = s.replace(/([一-鿿])/g, ' $1 ');                       // each Chinese char = a word
  s = s.replace(/([a-hа-я])\s*-\s*(?=[a-hа-я]?[1-8])/gi, '$1 ');     // "e2-e4", "е-2"
  s = s.replace(/([1-8])\s*-\s*/g, '$1 ');

  const words = s.split(/\s+/).filter(Boolean);
  const tokens = [];
  let unknown = 0, fuzzyUsed = false;

  for (const w0 of words) {
    let w = w0.replace(/'s$/, '');
    // Cyrillic notation like "е4" / "е2е4" -> Latin
    if (/[0-9]/.test(w) && /^[а-яx0-9:=]+$/.test(w)) w = [...w].map(ch => CYR_TO_LAT[ch] ?? ch).join('');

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
    if (FILE_LOOKUP.has(w)) {
      const f = FILE_LOOKUP.get(w);
      tokens.push({ t: 'file', v: f.v, weak: f.weak });
      continue;
    }
    if (FILLERS.has(w)) continue;

    // Unknown word: try a close match ("bishup" -> bishop), else count it as misheard.
    const near = fuzzy(w);
    if (near) { tokens.push({ ...LOOKUP.get(near) }); fuzzyUsed = true; continue; }
    if (w.length >= 3 && !/^\d+$/.test(w)) unknown++;
  }

  // Merge "file rank" into a square: "f" "3" -> f3
  const merged = [];
  for (let i = 0; i < tokens.length; i++) {
    const a = tokens[i], b = tokens[i + 1];
    if (a.t === 'file' && b?.t === 'rank') { merged.push({ t: 'square', v: a.v + b.v }); i++; }
    else if (a.t === 'file' && a.weak) continue;        // "see"/"the" without a number = just a word
    else merged.push(a);
  }
  return { tokens: merged, unknown, fuzzyUsed };
}

/** Backwards-compatible: just the tokens. */
export function tokenize(text) { return tokenizeDetailed(text).tokens; }

// ===========================================================
// Intent: what the player meant, before checking legality
// ===========================================================

export function parseIntent(text) {
  const { tokens, unknown, fuzzyUsed } = tokenizeDetailed(text);
  const meta = { unknown, fuzzyUsed };
  const has = (t) => tokens.some(x => x.t === t);
  const squares = tokens.map((x, i) => ({ ...x, i })).filter(x => x.t === 'square');

  // Castling
  if (has('castle') || ((has('short') || has('long')) && squares.length === 0)) {
    const side = has('long') ? 'long' : has('short') ? 'short' : 'any';
    return { castle: side, ...meta };
  }
  if (squares.length === 0) return null;

  const toTok = squares.at(-1);
  const intent = {
    to: toTok.v,
    from: squares.length >= 2 ? squares[0].v : null,
    piece: null, fromFile: null, fromRank: null, promo: null,
    capture: has('capture'),
    ...meta,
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

/** Legal moves fitting an intent. anyPiece: ignore the "no piece = pawn" rule. */
function matchIntent(intent, legalMoves, defaultPromo, { anyPiece = false } = {}) {
  let cands;
  if (intent.castle) {
    cands = legalMoves.filter(m => m.flags.includes('k') || m.flags.includes('q'));
    if (intent.castle === 'short') cands = cands.filter(m => m.flags.includes('k'));
    if (intent.castle === 'long') cands = cands.filter(m => m.flags.includes('q'));
    return cands;
  }
  cands = legalMoves.filter(m => m.to === intent.to);
  if (intent.from) {
    cands = cands.filter(m => m.from === intent.from);
    if (intent.piece) cands = cands.filter(m => m.piece === intent.piece);
  } else if (intent.piece) {
    cands = cands.filter(m => m.piece === intent.piece);
  } else if (!anyPiece) {
    cands = cands.filter(m => m.piece === 'p');      // standard notation: no piece named = pawn
  }
  if (intent.fromFile) cands = cands.filter(m => m.from[0] === intent.fromFile);
  if (intent.fromRank) cands = cands.filter(m => m.from[1] === intent.fromRank);

  // Promotion: 4 moves share from/to — keep the requested piece.
  if (cands.some(m => m.promotion)) {
    const want = intent.promo ?? defaultPromo;
    cands = cands.filter(m => m.promotion === want);
  }
  return cands;
}

/**
 * When the exact words don't give a legal move, look for the one legal move
 * the player most likely said: a missed piece word ("…f3" -> knight f3) or a
 * sound-alike letter ("bishop d5" -> bishop b5). Returns a move or null.
 */
function findGuess(intent, legalMoves, defaultPromo) {
  if (!intent || intent.castle) return null;
  const found = new Map();
  const addAll = (arr) => arr.forEach(m => found.set(m.from + m.to + (m.promotion ?? ''), m));

  // 1) Piece word missed or misheard: any piece to that square.
  if (!intent.piece && !intent.from) addAll(matchIntent(intent, legalMoves, defaultPromo, { anyPiece: true }));

  // 2) Sound-alike letters on the target (and starting) square.
  const swap = (sq) => (sq ? [sq, ...[...(RHYMES[sq[0]] ?? '')].map(f => f + sq[1])] : [null]);
  for (const to of swap(intent.to)) {
    for (const from of swap(intent.from)) {
      if (to === intent.to && from === intent.from) continue;
      addAll(matchIntent({ ...intent, to, from }, legalMoves, defaultPromo));
    }
  }
  return found.size === 1 ? [...found.values()][0] : null;
}

export function parseMove(text, legalMoves, defaultPromo = 'q') {
  const intent = parseIntent(text);
  if (!intent) return { status: 'unrecognized', guess: null, clean: false };

  const clean = !intent.unknown && !intent.fuzzyUsed;

  // A word we couldn't understand + no piece named: it may have been the piece
  // ("kinght f3"), so don't silently assume a pawn if other pieces can go there.
  if (!intent.castle && intent.unknown && !intent.piece && !intent.from) {
    const any = matchIntent(intent, legalMoves, defaultPromo, { anyPiece: true });
    if (any.some(m => m.piece !== 'p')) {
      const pieces = any.filter(m => m.piece !== 'p');
      return { status: 'unsure', clean: false, guess: pieces.length === 1 ? pieces[0] : null };
    }
  }

  const cands = matchIntent(intent, legalMoves, defaultPromo);
  if (cands.length === 1) return { status: 'ok', move: cands[0], clean };
  if (cands.length > 1) return { status: 'ambiguous', moves: cands, intent, clean };
  return { status: 'illegal', intent, clean, guess: findGuess(intent, legalMoves, defaultPromo) };
}

/** Returns 'repeat' | 'time' | 'pause' | 'resume' | 'yes' | 'no' | null for short command phrases. */
export function parseCommand(text) {
  const tokens = tokenize(text);
  if (tokens.some(x => x.t === 'square' || x.t === 'castle')) return null;
  const cmd = tokens.find(x => x.t === 'cmd');
  return cmd ? cmd.v : null;
}
