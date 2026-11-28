// ===========================================================
// main.js — wires the board, game, clock, engine and voice together.
//
// Flow:  startGame() -> afterTurnChange() -> (player click/voice | botMove())
//        -> afterTurnChange() -> ... -> endGame()
// ===========================================================

import { BoardView } from './board.js';
import { Game, ILLEGAL_BONUS_MS } from './game.js';
import { Clock, parseTimeControl } from './clock.js';
import { Engine } from './engine.js';
import { BOTS, getBot } from './bots.js';
import { loadSettings, saveSettings, THEMES } from './settings.js';
import { parseMove, parseCommand } from './move-parser.js';
import { LANGS, moveToSpeech } from './voice-lang.js';
import { Speaker } from './speech-out.js';
import { Listener } from './speech-in.js';
import { loadGames, saveGame, updateGame, clearGames, stats } from './history.js';
import { MATE, toWhiteCp, winPct, fmtEval, classify, LABELS } from './analysis.js';
import { Chess } from '../lib/chess.js';
import { DEDICATION } from './dedication.js';
import { Net, newCode, cleanCode } from './net.js';

// ---------- helpers ----------
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const other = (c) => (c === 'w' ? 'b' : 'w');

// ---------- App state ----------
const settings = loadSettings();
const engine = new Engine();
const board = new BoardView($('board'), onSquareClick);

let game = null;          // Game
let clock = null;         // Clock
let bot = getBot(settings.botId);
let playerColor = 'w';
let selected = null;      // "from" square the player clicked
let gameId = 0;           // bumps on every new game, to ignore stale async results
let engineOk = false;
let voiceStandby = false;
let currentTime = '5+0';  // time control of the running game
let mode = 'bot';         // 'bot' = vs Stockfish, '2p' = two humans on one device, 'online' = vs a friend on another device
let oppName = 'Friend';   // online opponent's name
let lastRecord = null;    // the most recently finished game (for "Review game")
let review = null;
let pendingGuess = null;  // { move, at } — waiting for "yes"/"no" after "Did you mean …?"        // { record, fens, moves, idx } while reviewing a game  // "pause" said: mic stays on but ignores moves until "resume"

// ---------- Voice ----------
const mic = new Listener({ onResult: handleSpeech, onState: renderMicState });
const speaker = new Speaker({
  onStart: () => mic.pause(),      // don't let the mic hear the app talking
  onEnd: () => mic.resume(),
});

/** Language actually used for speaking (Kazakh may fall back to Russian). */
const outLang = () => speaker.effectiveLang(settings.lang);
const T = () => LANGS[outLang()].msg;
const say = (text) => speaker.say(text, outLang());

// ---------- Two-player helpers ----------
const sideName = (c) => (c === 'w' ? 'White' : 'Black');
/** Can a human move right now? (always in 2-player mode) */
const humanTurn = () => mode === '2p' || game.turn === playerColor;
/** Display name of a side: "You" / bot name, or White / Black in 2-player mode. */
const nameOf = (c) => (mode === '2p' ? sideName(c) : c === playerColor ? 'You' : mode === 'online' ? oppName : bot.name);

// ===========================================================
// Theme (colours)
// ===========================================================

function applyTheme() {
  const t = settings.theme, root = document.documentElement.style;
  root.setProperty('--sq-light', t.light);
  root.setProperty('--sq-dark', t.dark);
  root.setProperty('--accent', t.accent);
  root.setProperty('--bg', t.bg);
}

// ===========================================================
// Rendering
// ===========================================================

function renderAll() {
  if (review) return renderReview();
  const reveal = settings.showPieces || (game && game.over);
  const last = game?.history().at(-1);
  board.render({
    pieceAt: reveal && game ? (sq) => game.pieceAt(sq) : null,
    selected,
    lastMove: settings.highlightLastMove && last ? { from: last.from, to: last.to } : null,
    coords: settings.coords,
  });
  renderBars();
  renderMoveList();
  $('movelist-card').classList.toggle('hidden', !settings.showMoveList);
}

function renderBars() {
  const kingImg = (c) => `<img src="img/pieces/${c}K.svg" alt="" style="object-fit:contain;background:none">`;
  const opp = other(playerColor);
  if (mode === '2p') {
    $('top-avatar').innerHTML = kingImg(opp);
    $('top-name').textContent = sideName(opp);
    $('top-rating').textContent = '';
    $('bottom-name').textContent = sideName(playerColor);
  } else if (mode === 'online') {
    $('top-avatar').innerHTML = kingImg(opp);
    $('top-name').textContent = oppName;
    $('top-rating').innerHTML = net.connected ? '<span class="net-badge">online</span>' : '<span class="net-badge off">offline</span>';
    $('bottom-name').textContent = 'You';
  } else {
    $('top-avatar').innerHTML = `<img src="${bot.avatar}" alt="">`;
    $('top-name').textContent = bot.name;
    $('top-rating').textContent = `(${bot.elo})`;
    $('bottom-name').textContent = 'You';
  }
  $('bottom-avatar').innerHTML = kingImg(playerColor);

  const limit = settings.illegalRule === 'fide' ? '/2' : '';
  const strikes = (c) => { const n = game ? game.illegal[c] : 0; return n > 0 ? `Illegal ${n}${limit}` : ''; };
  $('bottom-strikes').textContent = strikes(playerColor);
  $('top-strikes').textContent = strikes(opp);
  renderClocks();
}

function renderClocks() {
  if (!clock) return;
  const setClock = (el, color) => {
    const ms = clock.time[color];
    el.textContent = Clock.format(ms);
    el.classList.toggle('active', clock.active === color);
    el.classList.toggle('low', Number.isFinite(ms) && ms < 20_000);
  };
  setClock($('bottom-clock'), playerColor);
  setClock($('top-clock'), other(playerColor));
}

