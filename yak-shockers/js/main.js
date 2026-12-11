// Yak Shockers — main game: menus, lobby, multiplayer, player, bots, weapons.
import * as THREE from '../vendor/three.module.js';
import { buildWorld, moveAndCollide, segmentWorld, segAABB, SPAWNS, ARENA, pointInBox } from './world.js';
import { createYak, animateYak, FURS, HATS, ACCS } from './yak.js';
import { WEAPONS, WEAPON_ORDER, CHILI, ICON, makeProjectileMesh, makeViewModel, makeHeldWeapon } from './weapons.js';
import { Net } from './net.js';
import { sfx, unlock, toggleMute } from './audio.js';

const $ = id => document.getElementById(id);
const V3 = THREE.Vector3;

// ---------- constants ----------
const EYE = 1.55, GRAVITY = 24, SPEED = 9, JUMP = 8.6, RESPAWN_MS = 3000, HP = 100;
const BOT_NAMES = ['Tashi', 'Pema', 'Dorji', 'Sonam', 'Kinley', 'Yeshi', 'Tshering', 'Norbu', 'Chimi', 'Lhamo', 'Ugyen', 'Dechen'];
const BOT_WEAPONS = ['bow', 'khuru', 'sling', 'spear', 'bow', 'khuru'];

// ---------- renderer / scene ----------
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 600);
camera.rotation.order = 'YXZ';
scene.add(camera);
buildWorld(scene);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

// ---------- storage ----------
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const look = Object.assign({ fur: 'brown', hat: 'laya', acc: 'bell' }, load('yak.look', {}));
let sensitivity = load('yak.sens', 1.2);

// ---------- game state ----------
let net = null;
let myId = null;
let phase = 'menu';                 // menu | lobby | playing | ended
let roster = {};                    // id -> {id,name,look,hp,kills,deaths,alive,bot}
let settings = { killLimit: 20 };
const remotes = new Map();          // id -> remote yak
const netStates = {};               // host: latest state per player
const bots = new Map();             // host: bot simulations
const projectiles = [], bombs = new Map(), stuck = [], fx = [];
let projCounter = 0;

const me = {
  pos: new V3(0, 0, 0), vel: new V3(), yaw: 0, pitch: 0, onGround: false,
  weapon: 'bow', ammo: {}, reloadT: 0, cool: 0, chilis: CHILI.perLife, bombCool: 0,
  alive: false, hp: HP, deathPos: new V3(), killer: null, respawnAt: 0,
};

// ---------- input ----------
const keys = new Set();
let mouseDown = false;
const isLocked = () => document.pointerLockElement === canvas;
function lock() { unlock(); try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch {} }

document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.code === 'Tab') e.preventDefault();
  keys.add(e.code);
  if (phase !== 'playing') return;
  if (e.code === 'Tab') $('scoreboard').classList.remove('hidden'), renderScoreTable($('scoreTable'));
  if (e.code === 'KeyM') toggleMute();
  if (!isLocked() || !me.alive) return;
  const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'].indexOf(e.code);
  if (idx >= 0) switchWeapon(WEAPON_ORDER[idx]);
  if (e.code === 'KeyR') startReload();
  if (e.code === 'KeyQ' || e.code === 'KeyG') throwChili();
});
document.addEventListener('keyup', e => {
  keys.delete(e.code);
  if (e.code === 'Tab') $('scoreboard').classList.add('hidden');
});
canvas.addEventListener('mousedown', e => {
  if (phase === 'playing' && !isLocked()) { lock(); return; }
  if (e.button === 0) mouseDown = true;
  if (e.button === 2 && isLocked() && me.alive) throwChili();
});
document.addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('mousemove', e => {
  if (!isLocked() || phase !== 'playing') return;
  const s = 0.0022 * sensitivity;
  me.yaw -= e.movementX * s;
  me.pitch = Math.max(-1.5, Math.min(1.5, me.pitch - e.movementY * s));
});
document.addEventListener('wheel', e => {
  if (!isLocked() || !me.alive) return;
  const i = WEAPON_ORDER.indexOf(me.weapon);
  switchWeapon(WEAPON_ORDER[(i + (e.deltaY > 0 ? 1 : -1) + WEAPON_ORDER.length) % WEAPON_ORDER.length]);
});
document.addEventListener('pointerlockchange', () => {
  mouseDown = false;
  if (phase === 'playing') $('pause').classList.toggle('hidden', isLocked());
});
window.addEventListener('blur', () => { keys.clear(); mouseDown = false; });

// ---------- menu UI ----------
const furWrap = $('furSwatches');
for (const [k, f] of Object.entries(FURS)) {
  const d = document.createElement('div');
  d.className = 'swatch' + (look.fur === k ? ' sel' : ''); d.style.background = f.body; d.title = f.name;
  d.onclick = () => { look.fur = k; [...furWrap.children].forEach(c => c.classList.remove('sel')); d.classList.add('sel'); lookChanged(); };
  furWrap.appendChild(d);
}
for (const [sel, opts, key] of [[$('hatSelect'), HATS, 'hat'], [$('accSelect'), ACCS, 'acc']]) {
  for (const [k, n] of Object.entries(opts)) { const o = document.createElement('option'); o.value = k; o.textContent = n; sel.appendChild(o); }
  sel.value = look[key];
  sel.onchange = () => { look[key] = sel.value; lookChanged(); };
}
$('nameInput').value = load('yak.name', '');
$('nameInput').oninput = () => store('yak.name', $('nameInput').value);
$('sens').value = sensitivity;
$('sens').oninput = () => { sensitivity = Number($('sens').value); store('yak.sens', sensitivity); };
const qJoin = new URLSearchParams(location.search).get('join');
if (qJoin) $('codeInput').value = qJoin.toUpperCase();

function myName() {
  return ($('nameInput').value.trim() || 'Yak' + Math.floor(Math.random() * 900 + 100)).slice(0, 14);
}

// preview yak shown behind the menu
const PREVIEW_POS = new V3(0, 0, 27);
let previewYak = null;
function lookChanged() {
  store('yak.look', look);
  if (previewYak) scene.remove(previewYak);
  previewYak = createYak(look); previewYak.position.copy(PREVIEW_POS); previewYak.rotation.y = 0.6;
  scene.add(previewYak);
}
lookChanged();

function setMenuMsg(t) { $('menuMsg').textContent = t || ''; }
function setButtons(disabled) { for (const b of ['btnCreate', 'btnJoin', 'btnPractice']) $(b).disabled = disabled; }

