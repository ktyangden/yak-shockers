// Weapon definitions, projectile meshes and first-person viewmodels.
import * as THREE from '../vendor/three.module.js';

// type: 'melee' | 'proj'.  damage per projectile; head = headshot multiplier.
export const WEAPONS = {
  knife:  { key: '1', name: 'Knife',          icon: '🔪', type: 'melee', damage: 55, rate: 0.45, range: 2.7, head: 1 },
  bow:    { key: '2', name: 'Bow & Arrow',    icon: '🏹', type: 'proj', proj: 'arrow', speed: 80, gravity: 9,  damage: 70, rate: 0.8,  mag: 6,  reload: 1.8, spread: 0,     pellets: 1, head: 1.6 },
  spear:  { key: '3', name: 'Spear',          icon: '🔱', type: 'proj', proj: 'spear', speed: 44, gravity: 14, damage: 105, rate: 1.25, mag: 2, reload: 2.2, spread: 0,     pellets: 1, head: 1.3 },
  khuru:  { key: '4', name: 'Khuru Darts',    icon: '🎯', type: 'proj', proj: 'dart',  speed: 62, gravity: 7,  damage: 34, rate: 0.36, mag: 5,  reload: 1.6, spread: 0.008, pellets: 1, head: 1.5 },
  sling:  { key: '5', name: 'Slingshot',      icon: '🪨', type: 'proj', proj: 'stone', speed: 66, gravity: 10, damage: 15, rate: 0.15, mag: 15, reload: 1.7, spread: 0.028, pellets: 1, head: 1.4 },
  hail:   { key: '6', name: 'Hailstone Blaster', icon: '🧊', type: 'proj', proj: 'hail', speed: 58, gravity: 8, damage: 13, rate: 0.95, mag: 4, reload: 2.0, spread: 0.075, pellets: 8, head: 1.2, range: 0.55 },
};
export const WEAPON_ORDER = ['knife', 'bow', 'spear', 'khuru', 'sling', 'hail'];
export const CHILI = { name: 'Chili Bomb', icon: '🌶️', fuse: 2.2, radius: 7.5, damage: 115, perLife: 3, speed: 22 };
export const ICON = { ...Object.fromEntries(Object.entries(WEAPONS).map(([k, v]) => [k, v.icon])), chili: '🌶️' };

const cache = {};
function M(color, extra = {}) {
  const k = color + JSON.stringify(extra);
  return cache[k] || (cache[k] = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.7, ...extra }));
}
function part(geo, color, extra) { return new THREE.Mesh(geo, M(color, extra)); }

