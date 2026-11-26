// ===========================================================
// speech-out.js — text-to-speech with the Web Speech API.
//   const sp = new Speaker();
//   sp.say('Knight F 3', 'en');
// It calls onStart/onEnd so the microphone can pause while the
// app is talking (otherwise it would hear itself).
// ===========================================================

import { LANGS } from './voice-lang.js';

export class Speaker {
  constructor({ onStart = () => {}, onEnd = () => {} } = {}) {
    this.supported = 'speechSynthesis' in window;
    this.enabled = true;
    this.rate = 1;
    this.onStart = onStart;
    this.onEnd = onEnd;
    this.voices = [];
    if (this.supported) {
      const load = () => { this.voices = speechSynthesis.getVoices(); };
      load();
      speechSynthesis.addEventListener('voiceschanged', load);
    }
  }

  /** Best voice for a language code like 'ru' (prefers Google / enhanced voices). */
  voiceFor(code) {
    const list = this.voices.filter(v => v.lang.toLowerCase().replace('_', '-').startsWith(code));
    return list.find(v => /google|enhanced|premium|siri/i.test(v.name)) ?? list[0] ?? null;
  }

  /** Which language will actually be spoken (Kazakh falls back to Russian if no voice). */
  effectiveLang(code) {
    const L = LANGS[code];
    if (!this.voiceFor(L.tts) && L.fallback && this.voiceFor(LANGS[L.fallback].tts)) return L.fallback;
    return code;
  }

  say(text, code) {
    if (!this.supported || !this.enabled || !text) return;
    const L = LANGS[code] ?? LANGS.en;
    const u = new SpeechSynthesisUtterance(text);
    const voice = this.voiceFor(L.tts);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? L.recog;
    u.rate = this.rate;
    u.onstart = () => this.onStart();
    // Resume the mic only when the whole queue is finished.
    u.onend = u.onerror = () => setTimeout(() => {
      if (!speechSynthesis.speaking && !speechSynthesis.pending) this.onEnd();
    }, 150);
    speechSynthesis.speak(u);       // queued after anything already speaking
  }

  /** Stop talking immediately (e.g. new game). */
  cancel() {
    if (this.supported) speechSynthesis.cancel();
    this.onEnd();
  }
}
