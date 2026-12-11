// Low-poly yak model with costumes. Model faces -Z, feet at y = 0.
import * as THREE from '../vendor/three.module.js';

export const FURS = {
  brown: { name: 'Highland Brown', body: '#6b4226', shag: '#4a2c18' },
  black: { name: 'Midnight Black', body: '#2b2523', shag: '#161211' },
  white: { name: 'Snow White', body: '#ece8e0', shag: '#cfc8bb' },
  golden: { name: 'Golden', body: '#c99a3b', shag: '#9c7428' },
  grey: { name: 'Silver Grey', body: '#8a8784', shag: '#5f5c59' },
  rust: { name: 'Rusty Red', body: '#8b3a1a', shag: '#5e2410' },
  blue: { name: 'Glacier Blue', body: '#6fa6cf', shag: '#4a7ea6' },
  pink: { name: 'Rhododendron', body: '#e58fb0', shag: '#c06a8d' },
};

export const HATS = {
  none: 'No hat',
  laya: 'Laya bamboo hat',
  cowboy: 'Cowboy hat',
  crown: 'Golden crown',
  wizard: 'Wizard hat',
  party: 'Party hat',
  beanie: 'Wool beanie',
  tophat: 'Top hat',
  viking: 'Viking helmet',
};

export const ACCS = {
  none: 'Nothing',
  bell: 'Yak bell',
  scarf: 'Red scarf',
  shades: 'Sunglasses',
  cape: 'Hero cape',
  saddle: 'Saddle blanket',
};

const cache = {};
function M(color, extra = {}) {
  const k = color + JSON.stringify(extra);
  return cache[k] || (cache[k] = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, ...extra }));
}
function mesh(geo, color, extra) { const m = new THREE.Mesh(geo, M(color, extra)); m.castShadow = true; return m; }

export function createYak(look = {}) {
  const fur = FURS[look.fur] || FURS.brown;
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);

  // torso + shaggy skirt + hump
  const torso = mesh(new THREE.BoxGeometry(1.0, 0.85, 1.6), fur.body); torso.position.set(0, 1.1, 0.05); body.add(torso);
  const skirt = mesh(new THREE.BoxGeometry(1.12, 0.45, 1.5), fur.shag); skirt.position.set(0, 0.72, 0.05); body.add(skirt);
  const hump = mesh(new THREE.BoxGeometry(0.85, 0.35, 0.7), fur.body); hump.position.set(0, 1.6, -0.35); body.add(hump);

  // legs (pivot at top)
  const legs = [];
  for (const [x, z] of [[-0.32, -0.55], [0.32, -0.55], [-0.32, 0.6], [0.32, 0.6]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, 0.75, z);
    const leg = mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.72, 6), fur.shag); leg.position.y = -0.36; pivot.add(leg);
    const hoof = mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.1, 6), '#222'); hoof.position.y = -0.7; pivot.add(hoof);
    body.add(pivot); legs.push(pivot);
  }

  // head (pivot at neck for pitch)
  const head = new THREE.Group(); head.position.set(0, 1.3, -0.8); body.add(head);
  const skull = mesh(new THREE.BoxGeometry(0.55, 0.55, 0.6), fur.body); skull.position.set(0, 0.05, -0.2); head.add(skull);
  const fringe = mesh(new THREE.BoxGeometry(0.6, 0.22, 0.3), fur.shag); fringe.position.set(0, 0.28, -0.3); head.add(fringe);
  const snout = mesh(new THREE.BoxGeometry(0.42, 0.3, 0.25), '#3a2a22'); snout.position.set(0, -0.1, -0.58); head.add(snout);
  for (const s of [-1, 1]) {
    const eye = mesh(new THREE.SphereGeometry(0.055, 6, 6), '#111'); eye.position.set(s * 0.2, 0.12, -0.5); head.add(eye);
    const shine = mesh(new THREE.SphereGeometry(0.02, 4, 4), '#fff'); shine.position.set(s * 0.2 + 0.02, 0.14, -0.55); head.add(shine);
    // curved horn: outward then up
    const h1 = mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.32, 6), '#efe6cf');
    h1.rotation.z = s * -Math.PI / 2; h1.position.set(s * 0.42, 0.2, -0.2); head.add(h1);
    const h2 = mesh(new THREE.ConeGeometry(0.07, 0.35, 6), '#efe6cf');
    h2.position.set(s * 0.58, 0.38, -0.2); h2.rotation.z = s * -0.35; head.add(h2);
    const ear = mesh(new THREE.BoxGeometry(0.18, 0.08, 0.12), fur.shag); ear.position.set(s * 0.33, 0.02, -0.05); head.add(ear);
  }

  // tail
  const tail = new THREE.Group(); tail.position.set(0, 1.3, 0.85); body.add(tail);
  const tl = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 5), fur.shag); tl.rotation.x = 0.5; tl.position.set(0, -0.2, 0.1); tail.add(tl);
  const tuft = mesh(new THREE.SphereGeometry(0.14, 6, 5), fur.shag); tuft.position.set(0, -0.45, 0.22); tail.add(tuft);

  addHat(head, look.hat);
  addAcc(body, head, look.acc);

  // third-person weapon holder at the mouth/right side
  const holder = new THREE.Group(); holder.position.set(0.32, -0.15, -0.55); head.add(holder);

  g.userData = { legs, head, body, tail, holder, walk: 0, weaponKind: null };
  return g;
}