function renderMoveList() {
  const ol = $('movelist');
  ol.innerHTML = '';
  if (!game) return;
  const h = game.history();
  for (let i = 0; i < h.length; i += 2) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="num">${i / 2 + 1}.</span><span>${h[i].san}</span><span>${h[i + 1]?.san ?? ''}</span>`;
    ol.appendChild(li);
  }
  ol.scrollTop = ol.scrollHeight;
}

function showLastMove(move, who) {
  $('last-move').innerHTML = `${move.san}<small>${who} · ${moveToSpeech(move, 'en')}</small>`;
}

function setStatus(text) { $('status').textContent = text; }

let msgTimer = null;
function showMessage(type, text, ms = 6000) {
  const el = $('message');
  el.className = `message ${type}`;
  el.textContent = text;
  clearTimeout(msgTimer);
  if (ms) msgTimer = setTimeout(clearMessage, ms);
}
function clearMessage() { $('message').className = 'message hidden'; }

function renderMicState(state) {
  const btn = $('btn-mic'), label = $('mic-state');
  if (state === 'listening' && voiceStandby) state = 'standby';
  btn.classList.toggle('on', ['listening', 'paused', 'standby'].includes(state));
  btn.classList.toggle('paused', state === 'paused' || state === 'standby');
  if (state === 'listening') label.textContent = `Listening · ${LANGS[settings.lang].label}`;
  else if (state === 'standby') label.textContent = 'Paused — say “resume”';
  else if (state === 'paused') label.textContent = 'Speaking…';
  else if (state === 'off') label.textContent = 'Voice off';
  else if (state === 'error:not-supported') label.textContent = 'Voice input not supported here — use Chrome';
  else if (state.startsWith('error:not-allowed')) label.textContent = 'Microphone blocked — allow it in the address bar';
  else label.textContent = state;
}

// ===========================================================
// Game flow
// ===========================================================

async function startGame({ mode: newMode = 'bot', botId, color, time, rule }) {
  const myId = ++gameId;
  engine.stop();
  clock?.stop();
  speaker.cancel();
  clearMessage();
  $('overlay').classList.add('hidden');
  $('last-move').textContent = '—';

  exitReview();
  pendingGuess = null;
  currentTime = time;
  mode = newMode;
  if (mode !== 'online' && net.connected) net.close();   // leaving an online match
  bot = getBot(botId);
  playerColor = mode === '2p' ? 'w' : color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
  game = new Game({ illegalRule: rule ?? settings.illegalRule });
  $('overlay-rematch').classList.toggle('hidden', mode !== 'online');
  selected = null;

  clock = new Clock({ ...parseTimeControl(time), onTick: renderClocks, onFlag });
  board.setOrientation(playerColor);
  renderAll();

  if (mode === 'bot') {
    setStatus(`Setting up ${bot.name}…`);
    await engine.configure(bot);
    if (myId !== gameId) return;    // another game was started meanwhile
    say(T().start(playerColor));
  } else if (mode === 'online') {
    say(T().start(playerColor));
  } else {
    say(T().start2p);
  }
  clock.start('w');
  afterTurnChange();
}

/** Called after every move (and at game start). */
function afterTurnChange() {
  renderAll();
  if (game.over) return endGame();
  if (mode === '2p') {
    setStatus(`${sideName(game.turn)} to move — click two squares or say it.`);
  } else if (game.turn === playerColor) {
    setStatus('Your move — click two squares or say it.');
  } else if (mode === 'online') {
    setStatus(`Waiting for ${oppName}…`);
  } else {
    botMove();
  }
}

// ---------- Player input: clicks ----------

function onSquareClick(sq) {
  if (review || !game || game.over) return;
  if (!humanTurn()) {
    showMessage('info', `Wait — it's ${nameOf(other(playerColor))}'s move.`, 2000);
    return;
  }
  // First click: remember the "from" square. Any square is allowed —
  // blindfold, you're not told whether a piece is there.
  if (!selected) { selected = sq; renderAll(); return; }
  if (selected === sq) { selected = null; renderAll(); return; }   // click again = cancel

  const from = selected;
  selected = null;
  handleAttempt(game.tryMove(from, sq, settings.promotion), [from, sq], false);
}

// ---------- Player input: voice ----------

function handleSpeech(alternatives, confidence = 0) {
  $('heard').textContent = `Heard: “${alternatives[0]}”`;

  // Commands work any time.
  const cmd = parseCommand(alternatives[0]);
  if (cmd === 'resume') { voiceStandby = false; renderMicState(mic.wanted ? 'listening' : 'off'); return say(T().resumed); }
  if (voiceStandby) return;                        // paused by voice: ignore everything else
  if (cmd === 'pause') { voiceStandby = true; renderMicState(mic.wanted ? 'standby' : 'off'); return say(T().paused); }
  if (cmd === 'repeat') return repeatLastMove();
  if (cmd === 'time') return sayTime();
  if (cmd === 'yes' || cmd === 'no') return answerGuess(cmd === 'yes');

  if (!game || game.over) return;
  if (!humanTurn()) return say(T().wait);

  // Try every alternative transcript; the first legal move wins.
  pendingGuess = null;
  const legal = game.legalMoves();
  let ambiguous = null, illegal = null, unsure = null, guess = null;
  for (const text of alternatives) {
    const r = parseMove(text, legal, settings.promotion);
    if (r.status === 'ok') return playVoiceMove(r.move);
    if (r.status === 'ambiguous') ambiguous ??= r;
    if (r.status === 'illegal') illegal ??= r;
    if (r.status === 'unsure') unsure ??= r;
    guess ??= r.guess ?? null;
  }

  if (ambiguous) return say(T().ambiguous);

  // Was this probably a speech-recognition mistake rather than a real illegal move?
  // (confidence 0 = the browser didn't say; some browsers never report it)
  const lowConfidence = confidence > 0 && confidence < 0.9;
  const unsureHearing = !!unsure || (illegal && (!illegal.clean || lowConfidence || confidence === 0 || settings.voiceIllegal === 'retry'));
  if (guess && unsureHearing) return askGuess(guess);

  // Only a clearly heard, fully understood illegal move counts as illegal.
  if (illegal && illegal.clean && !lowConfidence) {
    if (settings.voiceIllegal === 'penalize') {
      return handleAttempt(game.registerIllegal(game.turn), [], true);
    }
    showMessage('warn', `Illegal move heard: “${alternatives[0]}”. Try again.`);
    return say(T().tryAgain);
  }
  logMisheard(alternatives);
  say(T().notUnderstood);
}

function playVoiceMove(move) {
  selected = null;
  pendingGuess = null;
  const res = game.tryMove(move.from, move.to, move.promotion ?? settings.promotion);
  handleAttempt(res, [move.from, move.to], true);
}

/** "Did you mean bishop b5?" — wait for yes/no. */
function askGuess(move) {
  pendingGuess = { move, at: Date.now() };
  showMessage('info', `Did you mean ${move.san}? Say “yes” or “no”.`, 15000);
  say(T().confirm(moveToSpeech(move, outLang())));
}

function answerGuess(yes) {
  const g = pendingGuess;
  pendingGuess = null;
  if (!g || Date.now() - g.at > 20000 || !game || game.over || !humanTurn()) return;
  clearMessage();
  if (yes) playVoiceMove(g.move);
  else say(T().cancelled);
}

// ---------- Misheard log (shown in Help, so phrases can be added to the parser) ----------
const MISHEARD_KEY = 'bct.misheard';
function loadMisheard() {
  try { return JSON.parse(localStorage.getItem(MISHEARD_KEY) || '[]'); } catch { return []; }
}
function logMisheard(alternatives) {
  const list = loadMisheard();
  list.unshift({ text: alternatives.join('  |  '), lang: settings.lang, at: new Date().toISOString() });
  try { localStorage.setItem(MISHEARD_KEY, JSON.stringify(list.slice(0, 40))); } catch { /* ignore */ }
}
function renderMisheard() {
  const list = loadMisheard();
  $('misheard-list').innerHTML = list.length
    ? list.map(x => `<li><span>${x.lang}</span> ${x.text.replace(/[<>&]/g, '')}</li>`).join('')
    : '<li class="note">Nothing yet — everything was understood.</li>';
}

// ---------- Shared result handling ----------

function handleAttempt(res, squares, byVoice) {
  if (res.ok) {
    const mover = res.move.color;
    clearMessage();
    clock.press(mover);
    if (mode === 'online') net.send({ t: 'move', uci: res.move.from + res.move.to + (res.move.promotion ?? ''), times: clock.unlimited ? null : { ...clock.time } });
    showLastMove(res.move, nameOf(mover));
    // In 2-player mode every move is announced so the other player hears it.
    if (mode === '2p' || (byVoice && settings.confirmMyMoves)) say(moveToSpeech(res.move, outLang()));
    return afterTurnChange();
  }
  if (!res.illegal) return;

  board.flashBad(squares);
  const mover = game.turn;          // an illegal move doesn't change whose turn it is
  const opp = other(mover);
  if (mode === 'online') net.send({ t: 'illegal' });
  if (res.penalty === 'warning') {
    showMessage('warn', `Illegal move${mode === '2p' ? ` by ${sideName(mover)}` : ''}. Practice mode: no penalty. Illegal moves so far: ${res.count}.`);
    say(T().tryAgain);
  } else if (res.penalty === 'time') {
    clock.addTime(opp, ILLEGAL_BONUS_MS);
    const bonus = clock.unlimited ? 'No clock, so no time bonus.' : `${nameOf(opp)} gets +2:00.`;
    showMessage('error', `Illegal move! ${bonus} One more illegal move loses the game.`, 0);
    say(`${T().illegal} ${T().bonus}`);
  } else {
    say(T().illegal);
  }
  // 'loss': game.result is already set, so afterTurnChange -> endGame.
  afterTurnChange();
}

// ---------- Bot ----------

async function botMove() {
  const myId = gameId;
  const botColor = other(playerColor);
  setStatus(`${bot.name} is thinking…`);

  const t0 = performance.now();
  const myTime = clock.time[botColor];
  let uci = null;

  if (bot.randomRate && Math.random() < bot.randomRate) {
    uci = game.randomUci();                       // a "human" blunder
  } else {
    uci = await engine.bestMove(game.fen,
      bot.depth ? { depth: bot.depth } : { movetime: thinkTime(myTime) });
  }

  // Don't move instantly — it feels unnatural and is hard to follow blindfold.
  const wait = humanDelay(myTime) - (performance.now() - t0);
  if (wait > 0) await sleep(wait);

  if (myId !== gameId || game.over) return;       // game ended / restarted meanwhile
  if (!uci) uci = game.randomUci();               // safety net

  const move = game.applyUci(uci);
  clock.press(botColor);
  showLastMove(move, bot.name);
  if (settings.speakMoves) say((settings.sayBotName ? `${bot.name}. ` : '') + moveToSpeech(move, outLang()));
  afterTurnChange();
}

/** Engine search time for strong bots, based on remaining clock time. */
function thinkTime(remainingMs) {
  if (!Number.isFinite(remainingMs)) return 1000;
  return Math.min(1500, Math.max(100, remainingMs / 40 + clock.inc / 2));
}

/** Minimum time before the bot's move appears. */
function humanDelay(remainingMs) {
  const base = 500 + Math.random() * 700;
  return Number.isFinite(remainingMs) ? Math.min(base, remainingMs / 30) : base;
}

function onFlag(color) {
  if (game.over) return;
  game.flag(color);
  if (mode === 'online') net.send({ t: 'flag', color });
  afterTurnChange();
}

function endGame() {
  clock.stop();
  engine.stop();
  selected = null;
  renderAll();               // reveals the final position

  const { winner, reason } = game.result;
  let title, spoken;
  if (winner === null) { title = 'Draw'; spoken = T().draw; }
  else if (mode === '2p') { title = `${sideName(winner)} Won`; spoken = winner === 'w' ? T().whiteWins : T().blackWins; }
  else if (winner === playerColor) { title = 'You Won!'; spoken = T().win; }
  else { title = `${nameOf(winner)} Won`; spoken = T().lose; }

  lastRecord = recordGame();

  $('overlay-title').textContent = title;
  $('overlay-text').textContent = `by ${reason}`;
  $('overlay').classList.remove('hidden');
  setStatus(`Game over: ${title} (${reason}).`);
  say(spoken);
}

/** Save the finished game to history and return the record. */
function recordGame() {
  const { winner, reason } = game.result;
  const c = game.chess;
  const pgnName = (col) => (mode === '2p' ? `${sideName(col)} player` : col === playerColor ? 'You' : mode === 'online' ? oppName : `${bot.name} (${bot.elo})`);
  c.setHeader('Event', { '2p': 'Blindfold Chess Trainer (2 players)', online: 'Blindfold Chess Trainer (online)' }[mode] ?? 'Blindfold Chess Trainer');
  c.setHeader('Date', new Date().toISOString().slice(0, 10).replaceAll('-', '.'));
  c.setHeader('White', pgnName('w'));
  c.setHeader('Black', pgnName('b'));
  c.setHeader('Result', winner === 'w' ? '1-0' : winner === 'b' ? '0-1' : '1/2-1/2');
  c.setHeader('TimeControl', currentTime);
  c.setHeader('Termination', reason);

  const record = {
    id: Date.now().toString(36),
    date: new Date().toISOString(),
    mode,
    botId: bot.id,
    botName: mode === '2p' ? '2 players' : mode === 'online' ? oppName : bot.name,
    botElo: mode === 'bot' ? bot.elo : '',
    botAvatar: mode === 'bot' ? bot.avatar : `img/pieces/${other(playerColor)}K.svg`,
    playerColor, time: currentTime, winner, reason,
    outcome: winner === null ? 'draw' : winner === playerColor ? 'win' : 'loss',
    moves: game.history().map(m => m.san),
    pgn: c.pgn(),
    illegal: game.illegal[playerColor],
    illegalBoth: { ...game.illegal },
  };
  saveGame(record);
  return record;
}

// ===========================================================
// Review mode: step through a finished game with pieces shown
// ===========================================================

function openReview(record) {
  if (game && !game.over) {
    showMessage('warn', 'Finish or resign the current game first.');
    return;
  }
  const c = new Chess();
  const fens = [c.fen()], moves = [];
  for (const san of record.moves) {
    moves.push(c.move(san));
    fens.push(c.fen());
  }
  review = { record, fens, moves, idx: moves.length };   // start at the final position
  speaker.cancel();
  document.body.classList.add('reviewing');
  $('play-panel').classList.add('hidden');
  $('review-panel').classList.remove('hidden');
  $('overlay').classList.add('hidden');
  board.setOrientation(record.playerColor);

  const outcome = record.mode === '2p'
    ? (record.winner ? `${sideName(record.winner)} Won` : 'Draw')
    : { win: 'You Won', loss: 'You Lost', draw: 'Draw' }[record.outcome];
  $('rv-title').textContent = `${outcome} · by ${record.reason}`;
  $('rv-sub').textContent = (record.mode === '2p' ? '2 players' : `vs ${record.botName}${record.botElo ? ` (${record.botElo})` : ''}${record.mode === 'online' ? ' · online' : ''}`) +
    ` · ${fmtDate(record.date)} · ${fmtTc(record.time)}` + (record.illegal ? ` · ${record.illegal} illegal` : '');

  // Clickable move list
  const ol = $('rv-moves');
  ol.innerHTML = '';
  for (let i = 0; i < moves.length; i += 2) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="num">${i / 2 + 1}.</span>` +
      `<span class="mv" data-i="${i + 1}">${moves[i].san}</span>` +
      (moves[i + 1] ? `<span class="mv" data-i="${i + 2}">${moves[i + 1].san}</span>` : '<span></span>');
    ol.appendChild(li);
  }
  renderReview();
  runAnalysis(review);
}

