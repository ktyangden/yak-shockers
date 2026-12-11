// Peer-to-peer networking with PeerJS (WebRTC). The lobby host is the authority;
// everyone else connects directly to the host. No game server needed, so the
// whole game can be hosted as a static site (e.g. on Vercel).
const PREFIX = 'yakshockers-v1-';

function peerOptions() {
  const q = new URLSearchParams(location.search);
  const opts = {
    debug: 1,
    config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] },
  };
  // Optional: use your own PeerJS server  ?peerhost=example.com&peerport=443&peerpath=/myapp
  if (q.get('peerhost')) {
    opts.host = q.get('peerhost');
    opts.port = Number(q.get('peerport') || 443);
    opts.path = q.get('peerpath') || '/';
    opts.secure = q.get('peersecure') !== '0';
  }
  // Optional TURN server (helps when friends are behind strict networks), set in index.html
  if (window.YAK_TURN) opts.config.iceServers.push(window.YAK_TURN);
  return opts;
}

export function randomCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = ''; for (let i = 0; i < 5; i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
}

export class Net {
  constructor() {
    this.peer = null; this.isHost = false; this.offline = false;
    this.conns = new Map(); this.hostConn = null; this.myId = null; this.code = null;
    this.lastSeen = new Map();
    // callbacks set by the game
    this.onHostMsg = () => {};   // (msg, fromId)  — host only
    this.onMsg = () => {};       // (msg)          — everyone (broadcasts from host)
    this.onLeave = () => {};     // (id)           — host only
    this.onClosed = () => {};    // (reason)       — client lost host
  }

  startOffline() {
    this.offline = true; this.isHost = true; this.myId = 'local-' + Math.random().toString(36).slice(2, 7); this.code = 'SOLO';
    return Promise.resolve();
  }

  host() {
    return new Promise((resolve, reject) => {
      if (!window.Peer) return reject(new Error('Network library failed to load.'));
      const code = randomCode();
      const peer = new window.Peer(PREFIX + code, peerOptions());
      this.peer = peer; this.isHost = true; this.code = code;
      let opened = false;
      peer.on('open', id => { opened = true; this.myId = id; resolve(code); });
      peer.on('connection', conn => {
        conn.on('open', () => { this.conns.set(conn.peer, conn); this.lastSeen.set(conn.peer, performance.now()); });
        conn.on('data', d => { this.lastSeen.set(conn.peer, performance.now()); this.onHostMsg(d, conn.peer); });
        const drop = () => { if (this.conns.delete(conn.peer)) this.onLeave(conn.peer); };
        conn.on('close', drop); conn.on('error', drop);
      });
      peer.on('disconnected', () => { try { peer.reconnect(); } catch {} });
      peer.on('error', err => {
        if (!opened) { this.close(); reject(new Error(err.type === 'unavailable-id' ? 'Lobby code clash, try again.' : 'Could not reach the lobby server (' + err.type + ').')); }
        else console.warn('peer error', err.type);
      });
      setTimeout(() => { if (!opened) { this.close(); reject(new Error('Timed out reaching the lobby server.')); } }, 12000);
    });
  }

  join(code) {
    return new Promise((resolve, reject) => {
      if (!window.Peer) return reject(new Error('Network library failed to load.'));
      code = code.trim().toUpperCase();
      const peer = new window.Peer(peerOptions());
      this.peer = peer; this.isHost = false; this.code = code;
      let done = false;
      const fail = msg => { if (!done) { done = true; this.close(); reject(new Error(msg)); } };
      peer.on('open', id => {
        this.myId = id;
        const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
        this.hostConn = conn;
        conn.on('open', () => { done = true; this.lastSeen.set('host', performance.now()); resolve(); });
        conn.on('data', d => { this.lastSeen.set('host', performance.now()); this.onMsg(d); });
        conn.on('close', () => { if (done) this.onClosed('The host left the lobby.'); });
        conn.on('error', () => fail('Connection to host failed.'));
      });
      peer.on('disconnected', () => { try { peer.reconnect(); } catch {} });
      peer.on('error', err => {
        if (err.type === 'peer-unavailable') fail('Lobby "' + code + '" not found. Check the code.');
        else if (!done) fail('Network error (' + err.type + ').');
      });
      setTimeout(() => fail('Could not connect to the lobby (timed out). Your network may block peer-to-peer.'), 15000);
    });
  }

  // Client -> host. On the host, handled locally.
  send(msg) {
    if (this.isHost) this.onHostMsg(msg, this.myId);
    else if (this.hostConn && this.hostConn.open) this.hostConn.send(msg);
  }

  // Host -> everyone (including itself unless except === myId)
  broadcast(msg, except) {
    if (!this.isHost) return;
    for (const [id, c] of this.conns) if (id !== except && c.open) { try { c.send(msg); } catch {} }
    if (except !== this.myId) this.onMsg(msg);
  }

  sendTo(id, msg) {
    if (id === this.myId) return this.onMsg(msg);
    const c = this.conns.get(id); if (c && c.open) { try { c.send(msg); } catch {} }
  }

  // drop silent peers (call periodically)
  checkTimeouts() {
    const now = performance.now();
    if (this.isHost) {
      for (const [id, c] of this.conns) if (now - (this.lastSeen.get(id) || now) > 12000) { try { c.close(); } catch {} this.conns.delete(id); this.onLeave(id); }
    } else if (this.hostConn && now - (this.lastSeen.get('host') || now) > 12000) {
      this.onClosed('Lost connection to the host.');
    }
  }

  close() {
    try { for (const c of this.conns.values()) c.close(); } catch {}
    try { this.hostConn && this.hostConn.close(); } catch {}
    try { this.peer && this.peer.destroy(); } catch {}
    this.conns.clear(); this.peer = null; this.hostConn = null;
  }
}