function addHat(head, hat) {
  const top = new THREE.Group(); top.position.set(0, 0.34, -0.22); head.add(top);
  switch (hat) {
    case 'laya': {
      const c = mesh(new THREE.ConeGeometry(0.42, 0.32, 12), '#d8b56a'); c.position.y = 0.12; top.add(c);
      const sp = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 4), '#8a6a2a'); sp.position.y = 0.38; top.add(sp);
      const bead = mesh(new THREE.SphereGeometry(0.04, 6, 6), '#2f6fbf'); bead.position.y = 0.54; top.add(bead);
      break;
    }
    case 'cowboy': {
      const b = mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 14), '#8b5a2b'); b.position.y = 0.02; top.add(b);
      const c = mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.3, 10), '#8b5a2b'); c.position.y = 0.18; top.add(c);
      const band = mesh(new THREE.CylinderGeometry(0.275, 0.275, 0.06, 10), '#3b2414'); band.position.y = 0.07; top.add(band);
      break;
    }
    case 'crown': {
      const gold = { metalness: 0.7, roughness: 0.3 };
      const r = mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.16, 10, 1, true), '#f2c12e', gold); r.material.side = THREE.DoubleSide; r.position.y = 0.08; top.add(r);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const p = mesh(new THREE.ConeGeometry(0.06, 0.16, 4), '#f2c12e', gold); p.position.set(Math.cos(a) * 0.25, 0.24, Math.sin(a) * 0.25); top.add(p);
      }
      const gem = mesh(new THREE.SphereGeometry(0.05, 6, 6), '#d62839'); gem.position.set(0, 0.08, -0.27); top.add(gem);
      break;
    }
    case 'wizard': {
      const b = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 14), '#3d2a8a'); top.add(b);
      const c = mesh(new THREE.ConeGeometry(0.25, 0.75, 10), '#3d2a8a'); c.position.y = 0.4; c.rotation.z = 0.15; top.add(c);
      const st = mesh(new THREE.OctahedronGeometry(0.06), '#ffd84a', { emissive: '#aa8800' }); st.position.set(0.1, 0.35, -0.2); top.add(st);
      break;
    }
    case 'party': {
      const c = mesh(new THREE.ConeGeometry(0.18, 0.5, 10), '#ff5fa2'); c.position.y = 0.25; top.add(c);
      const pom = mesh(new THREE.SphereGeometry(0.07, 6, 6), '#ffe14d'); pom.position.y = 0.52; top.add(pom);
      for (let i = 0; i < 3; i++) { const d = mesh(new THREE.TorusGeometry(0.16 - i * 0.05, 0.015, 4, 12), '#4dd0ff'); d.rotation.x = Math.PI / 2; d.position.y = 0.08 + i * 0.14; top.add(d); }
      break;
    }
    case 'beanie': {
      const c = mesh(new THREE.SphereGeometry(0.3, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#2a9d8f'); top.add(c);
      const rim = mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.08, 12), '#e9c46a'); rim.position.y = 0.02; top.add(rim);
      const pom = mesh(new THREE.SphereGeometry(0.09, 6, 6), '#e76f51'); pom.position.y = 0.32; top.add(pom);
      break;
    }
    case 'tophat': {
      const b = mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.04, 14), '#151515'); top.add(b);
      const c = mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.45, 12), '#151515'); c.position.y = 0.24; top.add(c);
      const band = mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.07, 12), '#b3202a'); band.position.y = 0.07; top.add(band);
      break;
    }
    case 'viking': {
      const metal = { metalness: 0.6, roughness: 0.4 };
      const c = mesh(new THREE.SphereGeometry(0.31, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#9aa3ab', metal); top.add(c);
      const rim = mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.07, 12), '#7a5a2a'); rim.position.y = 0.02; top.add(rim);
      for (const s of [-1, 1]) { const h = mesh(new THREE.ConeGeometry(0.06, 0.32, 6), '#fff6e0'); h.position.set(s * 0.32, 0.18, 0); h.rotation.z = -s * 0.6; top.add(h); }
      break;
    }
  }
}