/** Analyse every position with Stockfish (full strength). Saved with the game, so it runs only once. */
async function runAnalysis(rv) {
  const n = rv.fens.length;
  const saved = rv.record.analysis;
  if (saved && saved.evals.length === n) {
    rv.analysis = { ...saved, done: true };
    return renderReview();
  }
  const evals = new Array(n).fill(null), best = new Array(n).fill(null);
  rv.analysis = { evals, best, done: false, progress: 0 };
  renderReview();
  await engine.configure({ skill: 20 });          // full strength, no Elo limit

  for (let i = 0; i < n; i++) {
    if (review !== rv) return;                   // review closed
    const pos = new Chess(rv.fens[i]);
    if (pos.isCheckmate()) evals[i] = pos.turn() === 'w' ? -MATE : MATE;
    else if (pos.isGameOver()) evals[i] = 0;     // stalemate / draw
    else {
      const res = await engine.analyse(rv.fens[i], { movetime: 250 });
      if (!res || review !== rv) return;
      evals[i] = toWhiteCp(res, pos.turn());
      best[i] = res.best;
    }
    rv.analysis.progress = (i + 1) / n;
    renderReview();
  }
  rv.analysis.done = true;
  rv.record.analysis = { evals, best };
  updateGame(rv.record);
  renderReview();
}

