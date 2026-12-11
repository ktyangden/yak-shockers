// World: Himalayan valley arena, collision boxes and physics helpers.
import * as THREE from '../vendor/three.module.js';

export const ARENA = 48;            // playable half-size
export const boxes = [];            // collision AABBs: {min:{x,y,z}, max:{x,y,z}}

export const SPAWNS = [
  [-40, 0, -40], [40, 0, -40], [-40, 0, 40], [40, 0, 40],
  [0, 0, -42], [0, 0, 42], [-42, 0, 0], [42, 0, 0],
  [-24, 0, -40], [24, 0, 40], [-40, 0, 24], [40, 0, -24],
];

const mats = {};
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!mats[key]) mats[key] = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, ...opts });
  return mats[key];
}

// Add a box. x,z = centre, y = bottom, w/h/d = size.
function addBox(scene, x, y, z, w, h, d, color, collide = true, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y + h / 2, z);
  m.castShadow = shadow; m.receiveShadow = true;
  scene.add(m);
  if (collide) boxes.push({ min: { x: x - w / 2, y, z: z - d / 2 }, max: { x: x + w / 2, y: y + h, z: z + d / 2 } });
  return m;
}

// Stairs climbing up to height `total`, starting at (x,z) and going in direction dir ('+x','-x','+z','-z').
// The top step ends at (x,z); steps extend outward in `dir`.
function stairs(scene, x, z, dir, width, total, color, base = 0) {
  const stepH = 0.5, stepD = 0.6, n = Math.round(total / stepH);
  for (let i = 0; i < n; i++) {
    const h = total - i * stepH;           // first step (i=0) is the tallest, next to the platform
    const off = i * stepD + stepD / 2;
    let cx = x, cz = z, w = width, d = width;
    if (dir === '+x') { cx = x + off; w = stepD; }
    if (dir === '-x') { cx = x - off; w = stepD; }
    if (dir === '+z') { cz = z + off; d = stepD; }
    if (dir === '-z') { cz = z - off; d = stepD; }
    addBox(scene, cx, base, cz, w, h, d, color);
  }
}

function grassTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#7aa84a'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) {
    const v = Math.random();
    g.fillStyle = v < 0.5 ? 'rgba(60,110,40,0.35)' : v < 0.85 ? 'rgba(150,190,90,0.3)' : 'rgba(200,190,120,0.35)';
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(60, 60);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildWorld(scene) {
  boxes.length = 0;
  scene.background = new THREE.Color('#9cc9ef');
  scene.fog = new THREE.Fog('#b9d8f0', 90, 260);

  const hemi = new THREE.HemisphereLight('#dff1ff', '#5d7a3a', 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3dc', 2.2);
  sun.position.set(40, 70, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -60; sc.right = sc.top = 60; sc.far = 200;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  // Ground
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  scene.add(ground);

  // Perimeter stone walls
  const W = ARENA + 1;
  addBox(scene, 0, 0, -W, 2 * W + 2, 5, 2, '#8a8478');
  addBox(scene, 0, 0, W, 2 * W + 2, 5, 2, '#8a8478');
  addBox(scene, -W, 0, 0, 2, 5, 2 * W, '#8a8478');
  addBox(scene, W, 0, 0, 2, 5, 2 * W, '#8a8478');

  // ---- Central dzong ----
  const white = '#f1ede4', red = '#8e2b1f', gold = '#d9a62e';
  addBox(scene, 0, 0, 0, 12, 4, 12, white);
  addBox(scene, 0, 3.2, 0, 12.1, 0.5, 12.1, red, false);           // red band
  stairs(scene, 0, 6, '+z', 4, 4, '#cfc8b8');
  stairs(scene, 0, -6, '-z', 4, 4, '#cfc8b8');
  // parapets on the top (cover)
  addBox(scene, -5.6, 4, 0, 0.8, 1.1, 12, white);
  addBox(scene, 5.6, 4, 0, 0.8, 1.1, 12, white);
  // tower
  addBox(scene, 0, 4, 0, 4, 3.2, 4, white);
  addBox(scene, 0, 6.6, 0, 4.1, 0.5, 4.1, red, false);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.6, 2.2, 4), mat(gold, { metalness: 0.4, roughness: 0.5 }));
  roof.position.set(0, 8.3, 0); roof.rotation.y = Math.PI / 4; roof.castShadow = true; scene.add(roof);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.4, 8), mat(gold, { metalness: 0.6, roughness: 0.4 }));
  spire.position.set(0, 10, 0); scene.add(spire);
  // windows (decor)
  for (const sx of [-1, 1]) for (const sz of [-3, 3]) {
    addBox(scene, sx * 6.05, 1.5, sz, 0.15, 1.2, 1, '#3b2a1e', false, false);
  }

  // ---- Corner watch platforms ----
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const cx = sx * 30, cz = sz * 30;
    addBox(scene, cx, 0, cz, 7, 3, 7, '#9b8f7d');
    addBox(scene, cx, 3, cz - sz * 3.2, 7, 1, 0.6, '#7c705f');       // back cover wall
    stairs(scene, cx - sx * 3.5, cz, sx > 0 ? '-x' : '+x', 3, 3, '#b3a690');
    const r = new THREE.Mesh(new THREE.ConeGeometry(1.2, 1.2, 4), mat(red));
    r.position.set(cx + sx * 2.5, 4.6, cz - sz * 2.5); r.rotation.y = Math.PI / 4; scene.add(r);
  }

  // ---- Stone walls for cover ----
  const stone = '#8d8d86';
  addBox(scene, -18, 0, 0, 1.2, 2.4, 10, stone);
  addBox(scene, 18, 0, 0, 1.2, 2.4, 10, stone);
  addBox(scene, 0, 0, -21, 10, 2.4, 1.2, stone);
  addBox(scene, 0, 0, 21, 10, 2.4, 1.2, stone);
  addBox(scene, -34, 0, 0, 1.2, 2.4, 14, stone);
  addBox(scene, 34, 0, 0, 1.2, 2.4, 14, stone);
  addBox(scene, 0, 0, -34, 14, 2.4, 1.2, stone);
  addBox(scene, 0, 0, 34, 14, 2.4, 1.2, stone);

  // ---- Herder huts ----
  for (const [x, z] of [[-22, -14], [22, 14], [14, -24], [-14, 24]]) {
    addBox(scene, x, 0, z, 5, 3, 5, '#c7b49a');
    const rf = new THREE.Mesh(new THREE.ConeGeometry(4.2, 1.8, 4), mat('#6d4c33'));
    rf.position.set(x, 3.9, z); rf.rotation.y = Math.PI / 4; rf.castShadow = true; scene.add(rf);
  }

  // ---- Crates (jumpable 1.2 high) ----
  const wood = '#a8763f';
  const crates = [
    [-10, -12], [10, 12], [-12, 10], [12, -12], [-26, -26], [26, 26], [-26, 26], [26, -26],
    [-8, -30], [8, 30], [-30, 8], [30, -8], [-40, -12], [40, 12], [-12, 40], [12, -40],
    [-22, 34], [22, -34], [-36, -22], [36, 22],
  ];
  for (const [x, z] of crates) {
    addBox(scene, x, 0, z, 2, 1.2, 2, wood);
    if ((x + z) % 4 === 0) addBox(scene, x + 0.2, 1.2, z - 0.2, 1.6, 1.2, 1.6, '#b98549');
  }

  // ---- Decor: mountains, trees, chortens, prayer flags ----
  const rnd = mulberry(7);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rnd() * 0.2;
    const dist = 150 + rnd() * 60, h = 50 + rnd() * 70, r = 35 + rnd() * 25;
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), mat(i % 2 ? '#6f7d8c' : '#7c8794'));
    m.position.set(Math.cos(a) * dist, h / 2 - 2, Math.sin(a) * dist); scene.add(m);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.38, h * 0.38, 6), mat('#f7fbff'));
    cap.position.set(m.position.x, h - h * 0.19 - 1.9, m.position.z); scene.add(cap);
  }
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2, dist = 58 + rnd() * 60;
    const x = Math.cos(a) * dist, z = Math.sin(a) * dist, s = 0.8 + rnd() * 0.8;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25 * s, 0.35 * s, 2 * s, 5), mat('#5b3b22'));
    trunk.position.set(x, s, z); scene.add(trunk);
    const top = new THREE.Mesh(new THREE.ConeGeometry(1.8 * s, 5 * s, 6), mat('#2f5d34'));
    top.position.set(x, 4.2 * s, z); top.castShadow = true; scene.add(top);
  }
  for (const [x, z] of [[-44, -44], [44, 44], [-44, 44], [44, -44]]) chorten(scene, x, z);

  const flagColors = ['#2457c5', '#f5f5f5', '#c62828', '#2e8b3e', '#f2c318'];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    prayerFlags(scene, new THREE.Vector3(0, 9.6, 0), new THREE.Vector3(sx * 30, 5.2, sz * 30), flagColors);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 5), mat('#6b5236'));
    pole.position.set(sx * 30, 4.1, sz * 30); scene.add(pole);
  }

  return { sun };
}

