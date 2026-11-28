// ===========================================================
// clock.js — a two-sided chess clock with Fischer increment.
//
// Usage:
//   const clock = new Clock({ baseMs, incMs, onTick, onFlag });
//   clock.start('w');      // white's time starts running
//   clock.press('w');      // white finished a move: +increment, black runs
//   clock.addTime('b', 120000);
//   clock.stop();
// Pass baseMs = Infinity for "no clock".
// ===========================================================

export class Clock {
  constructor({ baseMs, incMs = 0, onTick = () => {}, onFlag = () => {} }) {
    this.unlimited = !Number.isFinite(baseMs);
    this.time = { w: baseMs, b: baseMs };
    this.inc = incMs;
    this.active = null;          // 'w' | 'b' | null
    this.lastStamp = 0;
    this.timer = null;
    this.onTick = onTick;
    this.onFlag = onFlag;
  }

  /** Start (or switch) the running side. */
  start(color) {
    this._update();
    this.active = color;
    this.lastStamp = performance.now();
    if (!this.timer && !this.unlimited) {
      this.timer = setInterval(() => this._tickLoop(), 100);
    }
    this.onTick(this.time, this.active);
  }

  /** `color` just completed a move: add increment and run the other side. */
  press(color) {
    this._update();
    if (!this.unlimited) this.time[color] += this.inc;
    this.start(color === 'w' ? 'b' : 'w');
  }

  addTime(color, ms) {
    this._update();
    if (!this.unlimited) this.time[color] += ms;
    this.onTick(this.time, this.active);
  }

  /** Overwrite both clocks (used to stay in sync with an online opponent). */
  sync(times) {
    if (this.unlimited || !times || !Number.isFinite(times.w) || !Number.isFinite(times.b)) return;
    this._update();
    this.time = { w: times.w, b: times.b };
    this.lastStamp = performance.now();
    this.onTick(this.time, this.active);
  }

  stop() {
    this._update();
    this.active = null;
    clearInterval(this.timer);
    this.timer = null;
    this.onTick(this.time, this.active);
  }

  /** Subtract elapsed time from the running side. */
  _update() {
    if (!this.active || this.unlimited) return;
    const now = performance.now();
    this.time[this.active] -= now - this.lastStamp;
    this.lastStamp = now;
  }

  _tickLoop() {
    this._update();
    if (this.active && this.time[this.active] <= 0) {
      const flagged = this.active;
      this.time[flagged] = 0;
      this.stop();
      this.onFlag(flagged);
      return;
    }
    this.onTick(this.time, this.active);
  }

  /** 125000 -> "2:05", under 10 s shows tenths: "0:07.3" */
  static format(ms) {
    if (!Number.isFinite(ms)) return '∞';
    ms = Math.max(0, ms);
    const totalSec = ms / 1000;
    const m = Math.floor(totalSec / 60);
    const s = Math.floor(totalSec % 60);
    if (totalSec < 10) {
      return `${m}:${String(s).padStart(2, '0')}.${Math.floor((ms % 1000) / 100)}`;
    }
    return `${m}:${String(s).padStart(2, '0')}`;
  }
}

/** "5+3" -> { baseMs: 300000, incMs: 3000 }; "none" -> unlimited */
export function parseTimeControl(tc) {
  if (tc === 'none') return { baseMs: Infinity, incMs: 0 };
  const [min, inc] = tc.split('+').map(Number);
  return { baseMs: min * 60_000, incMs: (inc || 0) * 1000 };
}