/** Quality of move i (0-based ply), or null if not analysed yet. */
function moveQuality(rv, i) {
  const a = rv.analysis;
  if (!a || a.evals[i] === null || a.evals[i + 1] === null) return null;
  const m = rv.moves[i];
  const uci = m.from + m.to + (m.promotion ?? '');
  return classify(a.evals[i], a.evals[i + 1], m.color, a.best[i] === uci);
}

function uciToSan(fen, uci) {
  try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; }
  catch { return uci; }
}

/** Draw a green arrow for the engine's suggested move (or clear it). */
function drawArrow(uci) {
  const svg = $('arrows');
  if (!uci) { svg.innerHTML = ''; return; }
  const flip = board.orientation === 'b';
  const pt = (sq) => {
    const f = sq.charCodeAt(0) - 97, r = Number(sq[1]);
    return flip ? [7 - f + 0.5, r - 0.5] : [f + 0.5, 8 - r + 0.5];
  };
  const [x1, y1] = pt(uci.slice(0, 2)), [x2, y2] = pt(uci.slice(2, 4));
  const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
  const hx = x2 - ux * 0.35, hy = y2 - uy * 0.35;              // where the head starts
  const px = -uy * 0.22, py = ux * 0.22;                        // head half-width
  svg.innerHTML =
    `<line x1="${x1}" y1="${y1}" x2="${hx}" y2="${hy}" stroke="rgba(129,182,76,.85)" stroke-width="0.16" stroke-linecap="round"/>` +
    `<polygon points="${x2},${y2} ${hx + px},${hy + py} ${hx - px},${hy - py}" fill="rgba(129,182,76,.85)"/>`;
}

function renderAnalysisPanel(rv) {
  const a = rv.analysis;
  const prog = $('rv-progress'), table = $('rv-summary');
  if (!a || !a.done) {
    prog.classList.remove('hidden');
    table.classList.add('hidden');
    $('rv-progress-fill').style.width = `${Math.round((a?.progress ?? 0) * 100)}%`;
    $('rv-progress-text').textContent = `Analysing… ${Math.round((a?.progress ?? 0) * 100)}%`;
    return;
  }
  prog.classList.add('hidden');
  table.classList.remove('hidden');

  // Per-side totals
  const sides = { w: { acc: [], best: 0, inaccuracy: 0, mistake: 0, blunder: 0 }, b: { acc: [], best: 0, inaccuracy: 0, mistake: 0, blunder: 0 } };
  rv.moves.forEach((m, i) => {
    const q = moveQuality(rv, i);
    if (!q) return;
    const s = sides[m.color];
    s.acc.push(q.accuracy);
    if (q.label in s) s[q.label]++;
  });
  const pc = rv.record.playerColor, oc = other(pc);
  const label = (c) => (rv.record.mode === '2p' ? sideName(c) : c === pc ? 'You' : rv.record.botName);
  const avg = (arr) => (arr.length ? (arr.reduce((x, y) => x + y, 0) / arr.length).toFixed(1) : '–');
  const row = (name, key, cls = '') =>
    `<tr><td class="${cls}">${name}</td><td class="${cls}">${sides[pc][key]}</td><td class="${cls}">${sides[oc][key]}</td></tr>`;
  table.innerHTML =
    `<tr><th></th><th>${label(pc)}</th><th>${label(oc)}</th></tr>` +
    `<tr class="acc"><td>Accuracy</td><td>${avg(sides[pc].acc)}</td><td>${avg(sides[oc].acc)}</td></tr>` +
    row('Best', 'best', 'q-best') + row('Inaccuracies', 'inaccuracy', 'q-inacc') +
    row('Mistakes', 'mistake', 'q-mistake') + row('Blunders', 'blunder', 'q-blunder');
}