$('btnCreate').onclick = async () => {
  unlock(); setButtons(true); setMenuMsg('Creating lobby…');
  const n = new Net(); wireNet(n);
  try { await n.host(); net = n; myId = n.myId; hostAddPlayer(myId, myName(), { ...look }, false); enterLobby(); setMenuMsg(''); }
  catch (err) { setMenuMsg(err.message); }
  setButtons(false);
};
$('btnJoin').onclick = async () => {
  const code = $('codeInput').value.trim().toUpperCase();
  if (code.length < 4) return setMenuMsg('Enter the 5-letter lobby code from your friend.');
  unlock(); setButtons(true); setMenuMsg('Joining ' + code + '…');
  const n = new Net(); wireNet(n);
  try { await n.join(code); net = n; myId = n.myId; net.send({ t: 'hello', name: myName(), look: { ...look } }); enterLobby(); setMenuMsg(''); }
  catch (err) { setMenuMsg(err.message); }
  setButtons(false);
};
$('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnJoin').click(); });
$('btnPractice').onclick = async () => {
  unlock();
  const n = new Net(); wireNet(n); await n.startOffline(); net = n; myId = n.myId;
  hostAddPlayer(myId, myName(), { ...look }, false);
  for (let i = 0; i < 4; i++) hostAddBot();
  enterLobby();
  hostStartMatch();
};

// ---------- lobby UI ----------
$('btnCopy').onclick = async () => {
  const link = location.origin + location.pathname + '?join=' + net.code;
  try { await navigator.clipboard.writeText(link); $('btnCopy').textContent = 'Copied!'; }
  catch { $('btnCopy').textContent = link; }
  setTimeout(() => ($('btnCopy').textContent = 'Copy invite link'), 2500);
};
$('btnBotPlus').onclick = () => { if (Object.keys(roster).length < 12) hostAddBot(); };
$('btnBotMinus').onclick = () => { const b = Object.values(roster).filter(p => p.bot).pop(); if (b) { delete roster[b.id]; hostBroadcastLobby(); } };
$('killSelect').onchange = () => { settings.killLimit = Number($('killSelect').value); hostBroadcastLobby(); };
$('btnStart').onclick = () => {
  if (Object.keys(roster).length < 2) { $('waitMsg').textContent = 'Add a bot or wait for a friend to join first.'; $('waitMsg').classList.remove('hidden'); return; }
  hostStartMatch(); lock();
};
$('btnLeave').onclick = () => leaveGame();
$('btnQuit').onclick = () => leaveGame();
$('btnResume').onclick = () => lock();

function showOnly(id) {
  for (const s of ['menu', 'lobby', 'hud', 'pause', 'endScreen']) $(s).classList.toggle('hidden', s !== id);
}

function enterLobby() {
  phase = 'lobby';
  showOnly('lobby');
  if (document.pointerLockElement) document.exitPointerLock();
  clearCombat();
  renderLobby();
}

function renderLobby() {
  $('lobbyCode').textContent = net ? net.code : '-----';
  $('btnCopy').classList.toggle('hidden', !net || net.offline);
  const host = net && net.isHost;
  $('hostControls').classList.toggle('hidden', !host);
  $('waitMsg').classList.toggle('hidden', host);
  $('waitMsg').textContent = 'Waiting for the host to start…';
  $('killSelect').value = String(settings.killLimit);
  $('botCount').textContent = Object.values(roster).filter(p => p.bot).length;
  const ul = $('playerList'); ul.innerHTML = '';
  const ids = Object.keys(roster);
  for (const id of ids) {
    const p = roster[id];
    const li = document.createElement('li');
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = (FURS[p.look.fur] || FURS.brown).body;
    const nm = document.createElement('span'); nm.textContent = p.name + (id === myId ? ' (you)' : '') + (p.bot ? ' 🤖' : '');
    li.append(dot, nm);
    if (p.isHost) { const h = document.createElement('span'); h.className = 'host'; h.textContent = 'HOST'; li.appendChild(h); }
    ul.appendChild(li);
  }
}

function leaveGame(reason) {
  if (net) net.close();
  net = null; myId = null; roster = {}; bots.clear();
  for (const k in netStates) delete netStates[k];
  clearCombat(); syncRemotes();
  phase = 'menu';
  if (document.pointerLockElement) document.exitPointerLock();
  showOnly('menu');
  setMenuMsg(reason || '');
}

// ---------- networking: wiring ----------
function wireNet(n) {
  n.onHostMsg = (msg, from) => hostHandle(msg, from);
  n.onMsg = msg => clientHandle(msg);
  n.onLeave = id => { if (roster[id]) { const nm = roster[id].name; delete roster[id]; delete netStates[id]; hostBroadcastLobby(); n.broadcast({ t: 'note', text: nm + ' left' }); } };
  n.onClosed = reason => { if (net === n) leaveGame(reason); };
}

// ===== HOST LOGIC =====
function hostAddPlayer(id, name, lk, bot) {
  roster[id] = { id, name, look: sanitizeLook(lk), hp: HP, kills: 0, deaths: 0, alive: false, bot, isHost: id === myId };
  hostBroadcastLobby();
}
function sanitizeLook(l = {}) {
  return { fur: FURS[l.fur] ? l.fur : 'brown', hat: HATS[l.hat] ? l.hat : 'none', acc: ACCS[l.acc] ? l.acc : 'none' };
}
function hostAddBot() {
  const used = new Set(Object.values(roster).map(p => p.name));
  const name = 'Bot ' + (BOT_NAMES.find(n => !used.has('Bot ' + n)) || Math.floor(Math.random() * 99));
  const furs = Object.keys(FURS), hats = Object.keys(HATS), accs = Object.keys(ACCS);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  hostAddPlayer('bot-' + Math.random().toString(36).slice(2, 8), name, { fur: pick(furs), hat: pick(hats), acc: pick(accs) }, true);
}
function hostBroadcastLobby(ph = phase) {
  if (!net || !net.isHost) return;
  net.broadcast({ t: 'lobby', players: roster, settings, phase: ph, code: net.code });
}
function hostBroadcastRoster() { if (net && net.isHost) net.broadcast({ t: 'roster', players: roster }); }

function hostHandle(msg, from) {
  if (!msg || typeof msg !== 'object') return;
  switch (msg.t) {
    case 'hello': {
      if (Object.keys(roster).length >= 12) { net.sendTo(from, { t: 'full' }); return; }
      hostAddPlayer(from, String(msg.name || 'Yak').slice(0, 14), msg.look, false);
      net.broadcast({ t: 'note', text: roster[from].name + ' joined' }, from);
      if (phase === 'playing') { net.sendTo(from, { t: 'start', settings }); setTimeout(() => hostRespawn(from), 600); }
      break;
    }
    case 's': if (roster[from] && Array.isArray(msg.s)) netStates[from] = msg.s; break;
    case 'f': case 'b': case 'boom': net.broadcast({ ...msg, o: from }, from); break;
    case 'h': hostApplyHit(from, msg.v, Number(msg.dmg) || 0, msg.w, !!msg.hd); break;
  }
}

function positionOf(id) {
  if (id === myId) return me.pos;
  if (bots.has(id)) return bots.get(id).pos;
  const s = netStates[id]; if (s) return new V3(s[0], s[1], s[2]);
  return null;
}