function addAcc(body, head, acc) {
  switch (acc) {
    case 'bell': {
      const strap = mesh(new THREE.TorusGeometry(0.34, 0.04, 5, 14), '#b3202a'); strap.position.set(0, 1.15, -0.75); strap.rotation.x = 0.4; body.add(strap);
      const bell = mesh(new THREE.CylinderGeometry(0.07, 0.13, 0.2, 8), '#d9a62e', { metalness: 0.7, roughness: 0.3 }); bell.position.set(0, 0.8, -0.95); body.add(bell);
      break;
    }
    case 'scarf': {
      const s = mesh(new THREE.TorusGeometry(0.36, 0.08, 6, 14), '#d62828'); s.position.set(0, 1.25, -0.72); s.rotation.x = 0.3; body.add(s);
      const tail = mesh(new THREE.BoxGeometry(0.14, 0.45, 0.05), '#d62828'); tail.position.set(0.2, 1.0, -1.0); tail.rotation.z = 0.2; body.add(tail);
      break;
    }
    case 'shades': {
      for (const s of [-1, 1]) { const l = mesh(new THREE.BoxGeometry(0.17, 0.1, 0.03), '#0a0a0a', { metalness: 0.5, roughness: 0.2 }); l.position.set(s * 0.15, 0.12, -0.53); head.add(l); }
      const br = mesh(new THREE.BoxGeometry(0.5, 0.025, 0.03), '#0a0a0a'); br.position.set(0, 0.15, -0.53); head.add(br);
      break;
    }
    case 'cape': {
      const c = mesh(new THREE.BoxGeometry(1.06, 0.05, 1.3), '#c1121f'); c.position.set(0, 1.55, 0.25); c.rotation.x = -0.12; body.add(c);
      const c2 = mesh(new THREE.BoxGeometry(1.06, 0.6, 0.05), '#c1121f'); c2.position.set(0, 1.25, 0.92); c2.rotation.x = 0.25; body.add(c2);
      break;
    }
    case 'saddle': {
      const s = mesh(new THREE.BoxGeometry(1.08, 0.06, 0.8), '#1d4e89'); s.position.set(0, 1.54, 0.2); body.add(s);
      for (const x of [-1, 1]) { const side = mesh(new THREE.BoxGeometry(0.05, 0.5, 0.8), '#1d4e89'); side.position.set(x * 0.54, 1.3, 0.2); body.add(side);
        const trim = mesh(new THREE.BoxGeometry(0.06, 0.08, 0.82), '#f2c318'); trim.position.set(x * 0.55, 1.07, 0.2); body.add(trim); }
      break;
    }
  }
}

// Animate a yak: speed (m/s), dt, pitch (for head tilt)
export function animateYak(yak, speed, dt, pitch = 0) {
  const u = yak.userData;
  u.walk += dt * Math.min(speed, 12) * 1.6;
  const amp = Math.min(speed / 8, 1) * 0.7;
  u.legs[0].rotation.x = Math.sin(u.walk) * amp;
  u.legs[3].rotation.x = Math.sin(u.walk) * amp;
  u.legs[1].rotation.x = -Math.sin(u.walk) * amp;
  u.legs[2].rotation.x = -Math.sin(u.walk) * amp;
  u.body.position.y = Math.abs(Math.sin(u.walk)) * 0.06 * amp;
  u.head.rotation.x = pitch * 0.5;
  u.tail.rotation.x = Math.sin(performance.now() / 300) * 0.25;
}