// Projectile meshes are built along +Z (tip at +Z) so Object3D.lookAt aims them.
export function makeProjectileMesh(kind) {
  const g = new THREE.Group();
  switch (kind) {
    case 'arrow': {
      const s = part(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 5), '#c9a26b'); s.rotation.x = Math.PI / 2; g.add(s);
      const t = part(new THREE.ConeGeometry(0.05, 0.14, 5), '#777', { metalness: 0.7 }); t.rotation.x = Math.PI / 2; t.position.z = 0.5; g.add(t);
      for (const r of [0, Math.PI / 2]) { const f = part(new THREE.BoxGeometry(0.12, 0.005, 0.18), '#d62828'); f.rotation.z = r; f.position.z = -0.38; g.add(f); }
      break;
    }
    case 'spear': {
      const s = part(new THREE.CylinderGeometry(0.035, 0.035, 2.0, 6), '#8b5a2b'); s.rotation.x = Math.PI / 2; g.add(s);
      const t = part(new THREE.ConeGeometry(0.08, 0.32, 6), '#b8c0c8', { metalness: 0.8, roughness: 0.3 }); t.rotation.x = Math.PI / 2; t.position.z = 1.15; g.add(t);
      const w = part(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 6), '#c62828'); w.rotation.x = Math.PI / 2; w.position.z = 0.9; g.add(w);
      break;
    }
    case 'dart': {
      const s = part(new THREE.CylinderGeometry(0.025, 0.02, 0.35, 6), '#3b6fb6'); s.rotation.x = Math.PI / 2; g.add(s);
      const t = part(new THREE.ConeGeometry(0.02, 0.12, 5), '#888', { metalness: 0.7 }); t.rotation.x = Math.PI / 2; t.position.z = 0.23; g.add(t);
      for (const [r, c] of [[0, '#f2c318'], [Math.PI / 2, '#2e8b3e']]) { const f = part(new THREE.BoxGeometry(0.11, 0.004, 0.12), c); f.rotation.z = r; f.position.z = -0.16; g.add(f); }
      break;
    }
    case 'stone': g.add(part(new THREE.DodecahedronGeometry(0.09), '#8d8d86')); break;
    case 'hail': g.add(part(new THREE.IcosahedronGeometry(0.07), '#d6f1ff', { emissive: '#4c86a8', emissiveIntensity: 0.3 })); break;
    case 'chili': {
      const b = part(new THREE.CapsuleGeometry(0.11, 0.32, 4, 8), '#d4180c', { roughness: 0.3 }); b.rotation.x = Math.PI / 2; g.add(b);
      const tip = part(new THREE.ConeGeometry(0.08, 0.16, 8), '#d4180c'); tip.rotation.x = Math.PI / 2; tip.position.z = 0.3; g.add(tip);
      const stem = part(new THREE.CylinderGeometry(0.03, 0.05, 0.14, 6), '#2e8b3e'); stem.rotation.x = Math.PI / 2; stem.position.z = -0.3; g.add(stem);
      break;
    }
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Third-person (held) weapon — small version on the yak's head
export function makeHeldWeapon(kind) {
  const g = new THREE.Group();
  switch (kind) {
    case 'knife': {
      const b = part(new THREE.BoxGeometry(0.04, 0.06, 0.35), '#cfd6dc', { metalness: 0.8, roughness: 0.25 }); b.position.z = -0.25; g.add(b);
      const h = part(new THREE.BoxGeometry(0.06, 0.08, 0.16), '#5b3b22'); g.add(h);
      break;
    }
    case 'bow': {
      const arc = part(new THREE.TorusGeometry(0.4, 0.025, 5, 16, Math.PI), '#7b4a22'); arc.rotation.z = Math.PI / 2; arc.rotation.y = Math.PI / 2; g.add(arc);
      break;
    }
    case 'spear': {
      const m = makeProjectileMesh('spear'); m.scale.setScalar(0.75); m.position.z = -0.2; g.add(m); break;
    }
    case 'khuru': { const m = makeProjectileMesh('dart'); m.rotation.y = Math.PI; g.add(m); break; }
    case 'sling': { g.add(slingshotShape(0.6)); break; }
    case 'hail': { g.add(hailShape(0.6)); break; }
  }
  return g;
}

function slingshotShape(s = 1) {
  const g = new THREE.Group();
  const wood = '#8b5a2b';
  const h = part(new THREE.CylinderGeometry(0.03 * s, 0.035 * s, 0.25 * s, 6), wood); g.add(h);
  for (const x of [-1, 1]) { const a = part(new THREE.CylinderGeometry(0.025 * s, 0.03 * s, 0.2 * s, 6), wood); a.position.set(x * 0.06 * s, 0.2 * s, 0); a.rotation.z = -x * 0.45; g.add(a); }
  const band = part(new THREE.BoxGeometry(0.2 * s, 0.015 * s, 0.015 * s), '#c0392b'); band.position.y = 0.29 * s; g.add(band);
  g.rotation.x = -Math.PI / 2;
  return g;
}

function hailShape(s = 1) {
  const g = new THREE.Group();
  const barrel = part(new THREE.CylinderGeometry(0.08 * s, 0.12 * s, 0.6 * s, 8), '#5f7f99', { metalness: 0.5 }); barrel.rotation.x = Math.PI / 2; barrel.position.z = -0.25 * s; g.add(barrel);
  const tank = part(new THREE.SphereGeometry(0.13 * s, 8, 6), '#d6f1ff', { emissive: '#4c86a8', emissiveIntensity: 0.4 }); tank.position.set(0, 0.1 * s, 0.05 * s); g.add(tank);
  const grip = part(new THREE.BoxGeometry(0.07 * s, 0.2 * s, 0.1 * s), '#3a2a22'); grip.position.set(0, -0.12 * s, 0.08 * s); g.add(grip);
  return g;
}