function hostRespawn(id) {
  const p = roster[id]; if (!p || phase !== 'playing') return;
  // choose the spawn farthest from living enemies
  let best = SPAWNS[0], bestD = -1;
  for (const s of SPAWNS) {
    let d = 1e9;
    for (const o of Object.values(roster)) {
      if (o.id === id || !o.alive) continue;
      const q = positionOf(o.id); if (!q) continue;
      d = Math.min(d, Math.hypot(q.x - s[0], q.z - s[2]));
    }
    d += Math.random() * 6;
    if (d > bestD) { bestD = d; best = s; }
  }
  p.hp = HP; p.alive = true;
  if (p.bot) { const b = ensureBot(id); b.pos.set(best[0], best[1], best[2]); b.vel.set(0, 0, 0); b.chilis = 2; b.cool = 1; b.ammo = WEAPONS[b.weapon].mag; b.reloadT = 0; b.target = null; }
  net.broadcast({ t: 'spawn', id, p: best });
  hostBroadcastRoster();
}

function hostApplyHit(shooter, victim, dmg, w, head) {
  const v = roster[victim];
  if (!v || !v.alive || phase !== 'playing' || !roster[shooter]) return;
  dmg = Math.max(0, Math.min(200, dmg));
  v.hp = Math.max(0, v.hp - dmg);
  if (v.hp <= 0) {
    v.alive = false; v.deaths++;
    if (shooter !== victim) roster[shooter].kills++;
    net.broadcast({ t: 'kill', k: shooter, v: victim, w, hd: head });
    hostBroadcastRoster();
    if (shooter !== victim && roster[shooter].kills >= settings.killLimit) { hostEndMatch(shooter); return; }
    setTimeout(() => { if (roster[victim] && !roster[victim].alive) hostRespawn(victim); }, RESPAWN_MS);
  } else hostBroadcastRoster();
}

function hostStartMatch() {
  for (const p of Object.values(roster)) { p.hp = HP; p.kills = 0; p.deaths = 0; p.alive = false; }
  bots.clear();
  for (const p of Object.values(roster)) if (p.bot) ensureBot(p.id);
  phase = 'playing';
  net.broadcast({ t: 'start', settings });
  hostBroadcastRoster();
  for (const id of Object.keys(roster)) hostRespawn(id);
}

function hostEndMatch(winner) {
  phase = 'ended';
  net.broadcast({ t: 'end', w: winner, players: roster });
  setTimeout(() => {
    if (!net || !net.isHost || phase !== 'ended') return;
    for (const p of Object.values(roster)) { p.alive = false; p.hp = HP; }
    bots.clear();
    hostBroadcastLobby('lobby');          // everyone (host included) returns to the lobby
    if (net.offline) hostStartMatch();
  }, 8000);
}

// ===== EVERYONE: messages from host =====
function clientHandle(msg) {
  if (!msg || typeof msg !== 'object') return;
  switch (msg.t) {
    case 'lobby': {
      roster = msg.players; settings = msg.settings;
      syncRemotes();
      if (msg.phase === 'lobby' && phase !== 'lobby') enterLobby();
      if (phase === 'lobby') renderLobby();
      break;
    }
    case 'roster': {
      const prevHp = roster[myId] ? roster[myId].hp : HP;
      roster = msg.players; syncRemotes();
      const mine = roster[myId];
      if (mine) {
        if (mine.hp < prevHp && mine.alive) { sfx.hurt(); flashDamage(); }
        me.hp = mine.hp; me.alive = mine.alive;
      }
      if (!$('scoreboard').classList.contains('hidden')) renderScoreTable($('scoreTable'));
      break;
    }
    case 'start': {
      settings = msg.settings; phase = 'playing';
      clearCombat(); me.alive = false; me.respawnAt = 0;
      showOnly('hud'); $('pause').classList.toggle('hidden', isLocked());
      centerMessage('Get ready…', 1500);
      break;
    }
    case 'spawn': {
      if (msg.id === myId) respawnMe(msg.p);
      else { const r = remotes.get(msg.id); if (r) { r.pos.set(...msg.p); r.tgt.p.set(...msg.p); r.yak.rotation.z = 0; r.deadT = 0; } }
      break;
    }
    case 'S': {
      for (const [id, s] of Object.entries(msg.s)) {
        if (id === myId) continue;
        const r = remotes.get(id); if (!r) continue;
        r.tgt.p.set(s[0], s[1], s[2]); r.tgt.yaw = s[3]; r.tgt.pitch = s[4];
        r.speed = s[6] || 0; r.has = true;
        const w = WEAPON_ORDER[s[5]] || 'knife';
        if (w !== r.weapon) setHeld(r, w);
      }
      break;
    }
    case 'f': {
      if (msg.o === myId) return;
      const r = remotes.get(msg.o); if (r) r.fireAnim = 0.25;
      const origin = new V3(...msg.p);
      sfx.fire(msg.w, volumeAt(origin));
      if (WEAPONS[msg.w] && WEAPONS[msg.w].type === 'proj' && Array.isArray(msg.d)) {
        for (let i = 0; i + 2 < msg.d.length; i += 3) spawnProjectile(msg.o, msg.w, origin, new V3(msg.d[i], msg.d[i + 1], msg.d[i + 2]), false);
      }
      break;
    }
    case 'b': if (msg.o !== myId) { spawnBomb(msg.o, msg.id, new V3(...msg.p), new V3(...msg.v), false); sfx.fire('chili', volumeAt(new V3(...msg.p))); } break;
    case 'boom': if (msg.o !== myId) { const b = bombs.get(msg.id); if (b) removeBomb(b); explosionFx(new V3(...msg.p)); } break;
    case 'kill': onKill(msg); break;
    case 'end': onEnd(msg); break;
    case 'note': addFeed(msg.text, '#9fb3cc'); break;
    case 'full': leaveGame('That lobby is full (12 yaks max).'); break;
  }
}

function onKill(m) {
  const kn = roster[m.k] ? roster[m.k].name : '?', vn = roster[m.v] ? roster[m.v].name : '?';
  const text = m.k === m.v ? `${vn} got too spicy ${ICON[m.w] || ''}` : `${kn} ${ICON[m.w] || '⚔️'}${m.hd ? ' 🎯' : ''} ${vn}`;
  addFeed(text, m.k === myId ? '#ffd166' : m.v === myId ? '#ff7b7b' : '#fff');
  const vp = m.v === myId ? me.pos : remotes.get(m.v)?.pos;
  if (vp) sfx.moo(volumeAt(vp));
  if (m.v === myId) {
    me.alive = false; me.deathPos.copy(me.pos); me.killer = m.k; me.respawnAt = performance.now() + RESPAWN_MS;
    mouseDown = false;
  }
  if (m.k === myId && m.v !== myId) centerMessage(`You took down ${vn}!`, 1400);
}

