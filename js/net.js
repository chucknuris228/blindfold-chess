// ===========================================================
// net.js — online play between two devices, peer-to-peer.
//
// Uses PeerJS (lib/peerjs.min.js, loaded as window.Peer): the free
// PeerJS cloud server only introduces the two browsers to each other,
// then moves travel directly between them over WebRTC. No backend.
//
//   const net = new Net({ onOpen, onData, onClose, onStatus });
//   net.host('K7Q2PX')   // create a game with this code
//   net.join('K7Q2PX')   // join a friend's game
//   net.send({ t: 'move', uci: 'e2e4' })
// ===========================================================

const PREFIX = 'bfchess-v1-';                      // keeps our codes apart from other PeerJS apps
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I confusion

/** Random 6-character room code like "K7Q2PX". */
export function newCode() {
  let c = '';
  const rnd = crypto.getRandomValues(new Uint32Array(6));
  for (const r of rnd) c += ALPHABET[r % ALPHABET.length];
  return c;
}

export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

/** Optional dev override: ?peerhost=localhost:9000 uses a local PeerJS server. */
function peerOptions() {
  const host = new URLSearchParams(location.search).get('peerhost');
  if (!host) return { debug: 0 };
  const [h, port] = host.split(':');
  return { host: h, port: Number(port || 9000), path: '/', secure: false, debug: 0 };
}

export class Net {
  constructor({ onOpen = () => {}, onData = () => {}, onClose = () => {}, onStatus = () => {} } = {}) {
    this.onOpen = onOpen;
    this.onData = onData;
    this.onClose = onClose;
    this.onStatus = onStatus;
    this.peer = null;
    this.conn = null;
    this.role = null;      // 'host' | 'guest'
    this.code = null;
  }

  get supported() { return typeof window.Peer === 'function'; }
  get connected() { return !!this.conn?.open; }

  /** Create a game and wait for a friend. */
  host(code) {
    this.close();
    this.role = 'host';
    this.code = code;
    this.onStatus('connecting');
    const peer = new window.Peer(PREFIX + code, peerOptions());
    this.peer = peer;
    peer.on('open', () => this.onStatus('waiting'));
    peer.on('connection', (conn) => {
      if (this.connected) { conn.on('open', () => conn.close()); return; }   // only one opponent
      this._attach(conn);
    });
    peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id') this.onStatus('error:code-taken');
      else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') this.onStatus('error:network');
      else console.warn('PeerJS', e.type, e);
    });
  }

  /** Join a friend's game by code. */
  join(code) {
    this.close();
    this.role = 'guest';
    this.code = code;
    this.onStatus('connecting');
    const peer = new window.Peer(undefined, peerOptions());
    this.peer = peer;
    peer.on('open', () => this._attach(peer.connect(PREFIX + code, { reliable: true })));
    peer.on('error', (e) => {
      if (e.type === 'peer-unavailable') this.onStatus('error:no-game');
      else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') this.onStatus('error:network');
      else console.warn('PeerJS', e.type, e);
    });
  }

  _attach(conn) {
    this.conn = conn;
    conn.on('open', () => { this.onStatus('connected'); this.onOpen(this.role); });
    conn.on('data', (d) => this.onData(d));
    conn.on('close', () => { if (this.conn === conn) { this.conn = null; this.onClose(); } });
    conn.on('error', (e) => console.warn('connection error', e));
  }

  send(msg) {
    if (this.connected) this.conn.send(msg);
  }

  close() {
    try { this.conn?.close(); } catch { /* ignore */ }
    try { this.peer?.destroy(); } catch { /* ignore */ }
    this.conn = null;
    this.peer = null;
  }
}
