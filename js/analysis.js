// ===========================================================
// analysis.js — engine game review maths (no UI here).
//
// Evaluations are stored from WHITE's point of view in
// centipawns; mates become ±10000-ish so they sort correctly.
// Move quality uses "win chance" like lichess: how much the
// mover's chance of winning dropped with the move played.
// ===========================================================

export const MATE = 10000;

/** Engine result (side-to-move view) -> white-view centipawns. */
export function toWhiteCp(res, turn) {
  let v;
  if (res.mate !== null && res.mate !== undefined) {
    v = res.mate > 0 ? MATE - res.mate * 10 : -MATE - res.mate * 10;   // mate 0 => -MATE
  } else {
    v = res.cp ?? 0;
  }
  return turn === 'w' ? v : -v;
}

/** Win chance in % for White, from white-view centipawns (lichess formula). */
export function winPct(cp) {
  const c = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

/** "+1.3", "-0.4", "M3", "-M2" */
export function fmtEval(cp) {
  if (Math.abs(cp) >= MATE - 1000) {
    const n = Math.round((MATE - Math.abs(cp)) / 10);
    return `${cp > 0 ? '' : '-'}M${Math.max(1, n)}`;
  }
  const p = cp / 100;
  return `${p > 0 ? '+' : ''}${p.toFixed(1)}`;
}

// Labels from best to worst. `sym` is the annotation shown in the move list.
export const LABELS = {
  best:       { name: 'Best',        sym: '!',  cls: 'q-best' },
  excellent:  { name: 'Excellent',   sym: '',   cls: 'q-excellent' },
  good:       { name: 'Good',        sym: '',   cls: 'q-good' },
  inaccuracy: { name: 'Inaccuracy',  sym: '?!', cls: 'q-inacc' },
  mistake:    { name: 'Mistake',     sym: '?',  cls: 'q-mistake' },
  blunder:    { name: 'Blunder',     sym: '??', cls: 'q-blunder' },
};

/**
 * Classify one move.
 * @param {number} before  white-view eval before the move
 * @param {number} after   white-view eval after the move
 * @param {'w'|'b'} color  who made the move
 * @param {boolean} wasBest  the move equals the engine's best move
 * @returns {{ label: string, accuracy: number, loss: number }}
 */
export function classify(before, after, color, wasBest) {
  const sign = color === 'w' ? 1 : -1;
  const loss = Math.max(0, winPct(sign * before) - winPct(sign * after));   // win-% points lost
  const accuracy = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
  let label;
  if (wasBest) label = 'best';
  else if (loss < 2) label = 'excellent';
  else if (loss < 5) label = 'good';
  else if (loss < 10) label = 'inaccuracy';
  else if (loss < 15) label = 'mistake';
  else label = 'blunder';
  return { label, accuracy, loss };
}