function onEnd(m) {
  phase = 'ended';
  roster = m.players || roster;
  const w = roster[m.w];
  $('winnerText').textContent = w ? (m.w === myId ? '🏆 You win! 🏆' : `🏆 ${w.name} wins! 🏆`) : 'Match over';
  renderScoreTable($('endTable'));
  showOnly('endScreen');
  if (document.pointerLockElement) document.exitPointerLock();
}

// ---------- remotes ----------
function makeNameTag(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 34px Trebuchet MS, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(text, 128, 32);
  g.fillStyle = '#fff'; g.fillText(text, 128, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true }));
  s.scale.set(2.2, 0.55, 1); s.position.y = 2.6;
  return s;
}

function syncRemotes() {
  for (const id of Object.keys(roster)) {
    if (id === myId || remotes.has(id)) continue;
    const p = roster[id];
    const yak = createYak(p.look); yak.visible = false;
    const tag = makeNameTag(p.name); yak.add(tag);
    scene.add(yak);
    remotes.set(id, { id, yak, tag, pos: new V3(), yaw: 0, pitch: 0, tgt: { p: new V3(), yaw: 0, pitch: 0 }, speed: 0, has: false, weapon: null, fireAnim: 0, deadT: 0 });
  }
  for (const [id, r] of remotes) if (!roster[id] || id === myId) { scene.remove(r.yak); remotes.delete(id); }
}

function setHeld(r, w) {
  r.weapon = w;
  const h = r.yak.userData.holder;
  while (h.children.length) h.remove(h.children[0]);
  h.add(makeHeldWeapon(w));
}

function angleLerp(a, b, t) { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * t; }

function updateRemotes(dt) {
  for (const [id, r] of remotes) {
    const p = roster[id];
    const inGame = phase === 'playing' || phase === 'ended';
    if (!p || !inGame || !r.has) { r.yak.visible = false; continue; }
    r.yak.visible = true;
    const k = 1 - Math.exp(-14 * dt);
    if (r.pos.distanceTo(r.tgt.p) > 8) r.pos.copy(r.tgt.p); else r.pos.lerp(r.tgt.p, k);
    r.yaw = angleLerp(r.yaw, r.tgt.yaw, k); r.pitch += (r.tgt.pitch - r.pitch) * k;
    r.yak.position.copy(r.pos); r.yak.rotation.y = r.yaw;
    if (!p.alive) {
      r.deadT += dt;
      r.yak.rotation.z = Math.min(Math.PI / 2, r.deadT * 5);
      r.tag.visible = false;
      if (r.deadT > 2.6) r.yak.visible = false;
    } else {
      r.yak.rotation.z = 0; r.deadT = 0; r.tag.visible = true;
      animateYak(r.yak, r.speed, dt, r.pitch);
      if (r.fireAnim > 0) { r.fireAnim -= dt; r.yak.userData.head.rotation.x += Math.sin(r.fireAnim * 25) * 0.15; }
    }
  }
}

// ---------- combat helpers ----------
function targets() {
  const list = [];
  if (phase !== 'playing') return list;
  if (me.alive && roster[myId]?.alive) list.push({ id: myId, pos: me.pos, yaw: me.yaw });
  for (const [id, r] of remotes) if (roster[id]?.alive && r.has) list.push({ id, pos: r.pos, yaw: r.yaw });
  return list;
}

function segSphere(a, b, c, rad) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const fx = a.x - c.x, fy = a.y - c.y, fz = a.z - c.z;
  const A = dx * dx + dy * dy + dz * dz, B = 2 * (fx * dx + fy * dy + fz * dz), C = fx * fx + fy * fy + fz * fz - rad * rad;
  if (C < 0) return 0;
  const disc = B * B - 4 * A * C; if (disc < 0 || A === 0) return -1;
  const t = (-B - Math.sqrt(disc)) / (2 * A);
  return t >= 0 && t <= 1 ? t : -1;
}
function segHitPlayer(a, b, t) {
  const p = t.pos; let best = null;
  const hc = { x: p.x - Math.sin(t.yaw) * 0.95, y: p.y + 1.4, z: p.z - Math.cos(t.yaw) * 0.95 };
  const th = segSphere(a, b, hc, 0.36);
  if (th >= 0) best = { t: th, head: true };
  const tb = segAABB(a, b, { x: p.x - 0.62, y: p.y, z: p.z - 0.62 }, { x: p.x + 0.62, y: p.y + 1.65, z: p.z + 0.62 });
  if (tb >= 0 && (!best || tb < best.t - 0.001)) best = { t: tb, head: false };
  return best;
}

function reportHit(owner, victim, dmg, w, head) {
  dmg = Math.round(dmg);
  if (dmg <= 0) return;
  if (owner === myId) {
    net.send({ t: 'h', v: victim, dmg, w, hd: head });
    if (victim !== myId) showHitmarker(head);
  } else if (net && net.isHost && bots.has(owner)) hostApplyHit(owner, victim, dmg, w, head);
}

function isAuthoritative(owner) { return owner === myId || (net && net.isHost && bots.has(owner)); }

function eyePos() { return new V3(me.pos.x, me.pos.y + EYE, me.pos.z); }
function aimDir() { return new V3(0, 0, -1).applyEuler(new THREE.Euler(me.pitch, me.yaw, 0, 'YXZ')); }

function volumeAt(p) { const d = camera.position.distanceTo(p); return Math.max(0, 1 - d / 70); }

// ---------- projectiles ----------
function spawnProjectile(owner, w, origin, dir, auth) {
  const def = WEAPONS[w];
  const mesh = makeProjectileMesh(def.proj);
  const pos = origin.clone().addScaledVector(dir, 0.4);
  mesh.position.copy(pos);
  scene.add(mesh);
  projectiles.push({ mesh, pos, vel: dir.clone().multiplyScalar(def.speed), g: def.gravity, owner, w, auth, life: def.range || 4, sticks: ['arrow', 'spear', 'dart'].includes(def.proj) });
}

