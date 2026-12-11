// Tiny synthesized sound effects (no audio files needed).
let ctx = null, master = null;
export let muted = false;

export function unlock() {
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    } catch { return; }
  }
  if (ctx.state === 'suspended') ctx.resume();
}
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; return muted; }

function noise(dur) {
  const b = ctx.createBuffer(1, Math.max(1, ctx.sampleRate * dur), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(); s.buffer = b; return s;
}

function env(node, t, a, peak, dur) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  node.connect(g); return g;
}

// vol: 0..1 (distance falloff applied by caller)
function whoosh(freq, dur, vol, q = 1) {
  if (!ctx || muted || vol < 0.02) return;
  const t = ctx.currentTime, n = noise(dur);
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(freq * 0.4, t + dur); f.Q.value = q;
  n.connect(f); env(f, t, 0.01, vol, dur).connect(master); n.start(t); n.stop(t + dur);
}
function tone(type, f0, f1, dur, vol) {
  if (!ctx || muted || vol < 0.02) return;
  const t = ctx.currentTime, o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(o, t, 0.01, vol, dur).connect(master); o.start(t); o.stop(t + dur);
}

export const sfx = {
  fire(kind, vol = 1) {
    switch (kind) {
      case 'knife': whoosh(2500, 0.18, 0.5 * vol, 2); break;
      case 'bow': tone('triangle', 300, 120, 0.12, 0.35 * vol); whoosh(1800, 0.25, 0.4 * vol); break;
      case 'spear': whoosh(700, 0.35, 0.6 * vol); break;
      case 'khuru': whoosh(3000, 0.15, 0.35 * vol, 3); break;
      case 'sling': tone('square', 500, 200, 0.05, 0.15 * vol); whoosh(2200, 0.1, 0.25 * vol); break;
      case 'hail': whoosh(4000, 0.3, 0.6 * vol, 0.7); tone('sine', 900, 1800, 0.15, 0.15 * vol); break;
      case 'chili': whoosh(900, 0.3, 0.35 * vol); break;
    }
  },
  boom(vol = 1) {
    if (!ctx || muted || vol < 0.02) return;
    const t = ctx.currentTime, n = noise(1.2);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(1200, t); f.frequency.exponentialRampToValueAtTime(80, t + 1);
    n.connect(f); env(f, t, 0.005, 1.0 * vol, 1.1).connect(master); n.start(t); n.stop(t + 1.2);
    tone('sine', 120, 30, 0.6, 0.8 * vol);
  },
  hit() { tone('square', 1400, 1100, 0.06, 0.18); },
  headshot() { tone('square', 1800, 2400, 0.09, 0.22); },
  hurt() { tone('sawtooth', 220, 110, 0.18, 0.25); },
  thud(vol = 1) { tone('sine', 180, 60, 0.12, 0.3 * vol); },
  moo(vol = 1) { // yak grunt on death
    if (!ctx || muted) return;
    const t = ctx.currentTime, o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(160, t); o.frequency.linearRampToValueAtTime(110, t + 0.5); o.frequency.linearRampToValueAtTime(70, t + 0.9);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
    o.connect(f); env(f, t, 0.05, 0.35 * vol, 0.95).connect(master); o.start(t); o.stop(t + 1);
  },
  reload() { tone('triangle', 400, 600, 0.08, 0.15); },
  jump() { whoosh(500, 0.12, 0.12); },
  click() { tone('sine', 800, 800, 0.04, 0.1); },
};
