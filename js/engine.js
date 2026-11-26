// ===========================================================
// engine.js — talks to Stockfish (WASM) running in a Web Worker
// using the UCI text protocol.
//
//   const engine = new Engine();
//   await engine.ready;
//   await engine.configure(bot);
//   const uci = await engine.bestMove(fen, { movetime: 800 });  // "g1f3"
// ===========================================================

const ENGINE_URL = new URL('../engine/stockfish-19-lite-single.js', import.meta.url);

export class Engine {
  constructor() {
    this.worker = new Worker(ENGINE_URL);
    this.listeners = new Set();
    this.searchToken = 0;      // increments to invalidate an old search
    this.current = null;       // promise of the running search's "bestmove" line

    this.worker.onmessage = (e) => {
      const line = typeof e.data === 'string' ? e.data : '';
      for (const fn of [...this.listeners]) fn(line);
    };
    this.worker.onerror = (e) => console.error('Stockfish worker error', e);

    this.ready = this._init();
  }

  send(cmd) { this.worker.postMessage(cmd); }

  /** Resolve with the first engine output line that matches `test`. */
  waitFor(test) {
    return new Promise(resolve => {
      const fn = (line) => {
        if (test(line)) { this.listeners.delete(fn); resolve(line); }
      };
      this.listeners.add(fn);
    });
  }

  async _init() {
    this.send('uci');
    await this.waitFor(l => l === 'uciok');
    await this._isReady();
  }

  async _isReady() {
    this.send('isready');
    await this.waitFor(l => l === 'readyok');
  }

  /** Wait until no search is running. */
  async _idle() {
    if (this.current) {
      this.send('stop');
      await this.current;
    }
  }

  /** Apply a bot's strength settings (see bots.js) and reset for a new game. */
  async configure(bot) {
    await this.ready;
    this.stop();
    await this._idle();
    if (bot.limitElo) {
      this.send('setoption name Skill Level value 20');
      this.send('setoption name UCI_LimitStrength value true');
      this.send(`setoption name UCI_Elo value ${bot.limitElo}`);
    } else {
      this.send('setoption name UCI_LimitStrength value false');
      this.send(`setoption name Skill Level value ${bot.skill ?? 20}`);
    }
    this.send('ucinewgame');
    await this._isReady();
  }

  /**
   * Search a position. Returns a UCI move string, or null if the
   * search was cancelled with stop() or there is no legal move.
   * @param {string} fen
   * @param {{depth?: number, movetime?: number}} limits
   */
  async bestMove(fen, { depth, movetime } = {}) {
    await this.ready;
    await this._idle();

    const token = ++this.searchToken;
    this.send(`position fen ${fen}`);
    this.send(depth ? `go depth ${depth}` : `go movetime ${Math.round(movetime ?? 1000)}`);

    this.current = this.waitFor(l => l.startsWith('bestmove'));
    const line = await this.current;
    this.current = null;

    if (token !== this.searchToken) return null;   // cancelled meanwhile
    const move = line.split(/\s+/)[1];
    return move && move !== '(none)' ? move : null;
  }

  /**
   * Analyse a position at full strength (call configure({ skill: 20 }) first).
   * Returns { best, cp, mate } from the SIDE TO MOVE's point of view, or null if cancelled.
   *   cp   = centipawns (100 = one pawn), mate = moves to mate (negative = getting mated)
   */
  async analyse(fen, { movetime = 250, depth } = {}) {
    await this.ready;
    await this._idle();

    const token = ++this.searchToken;
    let lastScore = null;
    const onInfo = (line) => {
      if (line.startsWith('info') && / score (cp|mate) /.test(line) && !/bound/.test(line)) lastScore = line;
    };
    this.listeners.add(onInfo);
    this.send(`position fen ${fen}`);
    this.send(depth ? `go depth ${depth}` : `go movetime ${movetime}`);

    this.current = this.waitFor(l => l.startsWith('bestmove'));
    const line = await this.current;
    this.current = null;
    this.listeners.delete(onInfo);
    if (token !== this.searchToken) return null;

    const best = line.split(/\s+/)[1];
    const m = lastScore?.match(/score (cp|mate) (-?\d+)/);
    return {
      best: best && best !== '(none)' ? best : null,
      cp: m && m[1] === 'cp' ? Number(m[2]) : null,
      mate: m && m[1] === 'mate' ? Number(m[2]) : null,
    };
  }

  /** Cancel the current search (its result will be ignored). */
  stop() {
    this.searchToken++;
    if (this.current) this.send('stop');
  }
}