const _tmp = new V3();
function updateProjectiles(dt) {
  const tl = targets();
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const pr = projectiles[i];
    const prev = pr.pos.clone();
    pr.vel.y -= pr.g * dt;
    pr.pos.addScaledVector(pr.vel, dt);
    pr.life -= dt;
    const wh = segmentWorld(prev, pr.pos);
    const wt = wh ? wh.t : 2;
    let best = null;
    for (const t of tl) {
      if (t.id === pr.owner) continue;
      const h = segHitPlayer(prev, pr.pos, t);
      if (h && h.t < wt && (!best || h.t < best.t)) best = { ...h, id: t.id };
    }
    let remove = false;
    if (best) {
      if (pr.auth) { const d = WEAPONS[pr.w]; reportHit(pr.owner, best.id, d.damage * (best.head ? d.head : 1), pr.w, best.head); }
      puffFx(prev.lerp(pr.pos, best.t), '#b3202a', 6);
      remove = true;
    } else if (wh) {
      const hitP = prev.clone().lerp(pr.pos, wh.t);
      if (pr.sticks) { pr.mesh.position.copy(hitP); stuck.push({ mesh: pr.mesh, life: 6 }); if (stuck.length > 40) { const s = stuck.shift(); scene.remove(s.mesh); } }
      else puffFx(hitP, pr.w === 'hail' ? '#d6f1ff' : '#999', 4);
      sfx.thud(volumeAt(hitP) * 0.6);
      projectiles.splice(i, 1); if (!pr.sticks) scene.remove(pr.mesh);
      continue;
    } else if (pr.life <= 0) remove = true;
    if (remove) { scene.remove(pr.mesh); projectiles.splice(i, 1); continue; }
    pr.mesh.position.copy(pr.pos);
    pr.mesh.lookAt(_tmp.copy(pr.pos).add(pr.vel));
  }
  for (let i = stuck.length - 1; i >= 0; i--) { stuck[i].life -= dt; if (stuck[i].life <= 0) { scene.remove(stuck[i].mesh); stuck.splice(i, 1); } }
}

// ---------- chili bombs ----------
function spawnBomb(owner, id, pos, vel, auth) {
  const mesh = makeProjectileMesh('chili'); mesh.scale.setScalar(1.3);
  mesh.position.copy(pos); scene.add(mesh);
  const b = { id, owner, pos: pos.clone(), vel: vel.clone(), fuse: CHILI.fuse, auth, mesh, spin: Math.random() * 6 };
  bombs.set(id, b);
}
function removeBomb(b) { scene.remove(b.mesh); bombs.delete(b.id); }

function updateBombs(dt) {
  for (const b of [...bombs.values()]) {
    const prev = b.pos.clone();
    b.vel.y -= 20 * dt;
    b.pos.addScaledVector(b.vel, dt);
    const R = 0.15;
    if (b.pos.y < R) {
      b.pos.y = R;
      if (b.vel.y < -2) sfx.thud(volumeAt(b.pos) * 0.5);
      if (b.vel.y < 0) b.vel.y = -b.vel.y * 0.45;
      b.vel.x *= 0.75; b.vel.z *= 0.75;
    }
    const box = pointInBox(b.pos, R);
    if (box) {
      let fixed = false;
      for (const ax of ['x', 'y', 'z']) {
        if (prev[ax] <= box.min[ax] - R || prev[ax] >= box.max[ax] + R) {
          b.pos[ax] = prev[ax]; b.vel[ax] = -b.vel[ax] * 0.45; fixed = true;
          if (ax === 'y') { b.vel.x *= 0.75; b.vel.z *= 0.75; }
        }
      }
      if (!fixed) { b.pos.y = box.max.y + R; b.vel.y = Math.abs(b.vel.y) * 0.3; }
    }
    b.spin += dt * 10;
    b.mesh.position.copy(b.pos);
    b.mesh.rotation.set(b.spin, b.spin * 0.7, 0);
    b.fuse -= dt;
    if (b.auth && b.fuse <= 0) explodeBomb(b);
    else if (!b.auth && b.fuse < -1.5) removeBomb(b);
  }
}

function explodeBomb(b) {
  removeBomb(b);
  const p = b.pos.clone();
  if (b.owner === myId) net.send({ t: 'boom', id: b.id, p: p.toArray() });
  else if (net.isHost) net.broadcast({ t: 'boom', id: b.id, p: p.toArray(), o: b.owner }, myId);
  explosionFx(p);
  for (const t of targets()) {
    const c = new V3(t.pos.x, t.pos.y + 0.9, t.pos.z);
    const d = c.distanceTo(p);
    if (d >= CHILI.radius) continue;
    let dmg = CHILI.damage * Math.pow(1 - d / CHILI.radius, 0.8);
    if (t.id === b.owner) dmg *= 0.5;
    reportHit(b.owner, t.id, dmg, 'chili', false);
  }
}

function throwChili() {
  if (!me.alive || phase !== 'playing' || me.chilis <= 0 || me.bombCool > 0) return;
  me.chilis--; me.bombCool = 0.8;
  const dir = aimDir();
  const origin = eyePos().addScaledVector(dir, 0.6);
  const vel = dir.multiplyScalar(CHILI.speed).add(new V3(0, 4, 0)).addScaledVector(me.vel, 0.4);
  const id = myId + ':' + (++projCounter);
  spawnBomb(myId, id, origin, vel, true);
  net.send({ t: 'b', id, p: origin.toArray(), v: vel.toArray() });
  sfx.fire('chili');
  vm.throwT = 0.45;
}

// ---------- effects ----------
const sparkGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
const sparkMats = ['#ff3b1f', '#ff8c1a', '#ffd23f', '#2e8b3e'].map(c => new THREE.MeshBasicMaterial({ color: c }));
function explosionFx(p) {
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: '#ff5a1f', transparent: true, opacity: 0.85 }));
  ball.position.copy(p); scene.add(ball);
  const light = new THREE.PointLight('#ff6a2a', 40, 18); light.position.copy(p); scene.add(light);
  let t = 0;
  fx.push({ update(dt) { t += dt; ball.scale.setScalar(1 + t * 14); ball.material.opacity = Math.max(0, 0.85 - t * 2.2); light.intensity = Math.max(0, 40 - t * 120);
    if (t > 0.45) { scene.remove(ball); scene.remove(light); ball.geometry.dispose(); ball.material.dispose(); return false; } return true; } });
  for (let i = 0; i < 26; i++) spark(p, sparkMats[i % 4], 9);
  sfx.boom(volumeAt(p));
  const d = camera.position.distanceTo(p); if (d < 14) shake = Math.max(shake, 0.5 * (1 - d / 14));
}
function puffFx(p, color, n) { const m = new THREE.MeshBasicMaterial({ color }); for (let i = 0; i < n; i++) spark(p, m, 3, 0.4); }
function spark(p, mat, speed, life = 0.8) {
  const s = new THREE.Mesh(sparkGeo, mat); s.position.copy(p); scene.add(s);
  const v = new V3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random()));
  let t = 0;
  fx.push({ update(dt) { t += dt; v.y -= 15 * dt; s.position.addScaledVector(v, dt); if (s.position.y < 0.05) { s.position.y = 0.05; v.multiplyScalar(0.5); }
    s.scale.setScalar(Math.max(0.01, 1 - t / life)); if (t > life) { scene.remove(s); return false; } return true; } });
}
function updateFx(dt) { for (let i = fx.length - 1; i >= 0; i--) if (!fx[i].update(dt)) fx.splice(i, 1); }

function clearCombat() {
  for (const p of projectiles) scene.remove(p.mesh); projectiles.length = 0;
  for (const b of bombs.values()) scene.remove(b.mesh); bombs.clear();
  for (const s of stuck) scene.remove(s.mesh); stuck.length = 0;
  $('killfeed').innerHTML = '';
}

