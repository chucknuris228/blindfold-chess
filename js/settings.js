// ===========================================================
// settings.js — user settings, saved in localStorage.
// ===========================================================

const KEY = 'bct.settings.v1';

export const DEFAULTS = {
  illegalRule: 'fide',      // 'fide' | 'strict' | 'practice'
  coords: 'edges',          // 'edges' | 'all' | 'none'
  showPieces: false,        // false = blindfold
  highlightLastMove: true,
  showMoveList: true,
  promotion: 'q',           // piece used when a pawn promotes
  // voice
  lang: 'en',               // 'en' | 'ru' | 'kk' | 'zh'
  speakMoves: true,         // bot announces its moves
  sayBotName: false,        // "婊子: knight f3"
  confirmMyMoves: true,     // repeat the player's voice moves back
  voiceIllegal: 'penalize', // 'penalize' | 'retry'
  micOn: false,             // remembered mic switch
  // colours
  theme: { light: '#ebecd0', dark: '#739552', accent: '#81b64c', bg: '#302e2b' },
  // remembered choices from the New game dialog
  botId: 'tulki',
  color: 'w',
  time: '5+0',
};

export function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...DEFAULTS, ...saved, theme: { ...DEFAULTS.theme, ...(saved.theme || {}) } };
  } catch {
    // Storage can be unavailable (private mode, etc.) — just use defaults.
    return { ...DEFAULTS };
  }
}

/** Colour presets for Settings → Colours. */
export const THEMES = {
  Green:  { light: '#ebecd0', dark: '#739552', accent: '#81b64c', bg: '#302e2b' },
  Brown:  { light: '#f0d9b5', dark: '#b58863', accent: '#c58a3e', bg: '#2b2723' },
  Blue:   { light: '#dee3e6', dark: '#8ca2ad', accent: '#4f8cc9', bg: '#262a30' },
  Purple: { light: '#efeff5', dark: '#8877b7', accent: '#8b6cd9', bg: '#2a2733' },
  Night:  { light: '#9aa0a8', dark: '#4b5563', accent: '#22c55e', bg: '#111315' },
  Coral:  { light: '#f2efe6', dark: '#d37c6c', accent: '#e06a55', bg: '#2d2626' },
};

export function saveSettings(settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* ignore — settings just won't persist */
  }
}