function renderReview() {
  const { fens, moves, idx, record } = review;
  const pos = new Chess(fens[idx]);
  const last = idx > 0 ? moves[idx - 1] : null;
  board.render({
    pieceAt: (sq) => pos.get(sq),
    selected: null,
    lastMove: last ? { from: last.from, to: last.to } : null,
    coords: settings.coords === 'none' ? 'edges' : settings.coords,
  });
  $('top-avatar').innerHTML = record.mode === '2p'
    ? `<img src="img/pieces/${other(record.playerColor)}K.svg" alt="" style="object-fit:contain;background:none">`
    : `<img src="${record.botAvatar ?? getBot(record.botId).avatar}" alt="">`;
  const twoP = record.mode === '2p';
  $('top-name').textContent = twoP ? sideName(other(record.playerColor)) : record.botName;
  $('top-rating').textContent = twoP || !record.botElo ? '' : `(${record.botElo})`;
  $('bottom-name').textContent = twoP ? sideName(record.playerColor) : 'You';
  $('top-strikes').textContent = '';
  $('bottom-avatar').innerHTML = `<img src="img/pieces/${record.playerColor}K.svg" alt="" style="object-fit:contain;background:none">`;
  $('bottom-strikes').textContent = '';

  for (const el of $('rv-moves').querySelectorAll('.mv')) {
    const i = Number(el.dataset.i);
    const q = moveQuality(review, i - 1);
    const L = q && LABELS[q.label];
    el.innerHTML = `${moves[i - 1].san}${L && L.sym ? `<span class="sym ${L.cls}">${L.sym}</span>` : ''}`;
    el.classList.toggle('cur', i === idx);
    if (i === idx) el.scrollIntoView({ block: 'nearest' });
  }

  // Eval bar
  const a = review.analysis;
  const ev = a ? a.evals[idx] : null;
  const bar = $('evalbar');
  bar.classList.toggle('hidden', ev === null);
  if (ev !== null) {
    const whitePct = winPct(ev);
    // With Black at the bottom, flip the bar so the bottom colour matches the bottom player.
    const fillPct = board.orientation === 'w' ? whitePct : 100 - whitePct;
    bar.style.setProperty('--w', `${fillPct}%`);
    $('evalfill').style.background = board.orientation === 'w' ? '#fff' : '#403d39';
    bar.style.background = board.orientation === 'w' ? '#403d39' : '#fff';
    $('evaltext').textContent = fmtEval(ev).replace('+', '');
    bar.classList.toggle('black-better', (ev < 0) === (board.orientation === 'w'));
  }

  // Comment + best-move arrow for the move just played
  const q = idx > 0 ? moveQuality(review, idx - 1) : null;
  const bestUci = idx > 0 && a ? a.best[idx - 1] : null;
  drawArrow(q && q.label !== 'best' && bestUci ? bestUci : null);
  if (idx === 0) $('rv-comment').textContent = 'Starting position. Use ‹ › or the arrow keys.';
  else if (!q) $('rv-comment').textContent = `${last.san} — analysing…`;
  else {
    const L = LANGS_Q[q.label];
    let html = `<b>${last.san}</b> ${L.text.replace('%', `<span class="${LABELS[q.label].cls}"><b>${L.word}</b></span>`)}.`;
    if (q.label !== 'best' && bestUci) html += ` Best was <b class="q-best">${uciToSan(review.fens[idx - 1], bestUci)}</b>.`;
    html += ` <span class="rv-sub">Eval ${fmtEval(a.evals[idx])}</span>`;
    $('rv-comment').innerHTML = html;
  }
  renderAnalysisPanel(review);
  $('rv-pos').textContent = idx === 0 ? 'Starting position'
    : `Move ${Math.ceil(idx / 2)}${idx % 2 ? '' : '…'} ${last.san}  (${idx}/${moves.length})`;
}

function reviewGo(i) {
  if (!review) return;
  review.idx = Math.max(0, Math.min(review.moves.length, i));
  renderReview();
}

function exitReview() {
  if (!review) return;
  review = null;
  engine.stop();
  drawArrow(null);
  $('evalbar').classList.add('hidden');
  document.body.classList.remove('reviewing');
  $('play-panel').classList.remove('hidden');
  $('review-panel').classList.add('hidden');
  if (game) board.setOrientation(playerColor);
  renderAll();
}

async function copyPgn() {
  const pgn = review?.record.pgn;
  if (!pgn) return;
  try {
    await navigator.clipboard.writeText(pgn);
    $('rv-copy').textContent = 'Copied!';
  } catch {
    // Fallback for browsers that block the clipboard API
    const ta = document.createElement('textarea');
    ta.value = pgn; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove();
    $('rv-copy').textContent = 'Copied!';
  }
  setTimeout(() => { $('rv-copy').textContent = 'Copy PGN'; }, 1500);
}

const LANGS_Q = {
  best: { text: 'is the %', word: 'best move' },
  excellent: { text: 'is %', word: 'excellent' },
  good: { text: 'is %', word: 'good' },
  inaccuracy: { text: 'is an %', word: 'inaccuracy' },
  mistake: { text: 'is a %', word: 'mistake' },
  blunder: { text: 'is a %', word: 'blunder' },
};

const fmtDate = (iso) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtTc = (tc) => (tc === 'none' ? 'no clock' : tc.endsWith('+0') ? `${tc.split('+')[0]} min` : tc.replace('+', ' | '));

// ---------- History dialog ----------

function openHistory() {
  const games = loadGames();
  const s = stats(games);
  $('hist-stats').innerHTML =
    `<div>${s.win}<small>Won</small></div><div>${s.loss}<small>Lost</small></div><div>${s.draw}<small>Drawn</small></div>`;
  const list = $('hist-list');
  list.innerHTML = '';
  for (const g of games) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hist-item';
    const twoP = g.mode === '2p';
    const label = twoP ? (g.winner === 'w' ? '1-0' : g.winner === 'b' ? '0-1' : '½-½') : { win: 'Won', loss: 'Lost', draw: 'Draw' }[g.outcome];
    const cls = twoP ? 'draw' : g.outcome;
    b.innerHTML = `<img src="${g.botAvatar ?? getBot(g.botId).avatar}" alt="">` +
      `<span class="hist-main"><b>${twoP ? '2 players' : `vs ${g.botName}${g.botElo ? ` (${g.botElo})` : ' · online'}`}</b>` +
      `<span>${fmtDate(g.date)} · ${fmtTc(g.time)} · ${Math.ceil(g.moves.length / 2)} moves · ${g.reason}</span></span>` +
      `<span class="badge ${cls}">${label}</span>` + (g.analysis ? '' : '');
    b.addEventListener('click', () => { $('dlg-history').close(); openReview(g); });
    list.appendChild(b);
  }
  $('hist-note').textContent = games.length ? 'Click a game to replay it. Games are saved in this browser only.'
    : 'No games yet — finished games will appear here.';
  $('dlg-history').showModal();
}

// ---------- Voice helpers ----------

function repeatLastMove() {
  const last = game?.history().at(-1);
  if (!last) return say(T().noMoves);
  const prefix = last.color !== playerColor && settings.sayBotName ? `${bot.name}. ` : '';
  say(prefix + moveToSpeech(last, outLang()));
}

function sayTime() {
  if (!clock || clock.unlimited) return;
  const L = LANGS[outLang()];
  clock.addTime('w', 0);      // refresh numbers
  say(T().time(L.fmtTime(clock.time[playerColor]), L.fmtTime(clock.time[other(playerColor)])));
}

// ===========================================================
// Buttons & dialogs
// ===========================================================