// ---------- local player ----------
function respawnMe(p) {
  me.pos.set(p[0], p[1], p[2]); me.vel.set(0, 0, 0);
  me.yaw = Math.atan2(p[0], p[2]); me.pitch = 0;   // face the centre
  me.alive = true; me.hp = HP; me.chilis = CHILI.perLife; me.reloadT = 0; me.cool = 0.3; me.killer = null;
  for (const [k, w] of Object.entries(WEAPONS)) if (w.mag) me.ammo[k] = w.mag;
  centerMessage('', 0);
}

function switchWeapon(w) {
  if (w === me.weapon || !WEAPONS[w]) return;
  me.weapon = w; me.reloadT = 0; me.cool = Math.max(me.cool, 0.25);
  setViewModel(w); sfx.click();
}

function startReload() {
  const w = WEAPONS[me.weapon];
  if (!w.mag || me.reloadT > 0 || me.ammo[me.weapon] >= w.mag) return;
  me.reloadT = w.reload; sfx.reload();
}

function tryFire() {
  const k = me.weapon, w = WEAPONS[k];
  if (w.type === 'melee') { doMelee(); me.cool = w.rate; return; }
  if (me.ammo[k] <= 0) { startReload(); return; }
  me.ammo[k]--; me.cool = w.rate;
  const origin = eyePos(), base = aimDir();
  const dirs = [];
  for (let i = 0; i < w.pellets; i++) {
    const d = base.clone();
    if (w.spread) d.add(new V3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2).multiplyScalar(w.spread)).normalize();
    dirs.push(d); spawnProjectile(myId, k, origin, d, true);
  }
  net.send({ t: 'f', w: k, p: origin.toArray().map(r2), d: dirs.flatMap(d => d.toArray().map(r3)) });
  sfx.fire(k);
  vm.kick = 1;
  if (me.ammo[k] <= 0) setTimeout(() => { if (me.weapon === k && me.alive) startReload(); }, w.rate * 1000);
}
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;

function doMelee() {
  vm.swing = 1;
  sfx.fire('knife');
  net.send({ t: 'f', w: 'knife', p: eyePos().toArray().map(r2), d: [] });
  const fwd = new V3(-Math.sin(me.yaw), 0, -Math.cos(me.yaw));
  let best = null, bestD = 1e9;
  for (const t of targets()) {
    if (t.id === myId) continue;
    const to = new V3(t.pos.x - me.pos.x, 0, t.pos.z - me.pos.z);
    const d = to.length(), dy = Math.abs(t.pos.y - me.pos.y);
    if (d > WEAPONS.knife.range || dy > 1.8) continue;
    to.normalize();
    if (to.dot(fwd) < 0.55 && d > 1.0) continue;
    if (d < bestD) { bestD = d; best = { t, to }; }
  }
  if (best) {
    const vf = new V3(-Math.sin(best.t.yaw), 0, -Math.cos(best.t.yaw));
    const backstab = vf.dot(best.to) > 0.5;           // attacking from behind
    reportHit(myId, best.t.id, backstab ? 100 : WEAPONS.knife.damage, 'knife', backstab);
    puffFx(new V3(best.t.pos.x, best.t.pos.y + 1.2, best.t.pos.z), '#b3202a', 6);
  }
}

function updateMe(dt) {
  if (!me.alive) return;
  // movement
  const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const s = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const fwd = new V3(-Math.sin(me.yaw), 0, -Math.cos(me.yaw));
  const right = new V3(Math.cos(me.yaw), 0, -Math.sin(me.yaw));
  const wish = fwd.multiplyScalar(f).add(right.multiplyScalar(s));
  if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(SPEED * (keys.has('ShiftLeft') ? 0.55 : 1));
  if (!isLocked()) wish.set(0, 0, 0);
  const accel = me.onGround ? 14 : 4;
  const k = 1 - Math.exp(-accel * dt);
  me.vel.x += (wish.x - me.vel.x) * k;
  me.vel.z += (wish.z - me.vel.z) * k;
  if (isLocked() && keys.has('Space') && me.onGround) { me.vel.y = JUMP; sfx.jump(); }
  me.vel.y -= GRAVITY * dt;
  me.onGround = moveAndCollide(me.pos, me.vel, dt);

  // weapons
  me.cool -= dt; me.bombCool -= dt;
  if (me.reloadT > 0) { me.reloadT -= dt; if (me.reloadT <= 0) { me.ammo[me.weapon] = WEAPONS[me.weapon].mag; me.reloadT = 0; } }
  if (mouseDown && isLocked() && me.cool <= 0 && me.reloadT <= 0) tryFire();
}

// ---------- bots (host only) ----------
function ensureBot(id) {
  if (!bots.has(id)) bots.set(id, {
    id, pos: new V3(), vel: new V3(), yaw: 0, pitch: 0, onGround: false,
    weapon: BOT_WEAPONS[Math.floor(Math.random() * BOT_WEAPONS.length)], cool: 1, ammo: 0, reloadT: 0,
    wp: null, think: 0, target: null, strafe: 1, strafeT: 0, stuckT: 0, chilis: 2, lastPos: new V3(),
  });
  return bots.get(id);
}

function randomWaypoint() {
  for (let i = 0; i < 30; i++) {
    const p = new V3((Math.random() * 2 - 1) * (ARENA - 4), 0.5, (Math.random() * 2 - 1) * (ARENA - 4));
    if (!pointInBox(p, 1)) { p.y = 0; return p; }
  }
  return new V3(0, 0, 20);
}

function aimPitch(dx, dy, v, g) {
  // launch angle needed to hit a point dx away horizontally and dy up
  const v2 = v * v, disc = v2 * v2 - g * (g * dx * dx + 2 * dy * v2);
  if (disc < 0 || dx < 0.01) return Math.atan2(dy, dx);
  return Math.atan((v2 - Math.sqrt(disc)) / (g * dx));
}

