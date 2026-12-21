// 音はすべてその場で合成する（音のファイルは使わない）。
let ac = null, master = null, muted = false;

export function initSound() {
  if (ac) { ac.resume?.(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ac.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ac.destination);
  // 低いうなり（遠くの空調のような音）
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
  const drone = ac.createGain(); drone.gain.value = 0.05; lp.connect(drone); drone.connect(master);
  for (const f of [49, 51.3, 98.4]) { const o = ac.createOscillator(); o.frequency.value = f; o.connect(lp); o.start(); }
  // 風の音（ゆっくり強弱）
  const n = noise(4, true), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 400; bp.Q.value = 0.6;
  const wg = ac.createGain(); wg.gain.value = 0.015;
  const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 0.012;
  lfo.connect(lg); lg.connect(wg.gain); lfo.start();
  n.connect(bp); bp.connect(wg); wg.connect(master); n.start();
}

function noise(sec, loop) {
  const b = ac.createBuffer(1, ac.sampleRate * sec, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ac.createBufferSource(); s.buffer = b; s.loop = !!loop; return s;
}
function burst({ dur = 0.12, freq = 500, q = 1, vol = 0.2, type = 'bandpass', pan = 0, slide = 0, delay = 0 }) {
  if (!ac) return;
  const t = ac.currentTime + delay, s = noise(dur + 0.05), f = ac.createBiquadFilter(), g = ac.createGain();
  f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (slide) f.frequency.linearRampToValueAtTime(freq + slide, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  let out = g;
  if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
  s.connect(f); f.connect(g); out.connect(master); s.start(t); s.stop(t + dur + 0.05);
}

let foot = 0;
export function step(running) {
  foot ^= 1;
  burst({ dur: running ? 0.09 : 0.11, freq: 260 + Math.random() * 80, q: 1.2, vol: running ? 0.2 : 0.12, pan: foot ? 0.15 : -0.15 });
  burst({ dur: 0.05, freq: 1800, q: 2, vol: 0.03, pan: foot ? 0.15 : -0.15 }); // 床のきしみ
}
export function door(open) { burst({ dur: 0.45, freq: open ? 700 : 900, slide: open ? 400 : -300, q: 3, vol: 0.12 }); burst({ dur: 0.08, freq: 300, vol: 0.2, delay: 0.42 }); }
export function locked() { for (let i = 0; i < 3; i++) burst({ dur: 0.05, freq: 1200, q: 6, vol: 0.12, delay: i * 0.09 }); }
export function click() { burst({ dur: 0.03, freq: 2500, q: 4, vol: 0.12 }); }
// 遠くで何かが鳴る（時々）
export function distant() {
  if (!ac) return;
  const pan = Math.random() * 2 - 1, k = Math.floor(Math.random() * 3);
  if (k === 0) for (let i = 0; i < 4; i++) burst({ dur: 0.1, freq: 220, vol: 0.05, pan, delay: i * 0.55 });   // 足音
  else if (k === 1) burst({ dur: 1.2, freq: 500, slide: 250, q: 8, vol: 0.04, pan });                           // 扉のきしみ
  else burst({ dur: 0.25, freq: 150, vol: 0.08, pan, type: 'lowpass' });                                       // 何かが倒れた
}
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.8; return muted; }