// --- Resign (two clicks, so a misclick doesn't end the game) ---
let resignArmed = false;
$('btn-resign').addEventListener('click', () => {
  if (!game || game.over) return;
  const btn = $('btn-resign');
  if (!resignArmed) {
    resignArmed = true;
    btn.textContent = 'Sure? Click again';
    setTimeout(() => { resignArmed = false; btn.textContent = 'Resign'; }, 3000);
    return;
  }
  resignArmed = false;
  btn.textContent = 'Resign';
  game.resign(playerColor);
  if (mode === 'online') net.send({ t: 'resign' });
  afterTurnChange();
});

$('btn-flip').addEventListener('click', () => { board.flip(); renderAll(); });
$('btn-mic').addEventListener('click', () => {
  mic.setLang(LANGS[settings.lang].recog);
  voiceStandby = false;
  mic.toggle();
  settings.micOn = mic.wanted;          // remembered for next time
  saveSettings(settings);
});
$('btn-repeat').addEventListener('click', repeatLastMove);
$('btn-time').addEventListener('click', sayTime);
$('btn-help').addEventListener('click', () => { renderMisheard(); $('dlg-help').showModal(); });
$('misheard-copy').addEventListener('click', async () => {
  const text = loadMisheard().map(x => `[${x.lang}] ${x.text}`).join('\n') || '(empty)';
  try { await navigator.clipboard.writeText(text); } catch { /* ignore */ }
  $('misheard-copy').textContent = 'Copied!';
  setTimeout(() => { $('misheard-copy').textContent = 'Copy'; }, 1500);
});
$('misheard-clear').addEventListener('click', () => {
  try { localStorage.removeItem(MISHEARD_KEY); } catch { /* ignore */ }
  renderMisheard();
});
$('btn-history').addEventListener('click', openHistory);
$('overlay-review').addEventListener('click', () => lastRecord && openReview(lastRecord));
$('rv-first').addEventListener('click', () => reviewGo(0));
$('rv-prev').addEventListener('click', () => reviewGo(review.idx - 1));
$('rv-next').addEventListener('click', () => reviewGo(review.idx + 1));
$('rv-last').addEventListener('click', () => reviewGo(Infinity));
$('rv-moves').addEventListener('click', (e) => { const m = e.target.closest('.mv'); if (m) reviewGo(Number(m.dataset.i)); });
$('rv-copy').addEventListener('click', copyPgn);
$('rv-exit').addEventListener('click', exitReview);

let clearArmed = false;
$('hist-clear').addEventListener('click', () => {
  if (!clearArmed) {
    clearArmed = true;
    $('hist-clear').textContent = 'Click again to delete everything';
    setTimeout(() => { clearArmed = false; $('hist-clear').textContent = 'Delete all games'; }, 3000);
    return;
  }
  clearArmed = false;
  clearGames();
  $('hist-clear').textContent = 'Delete all games';
  openHistory();
});

// --- Promotion piece ---
function renderPromo() {
  for (const b of $('promo-choices').querySelectorAll('.promo')) {
    b.classList.toggle('active', b.dataset.piece === settings.promotion);
  }
}
$('promo-choices').addEventListener('click', (e) => {
  const b = e.target.closest('.promo');
  if (!b) return;
  settings.promotion = b.dataset.piece;
  saveSettings(settings);
  renderPromo();
});

// --- New game dialog ---
function buildBotGrid() {
  const grid = $('bot-grid');
  grid.innerHTML = '';
  for (const b of BOTS) {
    const el = document.createElement('button');
    el.type = 'button';                     // don't submit the form
    el.className = 'bot' + (b.id === settings.botId ? ' active' : '');
    el.dataset.id = b.id;
    el.title = b.blurb;
    el.innerHTML = `<img class="bot-av" src="${b.avatar}" alt=""><span class="bot-name">${b.name}</span><span class="bot-elo">${b.elo}</span>`;
    el.addEventListener('click', () => {
      settings.botId = b.id;
      grid.querySelectorAll('.bot').forEach(x => x.classList.toggle('active', x === el));
    });
    grid.appendChild(el);
  }
}

function syncModeUI() {
  const m = document.querySelector('input[name=mode]:checked').value;
  $('bot-grid').classList.toggle('hidden', m !== 'bot');
  $('color-opts').classList.toggle('hidden', m === '2p');
  $('twop-note').classList.toggle('hidden', m !== '2p');
  $('online-opts').classList.toggle('hidden', m !== 'online');
  $('btn-start').classList.toggle('hidden', m === 'online');
  $('net-create').classList.toggle('hidden', m !== 'online' || net.role === 'host' && !!net.peer);
}
document.querySelectorAll('input[name=mode]').forEach(r => r.addEventListener('change', syncModeUI));

function openNewGame() {
  buildBotGrid();
  document.querySelector(`input[name=mode][value="${settings.mode ?? 'bot'}"]`).checked = true;
  syncModeUI();
  document.querySelector(`input[name=color][value="${settings.color}"]`).checked = true;
  const t = document.querySelector(`input[name=time][value="${settings.time}"]`);
  if (t) t.checked = true;
  $('net-name').value = settings.netName ?? '';
  const hosting = net.role === 'host' && !!net.peer && !net.connected;
  $('net-room').classList.toggle('hidden', !hosting);
  if (!hosting) $('net-status').textContent = '';
  syncModeUI();
  $('dlg-new').showModal();
  $('btn-start').focus();
}

$('btn-new').addEventListener('click', openNewGame);
$('overlay-new').addEventListener('click', openNewGame);
$('overlay-close').addEventListener('click', () => $('overlay').classList.add('hidden'));

$('dlg-new').addEventListener('close', () => {
  if ($('dlg-new').returnValue === 'cancel' && !net.connected) net.close();   // stop waiting for a friend
  if ($('dlg-new').returnValue !== 'start') return;
  settings.mode = document.querySelector('input[name=mode]:checked').value;
  settings.color = document.querySelector('input[name=color]:checked').value;
  settings.time = document.querySelector('input[name=time]:checked').value;
  saveSettings(settings);
  startGame({ mode: settings.mode, botId: settings.botId, color: settings.color, time: settings.time });
});

// ===========================================================
// Online play (two devices)
// ===========================================================

const net = new Net({
  onStatus: renderNetStatus,
  onOpen: (role) => {
    reconnectTries = 0;
    if (role === 'guest') net.send({ t: 'hello', name: myName(), resume: mode === 'online' && game && !game.over });
    if (mode === 'online') { clearMessage(); renderBars(); }
  },
  onData: handleNet,
  onClose: () => {
    if (mode !== 'online') return;
    renderBars();
    if (game && !game.over) showMessage('error', `Connection to ${oppName} lost — reconnecting…`, 0);
    if (net.role === 'guest') tryReconnect();
  },
});

let reconnectTries = 0;
function tryReconnect() {
  if (reconnectTries++ > 20 || !net.code) return showMessage('error', `Couldn't reconnect to ${oppName}.`, 0);
  setTimeout(() => { if (!net.connected && mode === 'online') net.join(net.code); }, 3000);
}