function updateBots(dt) {
  if (!net || !net.isHost || phase !== 'playing') return;
  const tl = targets();
  for (const b of bots.values()) {
    const p = roster[b.id];
    if (!p || !p.alive) continue;
    const def = WEAPONS[b.weapon];
    const eye = new V3(b.pos.x, b.pos.y + EYE, b.pos.z);
    b.think -= dt;
    if (b.think <= 0) {
      b.think = 0.25 + Math.random() * 0.2;
      b.target = null; let bd = 55;
      for (const t of tl) {
        if (t.id === b.id) continue;
        const c = new V3(t.pos.x, t.pos.y + 1.0, t.pos.z);
        const d = c.distanceTo(eye);
        if (d < bd && !segmentWorld(eye, c)) { bd = d; b.target = t.id; }
      }
    }
    const tgt = b.target ? tl.find(t => t.id === b.target) : null;
    const wish = new V3();
    if (tgt) {
      const dx = tgt.pos.x - b.pos.x, dz = tgt.pos.z - b.pos.z, dist = Math.hypot(dx, dz);
      const want = Math.atan2(-dx, -dz);
      b.yaw = angleLerp(b.yaw, want, Math.min(1, dt * 5));
      const dy = (tgt.pos.y + 1.0) - eye.y;
      b.pitch = def.proj ? aimPitch(dist, dy, def.speed, def.gravity) : Math.atan2(dy, dist);
      const fwd = new V3(-Math.sin(b.yaw), 0, -Math.cos(b.yaw));
      const right = new V3(Math.cos(b.yaw), 0, -Math.sin(b.yaw));
      b.strafeT -= dt; if (b.strafeT <= 0) { b.strafe = Math.random() < 0.5 ? -1 : 1; b.strafeT = 0.8 + Math.random() * 1.5; }
      if (dist > 16) wish.add(fwd); else if (dist < 7) wish.sub(fwd);
      wish.addScaledVector(right, b.strafe * 0.8);
      // shoot
      b.cool -= dt;
      if (b.reloadT > 0) { b.reloadT -= dt; if (b.reloadT <= 0) b.ammo = def.mag; }
      const TAU = Math.PI * 2;
      const aimErr = Math.abs((((want - b.yaw) % TAU) + TAU * 1.5) % TAU - Math.PI);
      if (b.cool <= 0 && b.reloadT <= 0 && aimErr < 0.15) {
        if (b.ammo <= 0) { b.reloadT = def.reload; b.ammo = 0; }
        else {
          b.ammo--; b.cool = def.rate * (1.6 + Math.random());
          const dir = new V3(0, 0, -1).applyEuler(new THREE.Euler(b.pitch, b.yaw, 0, 'YXZ'));
          dir.add(new V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.07 + dist * 0.0015)).normalize();
          spawnProjectile(b.id, b.weapon, eye, dir, true);
          net.broadcast({ t: 'f', o: b.id, w: b.weapon, p: eye.toArray().map(r2), d: dir.toArray().map(r3) }, myId);
          sfx.fire(b.weapon, volumeAt(eye));
          const r = remotes.get(b.id); if (r) r.fireAnim = 0.25;
        }
      }
      // occasional chili bomb
      if (b.chilis > 0 && dist > 9 && dist < 22 && Math.random() < dt * 0.12) {
        b.chilis--;
        const ang = aimPitch(dist, tgt.pos.y - eye.y, CHILI.speed * 0.75, 20);
        const dir = new V3(0, 0, -1).applyEuler(new THREE.Euler(Math.max(ang, 0.25), b.yaw, 0, 'YXZ'));
        const vel = dir.multiplyScalar(CHILI.speed * 0.75);
        const id = b.id + ':' + (++projCounter);
        spawnBomb(b.id, id, eye, vel, true);
        net.broadcast({ t: 'b', o: b.id, id, p: eye.toArray(), v: vel.toArray() }, myId);
      }
    } else {
      if (!b.wp || Math.hypot(b.wp.x - b.pos.x, b.wp.z - b.pos.z) < 2 || b.stuckT > 2.5) { b.wp = randomWaypoint(); b.stuckT = 0; }
      const dx = b.wp.x - b.pos.x, dz = b.wp.z - b.pos.z;
      b.yaw = angleLerp(b.yaw, Math.atan2(-dx, -dz), Math.min(1, dt * 4));
      b.pitch *= 0.9;
      wish.set(-Math.sin(b.yaw), 0, -Math.cos(b.yaw));
      if (b.ammo < def.mag && b.reloadT <= 0) b.reloadT = def.reload;
      if (b.reloadT > 0) { b.reloadT -= dt; if (b.reloadT <= 0) b.ammo = def.mag; }
    }
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(7.5);
    const k = 1 - Math.exp(-(b.onGround ? 10 : 3) * dt);
    b.vel.x += (wish.x - b.vel.x) * k; b.vel.z += (wish.z - b.vel.z) * k;
    b.vel.y -= GRAVITY * dt;
    const before = b.pos.clone();
    b.onGround = moveAndCollide(b.pos, b.vel, dt);
    const moved = Math.hypot(b.pos.x - before.x, b.pos.z - before.z);
    if (wish.lengthSq() > 0 && moved < 7.5 * dt * 0.3) { b.stuckT += dt; if (b.onGround && Math.random() < 0.08) b.vel.y = JUMP; }
    const speed = moved / Math.max(dt, 1e-4);
    netStates[b.id] = [r2(b.pos.x), r2(b.pos.y), r2(b.pos.z), r3(b.yaw), r3(b.pitch), WEAPON_ORDER.indexOf(b.weapon), r2(speed)];
    // host sees its bots immediately
    const r = remotes.get(b.id);
    if (r) { r.tgt.p.copy(b.pos); r.tgt.yaw = b.yaw; r.tgt.pitch = b.pitch; r.speed = speed; r.has = true; if (r.weapon !== b.weapon) setHeld(r, b.weapon); }
  }
}

// ---------- viewmodel ----------
const vm = { group: null, kind: null, kick: 0, swing: 0, throwT: 0, bob: 0 };
function setViewModel(kind) {
  if (vm.group) camera.remove(vm.group);
  vm.group = makeViewModel(kind); vm.kind = kind; camera.add(vm.group);
}
setViewModel(me.weapon);
let chiliVm = makeViewModel('chili'); chiliVm.visible = false; camera.add(chiliVm);

function updateViewModel(dt) {
  const show = phase === 'playing' && me.alive;
  vm.group.visible = show && vm.throwT <= 0;
  chiliVm.visible = show && vm.throwT > 0;
  if (!show) return;
  const base = vm.group.userData.base;
  const moving = Math.hypot(me.vel.x, me.vel.z);
  vm.bob += dt * moving * 1.3;
  vm.kick = Math.max(0, vm.kick - dt * 6);
  vm.swing = Math.max(0, vm.swing - dt * 4);
  vm.throwT = Math.max(0, vm.throwT - dt);
  const reload = me.reloadT > 0 ? Math.sin(Math.min(1, 1 - me.reloadT / WEAPONS[me.weapon].reload) * Math.PI) : 0;
  vm.group.position.set(
    base.p.x + Math.sin(vm.bob) * 0.015 * Math.min(1, moving / 5),
    base.p.y + Math.abs(Math.cos(vm.bob)) * 0.015 * Math.min(1, moving / 5) - reload * 0.25,
    base.p.z + vm.kick * 0.12 - vm.swing * 0.25);
  vm.group.rotation.set(base.r.x + vm.kick * 0.25 + reload * 0.6, base.r.y + vm.swing * 0.9, base.r.z - vm.swing * 0.6);
  if (vm.group.userData.arrow) vm.group.userData.arrow.visible = me.cool <= 0.1 && me.reloadT <= 0 && me.ammo.bow > 0;
  if (chiliVm.visible) { const t = 1 - vm.throwT / 0.45; chiliVm.position.set(0.28, -0.25 + Math.sin(t * Math.PI) * 0.2, -0.45 - t * 0.4); }
}