// First-person viewmodels. Returns {group, anim(state)}
export function makeViewModel(kind) {
  const g = new THREE.Group();
  const hoof = part(new THREE.CylinderGeometry(0.07, 0.08, 0.3, 6), '#4a2c18');
  switch (kind) {
    case 'knife': {
      const blade = part(new THREE.BoxGeometry(0.03, 0.07, 0.38), '#dfe6ec', { metalness: 0.9, roughness: 0.2 }); blade.position.z = -0.3; g.add(blade);
      const guard = part(new THREE.BoxGeometry(0.12, 0.03, 0.03), '#d9a62e', { metalness: 0.6 }); guard.position.z = -0.1; g.add(guard);
      const handle = part(new THREE.BoxGeometry(0.05, 0.07, 0.18), '#5b3b22'); g.add(handle);
      hoof.rotation.x = Math.PI / 2; hoof.position.set(0, -0.02, 0.2); g.add(hoof);
      g.position.set(0.3, -0.28, -0.5); g.rotation.set(0.1, 0.25, -0.3);
      break;
    }
    case 'bow': {
      // limbs: a semicircle in the YZ plane bulging forward (-Z); string at z = 0
      const arc = part(new THREE.TorusGeometry(0.42, 0.022, 5, 18, Math.PI), '#7b4a22'); arc.rotation.set(0, Math.PI / 2, -Math.PI / 2); g.add(arc);
      const str = part(new THREE.BoxGeometry(0.006, 0.84, 0.006), '#eeeeee'); g.add(str);
      const grip = part(new THREE.BoxGeometry(0.06, 0.14, 0.06), '#3a2a1a'); grip.position.z = -0.42; g.add(grip);
      const ar = makeProjectileMesh('arrow'); ar.rotation.y = Math.PI; ar.position.z = -0.4; g.add(ar);
      g.userData.arrow = ar;
      g.scale.setScalar(0.55);
      g.position.set(0.26, -0.2, -0.62); g.rotation.set(0, 0.06, 0.3);
      break;
    }
    case 'spear': {
      const sp = makeProjectileMesh('spear'); sp.rotation.y = Math.PI; sp.scale.setScalar(0.6); g.add(sp);
      hoof.rotation.x = Math.PI / 2; hoof.position.set(0, -0.05, 0.25); g.add(hoof);
      g.position.set(0.3, -0.24, -0.55); g.rotation.set(0.08, 0.06, 0);
      break;
    }
    case 'khuru': {
      const d = makeProjectileMesh('dart'); d.rotation.y = Math.PI; d.scale.setScalar(1.3); g.add(d);
      hoof.rotation.x = Math.PI / 2; hoof.position.set(0, -0.05, 0.25); g.add(hoof);
      g.position.set(0.25, -0.22, -0.45);
      break;
    }
    case 'sling': {
      const s = slingshotShape(1); g.add(s);
      const st = part(new THREE.DodecahedronGeometry(0.05), '#8d8d86'); st.position.set(0, 0.0, 0.1); g.add(st);
      g.position.set(0.22, -0.22, -0.45);
      break;
    }
    case 'hail': {
      g.add(hailShape(1));
      g.position.set(0.25, -0.25, -0.45);
      break;
    }
    case 'chili': {
      const c = makeProjectileMesh('chili'); c.rotation.set(0.4, Math.PI * 0.8, 0); c.scale.setScalar(0.45); g.add(c);
      g.position.set(0.28, -0.25, -0.45);
      break;
    }
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.renderOrder = 10; } });
  g.userData.base = { p: g.position.clone(), r: g.rotation.clone() };
  return g;
}
