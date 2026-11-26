// ===========================================================
// game.js — game state on top of chess.js, plus the
// over-the-board illegal-move rules (FIDE Article 7.5.5):
//   1st illegal move -> opponent gets +2 minutes
//   2nd illegal move -> player loses
//   ...unless the opponent can't checkmate by any legal
//   sequence (e.g. lone king) -> draw instead.
// ===========================================================

import { Chess } from '../lib/chess.js';

export const ILLEGAL_BONUS_MS = 2 * 60_000;

const other = c => (c === 'w' ? 'b' : 'w');

export class Game {
  /**
   * @param {object} opts
   * @param {'fide'|'strict'|'practice'} opts.illegalRule
   */
  constructor({ illegalRule = 'fide' } = {}) {
    this.chess = new Chess();
    this.illegalRule = illegalRule;
    this.illegal = { w: 0, b: 0 };   // illegal-move count per side
    this.result = null;              // { winner: 'w'|'b'|null, reason: string }
  }

  get turn() { return this.chess.turn(); }
  get fen() { return this.chess.fen(); }
  get over() { return this.result !== null; }

  /** Verbose history: [{ san, from, to, color, ... }] */
  history() { return this.chess.history({ verbose: true }); }

  /** Piece on a square, e.g. { type: 'n', color: 'w' } or undefined. */
  pieceAt(square) { return this.chess.get(square); }

  /**
   * The side to move tries from -> to.
   * Returns { ok: true, move } or
   *         { ok: false, illegal: true, count, penalty: 'warning'|'time'|'loss' }
   */
  tryMove(from, to, promotion = 'q') {
    if (this.over) return { ok: false, reason: 'over' };

    const legal = this.chess.moves({ verbose: true }).filter(m => m.from === from && m.to === to);
    if (legal.length > 0) {
      // For promotions there are 4 legal moves with the same from/to — pick the chosen piece.
      const chosen = legal.find(m => m.promotion === promotion) ?? legal[0];
      const move = this.chess.move({ from, to, promotion: chosen.promotion });
      this._checkGameEnd();
      return { ok: true, move };
    }
    return this.registerIllegal(this.turn);
  }

  /** Apply an engine move in UCI form ("e2e4", "e7e8q"). Always legal. */
  applyUci(uci) {
    const move = this.chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    });
    this._checkGameEnd();
    return move;
  }

  /** Random legal move in UCI form (used by weak bots). */
  randomUci() {
    const moves = this.chess.moves({ verbose: true });
    const m = moves[Math.floor(Math.random() * moves.length)];
    return m.from + m.to + (m.promotion ?? '');
  }

  /** All legal moves for the side to move (chess.js verbose objects). */
  legalMoves() { return this.chess.moves({ verbose: true }); }

  /** Count an illegal move attempt by `color` and apply the penalty rule. */
  registerIllegal(color) {
    const count = ++this.illegal[color];
    let penalty;
    if (this.illegalRule === 'practice') penalty = 'warning';
    else if (this.illegalRule === 'strict') penalty = 'loss';
    else penalty = count >= 2 ? 'loss' : 'time';

    if (penalty === 'loss') {
      const opp = other(color);
      this.result = this.canMate(opp)
        ? { winner: opp, reason: 'two illegal moves' }
        : { winner: null, reason: 'illegal move, but opponent cannot checkmate' };
    }
    return { ok: false, illegal: true, count, penalty };
  }

  /** Called when `color`'s flag falls. */
  flag(color) {
    if (this.over) return;
    const opp = other(color);
    this.result = this.canMate(opp)
      ? { winner: opp, reason: 'on time' }
      : { winner: null, reason: 'timeout vs insufficient material' };
  }

  resign(color) {
    if (this.over) return;
    this.result = { winner: other(color), reason: 'resignation' };
  }

  /**
   * Can `color` still possibly checkmate (FIDE "any series of legal moves")?
   * Practical approximation:
   *   - lone king: no
   *   - king + one minor piece vs a lone king: no
   *   - anything else: yes (a lone minor can mate if the other side
   *     has pieces that can block its own king)
   */
  canMate(color) {
    const mine = [], theirs = [];
    for (const row of this.chess.board()) {
      for (const p of row) {
        if (!p || p.type === 'k') continue;
        (p.color === color ? mine : theirs).push(p.type);
      }
    }
    if (mine.length === 0) return false;
    if (mine.length === 1 && (mine[0] === 'n' || mine[0] === 'b') && theirs.length === 0) return false;
    return true;
  }

  _checkGameEnd() {
    const c = this.chess;
    if (c.isCheckmate()) {
      // The side to move is mated, so the other side wins.
      this.result = { winner: other(c.turn()), reason: 'checkmate' };
    } else if (c.isStalemate()) {
      this.result = { winner: null, reason: 'stalemate' };
    } else if (c.isInsufficientMaterial()) {
      this.result = { winner: null, reason: 'insufficient material' };
    } else if (c.isThreefoldRepetition()) {
      this.result = { winner: null, reason: 'threefold repetition' };
    } else if (c.isDrawByFiftyMoves()) {
      this.result = { winner: null, reason: '50-move rule' };
    }
  }
}
