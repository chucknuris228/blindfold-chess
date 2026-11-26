// ===========================================================
// speech-in.js — microphone input with the Web Speech API.
// Works best in Chrome (desktop + Android) and Safari.
// Needs HTTPS or localhost.
//
//   const mic = new Listener({ onResult: alts => ..., onState: s => ... });
//   mic.setLang('ru-RU'); mic.start();
// onResult gets up to 5 alternative transcripts, best first.
// onState gets 'off' | 'listening' | 'paused' | 'error:<reason>'.
// ===========================================================

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

export class Listener {
  constructor({ onResult = () => {}, onState = () => {} } = {}) {
    this.supported = !!Recognition;
    this.onResult = onResult;
    this.onState = onState;
    this.lang = 'en-US';
    this.wanted = false;     // user switched the mic on
    this.paused = false;     // temporarily off while the app is speaking
    this.rec = null;
    this.running = false;
  }

  setLang(lang) {
    this.lang = lang;
    if (this.running) this._restart();
  }

  start() {
    if (!this.supported) return this.onState('error:not-supported');
    this.wanted = true;
    this._run();
  }

  stop() {
    this.wanted = false;
    this._kill();
    this.onState('off');
  }

  toggle() { this.wanted ? this.stop() : this.start(); }

  pause() {
    if (!this.wanted || this.paused) return;
    this.paused = true;
    this._kill();
    this.onState('paused');
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    if (this.wanted) this._run();
  }

  _run() {
    if (this.running || this.paused || !this.wanted) return;
    const rec = new Recognition();
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = false;
    rec.maxAlternatives = 5;

    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (!r.isFinal) continue;
        const alts = [...r].map(a => a.transcript.trim()).filter(Boolean);
        if (alts.length) this.onResult(alts, r[0].confidence || 0);   // confidence 0..1 (0 = unknown)
      }
    };
    rec.onerror = (e) => {
      // 'no-speech' and 'aborted' are normal; others are real problems.
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.wanted = false;
        this.onState('error:' + e.error);
      }
    };
    rec.onend = () => {
      this.running = false;
      // Chrome stops after some silence — keep listening while wanted.
      if (this.wanted && !this.paused) setTimeout(() => this._run(), 250);
    };

    this.rec = rec;
    try {
      rec.start();
      this.running = true;
      this.onState('listening');
    } catch (err) {
      console.warn('Speech recognition start failed', err);
    }
  }

  _kill() {
    if (this.rec) {
      this.rec.onend = () => { this.running = false; };
      try { this.rec.abort(); } catch { /* ignore */ }
    }
    this.running = false;
  }

  _restart() { this._kill(); this._run(); }
}