const myName = () => (settings.netName || '').trim().slice(0, 20) || 'Player';
const clip = (s) => String(s || 'Friend').replace(/[<>&]/g, '').slice(0, 20);
const inviteLink = (code) => `${location.origin}${location.pathname}?join=${code}`;

function renderNetStatus(state) {
  const el = $('net-status');
  if (!el) return;
  const msg = {
    connecting: ['Connecting…', ''],
    waiting: ['Waiting for your friend to join…', ''],
    connected: ['Connected!', 'ok'],
    'error:no-game': ['No game with that code. Check it, or ask your friend to create a new game.', 'err'],
    'error:network': ["Can't reach the connection server. Check your internet.", 'err'],
    'error:code-taken': ['Code already in use — making a new one…', 'err'],
  }[state] ?? [state, ''];
  el.textContent = msg[0];
  el.className = `net-status ${msg[1]}`;
  if (state === 'error:code-taken') createOnline();
}

/** Host: create a room code and wait. */
function createOnline() {
  saveDialogChoices();
  const code = newCode();
  net.host(code);
  $('net-code-show').textContent = code;
  $('net-room').classList.remove('hidden');
  $('net-create').classList.add('hidden');
}

/** Guest: join by code. */
function joinOnline(code) {
  saveDialogChoices();
  code = cleanCode(code);
  if (code.length !== 6) return renderNetStatus('Enter the 6-letter code from your friend.');
  net.join(code);
}

function saveDialogChoices() {
  settings.mode = 'online';
  settings.netName = $('net-name').value.trim();
  settings.color = document.querySelector('input[name=color]:checked').value;
  settings.time = document.querySelector('input[name=time]:checked').value;
  saveSettings(settings);
}

/** Host decides colours, time and rules, and tells the guest. */
function hostStart(hostColor) {
  hostColor ??= settings.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : settings.color;
  const cfg = { t: 'start', hostColor, time: settings.time, rule: settings.illegalRule, name: myName() };
  net.send(cfg);
  beginOnline(hostColor, cfg.time, cfg.rule);
}

function beginOnline(color, time, rule) {
  if ($('dlg-new').open) $('dlg-new').close('online');
  startGame({ mode: 'online', color, time, rule });
}

/** Guest reconnected mid-game: send the whole game so it can catch up. */
function sendState() {
  net.send({
    t: 'state', hostColor: playerColor, time: currentTime, rule: game.illegalRule, name: myName(),
    moves: game.history().map(m => m.san), illegal: { ...game.illegal },
    times: clock.unlimited ? null : { ...clock.time },
  });
}

function loadState(st) {
  oppName = clip(st.name);
  startGame({ mode: 'online', color: other(st.hostColor), time: st.time, rule: st.rule }).then(() => {
    for (const san of st.moves) game.chess.move(san);
    game.illegal = { ...st.illegal };
    clock.start(game.turn);
    clock.sync(st.times);
    const last = game.history().at(-1);
    if (last) showLastMove(last, nameOf(last.color));
    clearMessage();
    afterTurnChange();
  });
}

function handleNet(msg) {
  if (!msg || typeof msg !== 'object') return;
  switch (msg.t) {
    case 'hello':                                   // host: guest arrived
      if (net.role !== 'host') return;
      oppName = clip(msg.name);
      if (msg.resume && mode === 'online' && game && !game.over) sendState();
      else hostStart();
      break;
    case 'start':                                   // guest: game begins
      if (net.role !== 'guest') return;
      oppName = clip(msg.name);
      beginOnline(other(msg.hostColor), msg.time, msg.rule);
      break;
    case 'state':
      if (net.role === 'guest') loadState(msg);
      break;
    case 'move': {
      if (mode !== 'online' || !game || game.over || game.turn === playerColor) return;
      let move;
      try { move = game.applyUci(msg.uci); } catch { return showMessage('error', 'Out of sync with your friend — start a new game.', 0); }
      clock.press(move.color);
      clock.sync(msg.times);
      showLastMove(move, oppName);
      if (settings.speakMoves) say((settings.sayBotName ? `${oppName}. ` : '') + moveToSpeech(move, outLang()));
      afterTurnChange();
      break;
    }
    case 'illegal': {                               // opponent tried an illegal move
      if (mode !== 'online' || !game || game.over) return;
      const res = game.registerIllegal(other(playerColor));
      if (res.penalty === 'time') {
        clock.addTime(playerColor, ILLEGAL_BONUS_MS);
        showMessage('info', `${oppName} made an illegal move — you get +2:00.`);
      } else if (res.penalty === 'warning') {
        showMessage('info', `${oppName} tried an illegal move.`, 3000);
      }
      afterTurnChange();
      break;
    }
    case 'resign':
      if (mode === 'online' && game && !game.over) { game.resign(other(playerColor)); afterTurnChange(); }
      break;
    case 'flag':
      if (mode === 'online' && game && !game.over) { game.flag(msg.color); afterTurnChange(); }
      break;
    case 'rematch':
      if (net.role === 'host') hostStart(other(playerColor));    // swap colours
      else showMessage('info', `${oppName} wants a rematch…`);
      break;
  }
}

$('net-create').addEventListener('click', createOnline);
$('net-join').addEventListener('click', () => joinOnline($('net-code').value));
$('net-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); joinOnline($('net-code').value); } });
$('net-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(inviteLink(net.code)); $('net-copy').textContent = 'Copied!'; } catch { /* ignore */ }
  setTimeout(() => { $('net-copy').textContent = 'Copy link'; }, 1500);
});
$('net-share').addEventListener('click', async () => {
  const url = inviteLink(net.code);
  if (navigator.share) {
    try { await navigator.share({ title: 'Blindfold chess', text: `Play me in blindfold chess! Code: ${net.code}`, url }); } catch { /* cancelled */ }
  } else {
    try { await navigator.clipboard.writeText(url); $('net-share').textContent = 'Link copied!'; } catch { /* ignore */ }
    setTimeout(() => { $('net-share').textContent = 'Share link'; }, 1500);
  }
});
$('overlay-rematch').addEventListener('click', () => {
  if (!net.connected) return showMessage('error', `${oppName} is not connected.`);
  if (net.role === 'host') hostStart(other(playerColor));
  else { net.send({ t: 'rematch' }); showMessage('info', 'Rematch requested…'); }
});

// --- Settings dialog (changes apply immediately) ---
function buildPresets() {
  const box = $('presets');
  box.innerHTML = '';
  for (const [name, t] of Object.entries(THEMES)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'preset';
    b.title = name;
    b.dataset.name = name;
    b.innerHTML = `<span style="background:${t.light}"></span><span style="background:${t.dark}"></span>` +
                  `<span style="background:${t.dark}"></span><span style="background:${t.light}"></span>`;
    b.addEventListener('click', () => { settings.theme = { ...t }; onSettingsChanged(); fillSettings(); });
    box.appendChild(b);
  }
}