function chorten(scene, x, z) {
  const w = '#f4f1ea';
  const b = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 2.4), mat(w)); b.position.set(x, 0.6, z); scene.add(b);
  const d = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), mat(w)); d.position.set(x, 1.7, z); scene.add(d);
  const s = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.6, 8), mat('#d9a62e')); s.position.set(x, 3.2, z); scene.add(s);
  boxes.push({ min: { x: x - 1.2, y: 0, z: z - 1.2 }, max: { x: x + 1.2, y: 2.5, z: z + 1.2 } });
}

function prayerFlags(scene, a, b, colors) {
  const n = 14;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = a.clone().lerp(b, t); p.y -= Math.sin(t * Math.PI) * 1.4;
    pts.push(p);
  }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#555' }));
  scene.add(line);
  for (let i = 1; i < n; i++) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.8),
      new THREE.MeshStandardMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide, flatShading: true }));
    f.position.copy(pts[i]); f.position.y -= 0.42;
    f.lookAt(f.position.x + (b.z - a.z), f.position.y, f.position.z - (b.x - a.x));
    scene.add(f);
  }
}

function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// ---------------- Physics helpers ----------------

function overlapXZ(p, r, b) {
  return p.x + r > b.min.x && p.x - r < b.max.x && p.z + r > b.min.z && p.z - r < b.max.z;
}

const STEP = 0.55;

function resolveAxis(pos, ax, r, h, prev) {
  for (const b of boxes) {
    if (pos.y + h <= b.min.y || pos.y >= b.max.y - 0.001) continue;
    if (!overlapXZ(pos, r, b)) continue;
    // step up small ledges
    if (b.max.y - pos.y <= STEP && !blockedAbove(pos, r, h, b.max.y)) { pos.y = b.max.y; continue; }
    pos[ax] = prev < (b.min[ax] + b.max[ax]) / 2 ? b.min[ax] - r - 0.001 : b.max[ax] + r + 0.001;
  }
}

function blockedAbove(pos, r, h, y) {
  for (const b of boxes) {
    if (y + h <= b.min.y || y >= b.max.y - 0.001) continue;
    if (overlapXZ(pos, r, b)) return true;
  }
  return false;
}

// Moves a body (feet at pos) with velocity vel. Returns true if standing on something.
export function moveAndCollide(pos, vel, dt, r = 0.55, h = 1.7) {
  const px = pos.x; pos.x += vel.x * dt; resolveAxis(pos, 'x', r, h, px);
  const pz = pos.z; pos.z += vel.z * dt; resolveAxis(pos, 'z', r, h, pz);
  const py = pos.y;
  pos.y += vel.y * dt;
  let onGround = false;
  if (pos.y <= 0) { pos.y = 0; if (vel.y < 0) vel.y = 0; onGround = true; }
  for (const b of boxes) {
    if (!overlapXZ(pos, r, b)) continue;
    if (vel.y <= 0 && pos.y < b.max.y && py >= b.max.y - 0.05) { pos.y = b.max.y; vel.y = 0; onGround = true; }
    else if (vel.y > 0 && pos.y + h > b.min.y && py + h <= b.min.y + 0.05) { pos.y = b.min.y - h; vel.y = 0; }
  }
  // safety clamp to arena
  pos.x = Math.max(-ARENA, Math.min(ARENA, pos.x));
  pos.z = Math.max(-ARENA, Math.min(ARENA, pos.z));
  return onGround;
}

// Segment (a -> b) against AABB. Returns t in [0,1] or -1.
export function segAABB(a, b, min, max) {
  let tmin = 0, tmax = 1;
  for (const ax of ['x', 'y', 'z']) {
    const d = b[ax] - a[ax];
    if (Math.abs(d) < 1e-9) { if (a[ax] < min[ax] || a[ax] > max[ax]) return -1; continue; }
    let t1 = (min[ax] - a[ax]) / d, t2 = (max[ax] - a[ax]) / d;
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  return tmin;
}

// First world hit along segment. Returns {t, normalAxis} or null.
export function segmentWorld(a, b) {
  let best = 2, hit = null;
  if (b.y < 0 && a.y >= 0) { const t = a.y / (a.y - b.y); if (t < best) { best = t; hit = { t, ground: true }; } }
  for (const bx of boxes) {
    const t = segAABB(a, b, bx.min, bx.max);
    if (t >= 0 && t < best) { best = t; hit = { t, box: bx }; }
  }
  return hit;
}

export function pointInBox(p, pad = 0) {
  for (const b of boxes) {
    if (p.x > b.min.x - pad && p.x < b.max.x + pad && p.y > b.min.y - pad && p.y < b.max.y + pad && p.z > b.min.z - pad && p.z < b.max.z + pad) return b;
  }
  return null;
}

export function hasLineOfSight(a, b) { return !segmentWorld(a, b); }
