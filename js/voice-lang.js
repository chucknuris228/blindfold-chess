// ===========================================================
// voice-lang.js — everything the app SAYS, in 4 languages.
// To add a language: copy one block, translate, and add it
// to the language list in index.html (Settings).
// ===========================================================

const fmtMinSec = (ms, m, s) => {
  const t = Math.max(0, Math.round(ms / 1000));
  return [m(Math.floor(t / 60)), s(t % 60)].filter(Boolean).join(' ');
};

export const LANGS = {
  en: {
    label: 'English',
    recog: 'en-US', tts: 'en',
    pieces: { n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' },
    file: f => f.toUpperCase(),
    takes: 'takes',
    castleShort: 'Castles kingside', castleLong: 'Castles queenside',
    check: 'check', mate: 'checkmate',
    promotes: p => `promotes to ${LANGS.en.pieces[p]}`,
    msg: {
      illegal: 'Illegal move.',
      bonus: 'Opponent gets two extra minutes. One more illegal move loses.',
      tryAgain: 'Illegal move. Try again.',
      notUnderstood: "Sorry, I didn't catch that.",
      ambiguous: 'Which one? Please also say the starting square.',
      wait: "Wait, it's not your move.",
      noMoves: 'No moves yet.',
      start: c => `New game. You play ${c === 'w' ? 'white' : 'black'}.`,
      win: 'You win!', lose: 'You lost.', draw: 'Draw.',
      time: (you, opp) => `You have ${you}. Opponent has ${opp}.`,
      paused: 'Voice paused. Say resume to continue.', resumed: 'Listening.',
      confirm: m => `Did you mean ${m}? Say yes or no.`, cancelled: 'OK. Say your move again.',
      start2p: 'New game for two players. White to move.', whiteWins: 'White wins.', blackWins: 'Black wins.',
    },
    fmtTime: ms => fmtMinSec(ms, m => m ? `${m} minutes` : '', s => `${s} seconds`),
  },

  ru: {
    label: 'Русский',
    recog: 'ru-RU', tts: 'ru',
    pieces: { n: 'Конь', b: 'Слон', r: 'Ладья', q: 'Ферзь', k: 'Король' },
    file: f => ({ a: 'а', b: 'бэ', c: 'цэ', d: 'дэ', e: 'е', f: 'эф', g: 'жэ', h: 'аш' })[f],
    takes: 'бьёт',
    castleShort: 'Короткая рокировка', castleLong: 'Длинная рокировка',
    check: 'шах', mate: 'мат',
    promotes: p => `превращение в ${({ q: 'ферзя', r: 'ладью', b: 'слона', n: 'коня' })[p]}`,
    msg: {
      illegal: 'Невозможный ход.',
      bonus: 'Сопернику добавлено две минуты. Ещё один невозможный ход — поражение.',
      tryAgain: 'Невозможный ход. Попробуйте ещё раз.',
      notUnderstood: 'Не расслышал, повторите.',
      ambiguous: 'Какой именно? Назовите и начальное поле.',
      wait: 'Подождите, сейчас не ваш ход.',
      noMoves: 'Ходов ещё не было.',
      start: c => `Новая партия. Вы играете ${c === 'w' ? 'белыми' : 'чёрными'}.`,
      win: 'Вы победили!', lose: 'Вы проиграли.', draw: 'Ничья.',
      time: (you, opp) => `У вас ${you}. У соперника ${opp}.`,
      paused: 'Голос на паузе. Скажите: продолжай.', resumed: 'Слушаю.',
      confirm: m => `Вы имели в виду: ${m}? Скажите да или нет.`, cancelled: 'Хорошо. Повторите ход.',
      start2p: 'Новая партия на двоих. Ход белых.', whiteWins: 'Белые победили.', blackWins: 'Чёрные победили.',
    },
    fmtTime: ms => fmtMinSec(ms, m => m ? `${m} мин.` : '', s => `${s} сек.`),
  },

  kk: {
    label: 'Қазақша',
    recog: 'kk-KZ', tts: 'kk', fallback: 'ru',   // few devices have a Kazakh voice
    pieces: { n: 'Ат', b: 'Піл', r: 'Тура', q: 'Уәзір', k: 'Патша' },
    file: f => ({ a: 'а', b: 'бэ', c: 'цэ', d: 'дэ', e: 'е', f: 'эф', g: 'жэ', h: 'аш' })[f],
    takes: 'алады',
    castleShort: 'Қысқа рокировка', castleLong: 'Ұзын рокировка',
    check: 'шах', mate: 'мат',
    promotes: p => `${({ q: 'уәзірге', r: 'тураға', b: 'пілге', n: 'атқа' })[p]} айналады`,
    msg: {
      illegal: 'Ереже бойынша мүмкін емес жүріс.',
      bonus: 'Қарсыласқа екі минут қосылды. Тағы бір қате жүріс — жеңіліс.',
      tryAgain: 'Мүмкін емес жүріс. Қайталап көріңіз.',
      notUnderstood: 'Түсінбедім, қайталаңыз.',
      ambiguous: 'Қайсысы? Бастапқы торды да атаңыз.',
      wait: 'Күтіңіз, қазір сіздің жүрісіңіз емес.',
      noMoves: 'Әлі жүріс жоқ.',
      start: c => `Жаңа ойын. Сіз ${c === 'w' ? 'ақ' : 'қара'} тастармен ойнайсыз.`,
      win: 'Сіз жеңдіңіз!', lose: 'Сіз жеңілдіңіз.', draw: 'Тең ойын.',
      time: (you, opp) => `Сізде ${you}. Қарсыласта ${opp}.`,
      paused: 'Дауыс кідіртілді. Жалғастыр деңіз.', resumed: 'Тыңдап тұрмын.',
      confirm: m => `${m} дегіңіз келді ме? Иә немесе жоқ деңіз.`, cancelled: 'Жарайды. Жүрісті қайталаңыз.',
      start2p: 'Екі ойыншыға жаңа ойын. Ақтардың жүрісі.', whiteWins: 'Ақтар жеңді.', blackWins: 'Қаралар жеңді.',
    },
    fmtTime: ms => fmtMinSec(ms, m => m ? `${m} минут` : '', s => `${s} секунд`),
  },

  zh: {
    label: '中文',
    recog: 'zh-CN', tts: 'zh',
    pieces: { n: '马', b: '象', r: '车', q: '后', k: '王' },
    file: f => f.toUpperCase(),
    takes: '吃',
    castleShort: '短易位', castleLong: '长易位',
    check: '将军', mate: '将死',
    promotes: p => `升变为${LANGS.zh.pieces[p]}`,
    msg: {
      illegal: '不合规则的走法。',
      bonus: '对手加两分钟。再走一次不合规则的棋就判负。',
      tryAgain: '不合规则的走法，请再试一次。',
      notUnderstood: '没听清，请再说一遍。',
      ambiguous: '哪一个？请同时说出起始格。',
      wait: '请稍等，现在不是你走。',
      noMoves: '还没有走棋。',
      start: c => `新对局。你执${c === 'w' ? '白' : '黑'}棋。`,
      win: '你赢了！', lose: '你输了。', draw: '和棋。',
      time: (you, opp) => `你还有${you}。对手还有${opp}。`,
      paused: '语音已暂停。说继续即可恢复。', resumed: '我在听。',
      confirm: m => `你是说${m}吗？请说是或不是。`, cancelled: '好的，请再说一遍你的走法。',
      start2p: '双人新对局。白方先走。', whiteWins: '白方胜。', blackWins: '黑方胜。',
    },
    fmtTime: ms => fmtMinSec(ms, m => m ? `${m}分` : '', s => `${s}秒`),
  },
};

/** Turn a chess.js move object into words: "Knight takes F 7, check". */
export function moveToSpeech(move, langCode) {
  const L = LANGS[langCode] ?? LANGS.en;
  const sq = s => `${L.file(s[0])} ${s[1]}`;
  let text;
  if (move.flags.includes('k')) text = L.castleShort;
  else if (move.flags.includes('q')) text = L.castleLong;
  else if (move.piece === 'p') {
    text = move.captured ? `${L.file(move.from[0])} ${L.takes} ${sq(move.to)}` : sq(move.to);
  } else {
    text = `${L.pieces[move.piece]} ${move.captured ? L.takes + ' ' : ''}${sq(move.to)}`;
  }
  if (move.promotion) text += `, ${L.promotes(move.promotion)}`;
  if (move.san.includes('#')) text += `, ${L.mate}`;
  else if (move.san.includes('+')) text += `, ${L.check}`;
  return text;
}