function fillSettings() {
  $('set-illegal').value = settings.illegalRule;
  $('set-coords').value = settings.coords;
  $('set-pieces').checked = settings.showPieces;
  $('set-highlight').checked = settings.highlightLastMove;
  $('set-movelist').checked = settings.showMoveList;
  $('set-lang').value = settings.lang;
  $('set-speak').checked = settings.speakMoves;
  $('set-botname').checked = settings.sayBotName;
  $('set-confirm').checked = settings.confirmMyMoves;
  $('set-voice-illegal').value = settings.voiceIllegal;
  $('col-light').value = settings.theme.light;
  $('col-dark').value = settings.theme.dark;
  $('col-accent').value = settings.theme.accent;
  $('col-bg').value = settings.theme.bg;
  for (const p of $('presets').children) {
    const t = THEMES[p.dataset.name];
    p.classList.toggle('active', t.light === settings.theme.light && t.dark === settings.theme.dark);
  }
  // Tell the user if their device has no voice for the chosen language.
  const eff = speaker.effectiveLang(settings.lang);
  $('voice-note').textContent = !speaker.supported ? 'This browser cannot speak (no speech synthesis).'
    : eff !== settings.lang ? `No ${LANGS[settings.lang].label} voice on this device — moves will be spoken in ${LANGS[eff].label}.`
    : !speaker.voiceFor(LANGS[settings.lang].tts) ? `No ${LANGS[settings.lang].label} voice found on this device.` : '';
}

function onSettingsChanged() {
  if (game && !game.over) game.illegalRule = settings.illegalRule;
  mic.setLang(LANGS[settings.lang].recog);
  applyTheme();
  saveSettings(settings);
  renderAll();
}

$('btn-settings').addEventListener('click', () => { buildPresets(); fillSettings(); $('dlg-settings').showModal(); });

$('dlg-settings').addEventListener('input', (e) => {
  settings.illegalRule = $('set-illegal').value;
  settings.coords = $('set-coords').value;
  settings.showPieces = $('set-pieces').checked;
  settings.highlightLastMove = $('set-highlight').checked;
  settings.showMoveList = $('set-movelist').checked;
  settings.lang = $('set-lang').value;
  settings.speakMoves = $('set-speak').checked;
  settings.sayBotName = $('set-botname').checked;
  settings.confirmMyMoves = $('set-confirm').checked;
  settings.voiceIllegal = $('set-voice-illegal').value;
  settings.theme = { light: $('col-light').value, dark: $('col-dark').value, accent: $('col-accent').value, bg: $('col-bg').value };
  onSettingsChanged();
  if (e.target.id.startsWith('col-') || e.target.id === 'set-lang') fillSettings();
});

// --- Dedication (shown once on the first visit, then from the sidebar) ---
function openDedication() {
  const d = DEDICATION;
  $('ded-name').textContent = d.to;
  $('ded-tagline').textContent = d.tagline;
  $('ded-text').textContent =
    'Your own blindfold chess trainer. Play bots from 400 to 2500 with no pieces on the board — ' +
    'say your moves out loud, hear the replies, and get a Stockfish review after every game.';
  $('ded-sign').textContent = `Made for ${d.fullName} by ${d.from}`;
  $('dlg-dedication').showModal();
}
$('btn-dedication').textContent = `For ${DEDICATION.to}`;
$('logo-for').textContent = `for ${DEDICATION.fullName}`;
$('btn-dedication').addEventListener('click', openDedication);
$('dlg-dedication').addEventListener('close', () => { if (!game) openNewGame(); });

// --- Keyboard shortcuts ---
document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || e.target.matches('input, select, textarea')) return;
  if (review) {
    if (e.key === 'ArrowLeft') reviewGo(review.idx - 1);
    else if (e.key === 'ArrowRight') reviewGo(review.idx + 1);
    else if (e.key === 'Home') reviewGo(0);
    else if (e.key === 'End') reviewGo(Infinity);
    else if (e.key === 'Escape') exitReview();
    return;
  }
  if (e.key === 'Escape' && selected) { selected = null; renderAll(); }
  else if (e.key === 'm' || e.key === 'M') $('btn-mic').click();
  else if (e.key === 'r' || e.key === 'R') repeatLastMove();
  else if (e.key === 't' || e.key === 'T') sayTime();
});

// Dev helper: test voice parsing from the browser console, e.g.
//   bct.hear('knight f3')   or   bct.hearUnclear('bishop d5')
window.bct = {
  hear: (...alts) => handleSpeech(alts, 1),                 // as if heard clearly
  hearUnclear: (...alts) => handleSpeech(alts, 0.5),        // as if the mic wasn't sure
  net,                                                      // online connection (for debugging)
};

// ===========================================================
// Boot
// ===========================================================

// Keep the phone screen awake while the page is open (re-request when the tab comes back).
let wakeLock = null;
async function keepAwake() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible' && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch { /* not supported or not allowed yet — fine */ }
}
document.addEventListener('visibilitychange', keepAwake);
document.addEventListener('pointerdown', keepAwake);

// Mic was on last time? Turn it on again. Browsers may insist on a tap first,
// so we also retry on the first tap/key anywhere on the page.
function restoreMic() {
  if (!settings.micOn || mic.wanted) return;
  mic.setLang(LANGS[settings.lang].recog);
  mic.start();
}
['pointerdown', 'keydown'].forEach(ev =>
  document.addEventListener(ev, function once(e) {
    if (e.target.closest?.('#btn-mic') || e.key === 'm' || e.key === 'M') return;   // mic button/key handle themselves
    restoreMic();
  }, { once: true }));

applyTheme();
restoreMic();
renderPromo();
renderAll();
renderMicState(mic.supported ? 'off' : 'error:not-supported');
setStatus('Loading engine…');

// Opened from an invite link (?join=CODE): go straight to joining.
const joinFromLink = cleanCode(new URLSearchParams(location.search).get('join'));
if (joinFromLink) {
  history.replaceState(null, '', location.pathname + location.search.replace(/[?&]join=[^&]*/, '').replace(/^&/, '?'));
  settings.mode = 'online';
  openNewGame();
  $('net-code').value = joinFromLink;
  joinOnline(joinFromLink);
}

engine.ready.then(() => {
  engineOk = true;
  setStatus('Engine ready. Press "New game".');
  if (game || document.querySelector('dialog[open]')) return;
  let seen = false;
  try { seen = localStorage.getItem('bct.dedicationSeen') === '1'; localStorage.setItem('bct.dedicationSeen', '1'); } catch { /* ignore */ }
  if (seen) openNewGame(); else openDedication();
});

// If the engine hasn't answered in 15 s, something is wrong (usually file://).
setTimeout(() => {
  if (!engineOk) {
    showMessage('error',
      'Stockfish did not load. Open the app through a web server (python -m http.server), not by double-clicking index.html.', 0);
  }
}, 15000);