// ---------- HUD ----------
function buildSlots() {
  const s = $('slots'); s.innerHTML = '';
  WEAPON_ORDER.forEach((k, i) => { const d = document.createElement('div'); d.innerHTML = `<small>${i + 1}</small>${WEAPONS[k].icon}`; d.title = WEAPONS[k].name; d.dataset.k = k; s.appendChild(d); });
}
buildSlots();

let hudTimer = 0;
function updateHud(dt) {
  hudTimer -= dt; if (hudTimer > 0) return; hudTimer = 0.05;
  const mine = roster[myId];
  const hp = mine ? mine.hp : 0;
  $('healthBar').style.width = hp + '%';
  $('healthBar').style.background = hp > 50 ? 'linear-gradient(90deg,#2dc653,#80ed99)' : hp > 25 ? 'linear-gradient(90deg,#f4a261,#ffd166)' : 'linear-gradient(90deg,#d62828,#f77f00)';
  $('healthText').textContent = Math.ceil(hp);
  const w = WEAPONS[me.weapon];
  $('weaponName').textContent = w.icon + ' ' + w.name;
  $('ammoText').textContent = w.mag ? (me.reloadT > 0 ? 'Reloading…' : `${me.ammo[me.weapon] ?? w.mag} / ${w.mag}`) : '∞';
  $('chiliText').textContent = `🌶️ × ${me.chilis}  (Q)`;
  for (const d of $('slots').children) d.classList.toggle('sel', d.dataset.k === me.weapon);
  $('goal').textContent = `First to ${settings.killLimit} kills`;
  const leader = Object.values(roster).sort((a, b) => b.kills - a.kills)[0];
  $('myScore').textContent = mine ? `You: ${mine.kills}  ·  Leader: ${leader ? leader.name + ' ' + leader.kills : '-'}` : '';
  if (phase === 'playing' && !me.alive && me.respawnAt) {
    const left = Math.max(0, (me.respawnAt - performance.now()) / 1000);
    const kn = me.killer && roster[me.killer] ? (me.killer === myId ? 'your own chili' : roster[me.killer].name) : 'someone';
    $('centerMsg').innerHTML = `You were taken down by <b style="color:#ff7b7b">${escapeHtml(kn)}</b><br><small>Respawning in ${left.toFixed(1)}s</small>`;
  }
  const lowHp = me.alive && hp < 30;
  if (!damageFlashT) $('vignette').style.opacity = lowHp ? 0.35 : 0;
}
let damageFlashT = 0;
function flashDamage() { $('vignette').style.opacity = 0.7; damageFlashT = 1; clearTimeout(flashDamage.t); flashDamage.t = setTimeout(() => { damageFlashT = 0; }, 250); }
function showHitmarker(head) {
  const h = $('hitmarker'); h.classList.add('show'); h.classList.toggle('head', head);
  head ? sfx.headshot() : sfx.hit();
  clearTimeout(showHitmarker.t); showHitmarker.t = setTimeout(() => h.classList.remove('show'), 110);
}
let centerT = null;
function centerMessage(text, ms) {
  $('centerMsg').innerHTML = text; clearTimeout(centerT);
  if (ms) centerT = setTimeout(() => { if ($('centerMsg').innerHTML === text) $('centerMsg').innerHTML = ''; }, ms);
}
function addFeed(text, color) {
  const d = document.createElement('div'); d.textContent = text; d.style.color = color;
  const f = $('killfeed'); f.prepend(d); while (f.children.length > 6) f.lastChild.remove();
  setTimeout(() => d.remove(), 6000);
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function renderScoreTable(table) {
  const rows = Object.values(roster).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  table.innerHTML = '<tr><th>Yak</th><th>Kills</th><th>Deaths</th></tr>' + rows.map(p =>
    `<tr class="${p.id === myId ? 'me' : ''}"><td>${escapeHtml(p.name)}${p.bot ? ' 🤖' : ''}</td><td>${p.kills}</td><td>${p.deaths}</td></tr>`).join('');
}

// ---------- camera ----------
let shake = 0;
let menuAngle = 0;
function updateCamera(dt) {
  if (phase === 'playing' || phase === 'ended') {
    if (previewYak) previewYak.visible = false;
    if (me.alive) {
      camera.position.set(me.pos.x, me.pos.y + EYE, me.pos.z);
      camera.rotation.set(me.pitch, me.yaw, 0);
    } else {
      // death cam: rise above the spot and look down
      const target = me.deathPos;
      camera.position.lerp(new V3(target.x + 3, target.y + 7, target.z + 3), 1 - Math.exp(-2 * dt));
      camera.lookAt(target.x, target.y + 0.5, target.z);
    }
    if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; shake = Math.max(0, shake - dt * 1.5); }
  } else {
    // menu / lobby: show off your yak
    if (previewYak) { previewYak.visible = true; previewYak.rotation.y += dt * 0.5; animateYak(previewYak, 0, dt); }
    menuAngle += dt * 0.03;
    const p = PREVIEW_POS;
    camera.position.set(p.x - 0.6, 2.0, p.z + 6.2);
    camera.lookAt(p.x - 2.6, 1.0, p.z);
  }
}

// ---------- main loop ----------
let last = performance.now(), sendT = 0, pingT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;

  if (phase === 'playing') {
    updateMe(dt);
    updateBots(dt);
  }
  updateRemotes(dt);
  updateProjectiles(dt);
  updateBombs(dt);
  updateFx(dt);
  updateViewModel(dt);
  updateCamera(dt);
  if (phase === 'playing') updateHud(dt);

  // networking
  if (net) {
    sendT -= dt;
    if (sendT <= 0 && phase === 'playing') {
      sendT = 0.05;
      const speed = Math.hypot(me.vel.x, me.vel.z);
      net.send({ t: 's', s: [r2(me.pos.x), r2(me.pos.y), r2(me.pos.z), r3(me.yaw), r3(me.pitch), WEAPON_ORDER.indexOf(me.weapon), r2(speed)] });
      if (net.isHost) {
        const S = {};
        for (const id of Object.keys(roster)) if (netStates[id]) S[id] = netStates[id];
        net.broadcast({ t: 'S', s: S });
      }
    }
    pingT -= dt;
    if (pingT <= 0) {
      pingT = 2;
      if (net.isHost) net.broadcast({ t: 'ping' }, myId); else net.send({ t: 'ping' });
      if (!net.offline) net.checkTimeouts();
    }
  }

  renderer.render(scene, camera);
}

$('loading').classList.add('hidden');
showOnly('menu');
requestAnimationFrame(frame);

// handy for debugging in the browser console
window.__yak = { me, roster: () => roster, phase: () => phase, net: () => net, bots, remotes, test: { tryFire, throwChili, switchWeapon, doMelee } };
