// 音はすべてその場で合成する（音のファイルは使わない）。
import { prefs, onPrefs } from './prefs.js';
let ac = null, master = null, muted = false;
const bus = {};            // 音の種類ごとの音量（足音・怪異・効果音・環境音）
let kind = 'se';           // いま鳴らしている音の種類
const out = () => bus[kind] || master;
const via = (k, f) => (...a) => { const p = kind; kind = k; try { return f(...a); } finally { kind = p; } };
function applyVolume() {
  if (!ac) return;
  master.gain.value = muted ? 0 : 0.8 * prefs.vol;
  bus.step.gain.value = prefs.volStep; bus.kaii.gain.value = prefs.volKaii; bus.se.gain.value = prefs.volSe; bus.amb.gain.value = prefs.volAmb;
}

export function initSound() {
  if (ac) { ac.resume?.(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ac.createGain(); master.connect(ac.destination);
  for (const k of ['step', 'kaii', 'se', 'amb']) { bus[k] = ac.createGain(); bus[k].connect(master); }
  onPrefs(applyVolume);
  // 低いうなり（遠くの空調のような音）
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
  const drone = ac.createGain(); drone.gain.value = 0.05; lp.connect(drone); drone.connect(bus.amb);
  for (const f of [49, 51.3, 98.4]) { const o = ac.createOscillator(); o.frequency.value = f; o.connect(lp); o.start(); }
  // 風の音（ゆっくり強弱）
  const n = noise(4, true), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 400; bp.Q.value = 0.6;
  const wg = ac.createGain(); wg.gain.value = 0.015;
  const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 0.012;
  lfo.connect(lg); lg.connect(wg.gain); lfo.start();
  n.connect(bp); bp.connect(wg); wg.connect(bus.amb); n.start();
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
  let tail = g;
  if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); tail = p; }
  s.connect(f); f.connect(g); tail.connect(out()); s.start(t); s.stop(t + dur + 0.05);
}

let foot = 0;
function _step(running) {
  foot ^= 1;
  burst({ dur: running ? 0.09 : 0.11, freq: 260 + Math.random() * 80, q: 1.2, vol: running ? 0.2 : 0.12, pan: foot ? 0.15 : -0.15 });
  burst({ dur: 0.05, freq: 1800, q: 2, vol: 0.03, pan: foot ? 0.15 : -0.15 }); // 床のきしみ
}
export function door(open) { burst({ dur: 0.45, freq: open ? 700 : 900, slide: open ? 400 : -300, q: 3, vol: 0.12 }); burst({ dur: 0.08, freq: 300, vol: 0.2, delay: 0.42 }); }
export function locked() { for (let i = 0; i < 3; i++) burst({ dur: 0.05, freq: 1200, q: 6, vol: 0.12, delay: i * 0.09 }); }
export function click() { burst({ dur: 0.03, freq: 2500, q: 4, vol: 0.12 }); }
// 遠くで何かが鳴る（時々）
function _distant() {
  if (!ac) return;
  const pan = Math.random() * 2 - 1, k = Math.floor(Math.random() * 3);
  if (k === 0) for (let i = 0; i < 4; i++) burst({ dur: 0.1, freq: 220, vol: 0.05, pan, delay: i * 0.55 });   // 足音
  else if (k === 1) burst({ dur: 1.2, freq: 500, slide: 250, q: 8, vol: 0.04, pan });                           // 扉のきしみ
  else burst({ dur: 0.25, freq: 150, vol: 0.08, pan, type: 'lowpass' });                                       // 何かが倒れた
}
export function toggleMute() { muted = !muted; applyVolume(); return muted; }

// 影法師に光が当たったとき（しゅうっと崩れる音）
function _hiss() { burst({ dur: 1.1, freq: 3000, slide: -2200, q: 0.8, vol: 0.09 }); burst({ dur: 0.6, freq: 120, vol: 0.12, type: 'lowpass' }); }
// 触れられたとき
function _sting() {
  if (!ac) return;
  const t = ac.currentTime;
  for (const f of [233, 247, 370, 523]) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = f;
    o.frequency.linearRampToValueAtTime(f * 0.94, t + 1);
    g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    o.connect(g); g.connect(out()); o.start(t); o.stop(t + 1.3);
  }
  burst({ dur: 0.5, freq: 800, q: 0.5, vol: 0.25 });
}
// 心臓の音（近いほど速く大きく）
function _heart(v) { burst({ dur: 0.12, freq: 60, vol: 0.35 * v, type: 'lowpass' }); burst({ dur: 0.12, freq: 55, vol: 0.25 * v, type: 'lowpass', delay: 0.18 }); }
// 囁き（近づいてくるとき）
function _whisper(pan) { burst({ dur: 0.7, freq: 2400 + Math.random() * 800, slide: -600, q: 4, vol: 0.03, pan }); }

export function unlock() { burst({ dur: 0.06, freq: 1600, q: 5, vol: 0.15 }); burst({ dur: 0.12, freq: 700, q: 3, vol: 0.18, delay: 0.12 }); }
export function pickup() {
  if (!ac) return;
  const t = ac.currentTime;
  [880, 1320].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + i * 0.08); g.gain.exponentialRampToValueAtTime(0.08, t + i * 0.08 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.08 + 0.25); o.connect(g); g.connect(out()); o.start(t + i * 0.08); o.stop(t + i * 0.08 + 0.3); });
}

// 倒れたとき
export function fall() { burst({ dur: 0.35, freq: 90, vol: 0.4, type: 'lowpass' }); burst({ dur: 2.5, freq: 300, slide: -220, q: 2, vol: 0.06, delay: 0.3 }); }
// 起き上がったとき
export function rise() { burst({ dur: 0.5, freq: 500, slide: 600, q: 2, vol: 0.06 }); }

// 箱を開けたときの「ガタン」（大きめ）、道具を使う音
export function box() { burst({ dur: 0.3, freq: 110, vol: 0.55, type: 'lowpass' }); burst({ dur: 0.18, freq: 900, q: 2, vol: 0.3, delay: 0.05 }); burst({ dur: 0.5, freq: 260, slide: -120, q: 3, vol: 0.18, delay: 0.12 }); }
export function salt() { burst({ dur: 0.35, freq: 3500, slide: -1800, q: 1.2, vol: 0.22 }); }
export function slash() { burst({ dur: 0.18, freq: 2200, slide: -1700, q: 3, vol: 0.3 }); burst({ dur: 0.1, freq: 700, vol: 0.2, delay: 0.1 }); }
export function ward() { burst({ dur: 0.5, freq: 600, slide: 900, q: 6, vol: 0.18 }); burst({ dur: 0.9, freq: 1500, slide: -800, q: 8, vol: 0.1, delay: 0.1 }); }
// 校内放送のチャイム（少し音がずれている）
export function chime(vol = 1) {
  if (!ac) return;
  const t = ac.currentTime + 0.25;
  burst({ dur: 0.25, freq: 1200, q: 0.8, vol: 0.12 * vol });
  [659, 523, 587, 392].forEach((f, i) => {
    for (const [m, v] of [[1, 0.16], [1.013, 0.08], [2.02, 0.04]]) {
      const o = ac.createOscillator(), g = ac.createGain(), at = t + i * 0.75;
      o.type = 'triangle'; o.frequency.setValueAtTime(f * m, at); o.frequency.linearRampToValueAtTime(f * m * 0.975, at + 1.3);
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v * vol, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 1.3);
      o.connect(g); g.connect(out()); o.start(at); o.stop(at + 1.35);
    }
  });
}
// 扉をコンとたたく音（ボタンごとに少し高さがちがう）
export function knock(i = 0) {
  if (!ac) return;
  burst({ dur: 0.09, freq: 500 + i * 130, q: 2, vol: 0.45 });
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(150 + i * 45, t); o.frequency.exponentialRampToValueAtTime(70 + i * 20, t + 0.16);
  g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  o.connect(g); g.connect(out()); o.start(t); o.stop(t + 0.22);
}
// 鍵係：近くに何かある
export function ping() {
  if (!ac) return;
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(1320, t);
  g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  o.connect(g); g.connect(out()); o.start(t); o.stop(t + 0.4);
}
function _curse() { burst({ dur: 2.2, freq: 140, slide: 60, q: 2, vol: 0.45, type: 'lowpass' }); burst({ dur: 1.6, freq: 1800, slide: -1400, q: 10, vol: 0.12, delay: 0.3 }); }
export function guard() { burst({ dur: 0.4, freq: 2600, slide: -300, q: 12, vol: 0.28 }); burst({ dur: 0.3, freq: 3400, q: 14, vol: 0.2, delay: 0.1 }); }
export function heal() { burst({ dur: 0.5, freq: 700, slide: 700, q: 4, vol: 0.12 }); }
export function creak() { burst({ dur: 0.8, freq: 380, slide: 300, q: 9, vol: 0.12 }); }
// ひとりでに鳴るピアノ（短いふしを1つ）
function _piano(vol = 1) {
  if (!ac) return;
  const notes = [220, 261.6, 329.6, 311.1, 440, 415.3, 329.6, 523.3];
  let at = ac.currentTime;
  for (let i = 0; i < 6; i++) {
    const f = notes[Math.floor(Math.random() * notes.length)];
    for (const [mul, v] of [[1, 0.14], [2, 0.04]]) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(f * mul, at);
      g.gain.setValueAtTime(v * vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + 1.1);
      o.connect(g); g.connect(out()); o.start(at); o.stop(at + 1.2);
    }
    at += 0.3 + Math.random() * 0.2;
  }
}
// 石の足音
function _stone(vol = 1) { burst({ dur: 0.16, freq: 130, vol: 0.5 * vol, type: 'lowpass' }); burst({ dur: 0.06, freq: 900, q: 3, vol: 0.12 * vol, delay: 0.02 }); }
// 金次郎像の叫び声「はあっ！」（声の高さを持つ波を、「あ」の響きの帯に通して作る）
function _shout(vol = 1) {
  if (!ac) return;
  const t = ac.currentTime, comp = ac.createDynamicsCompressor(), g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t + 0.06); g.gain.exponentialRampToValueAtTime(1.6 * vol, t + 0.11);
  g.gain.setValueAtTime(1.6 * vol, t + 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
  g.connect(comp); comp.connect(out());
  for (const [type, mul] of [['sawtooth', 1], ['square', 1.012]]) {
    const o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(190 * mul, t + 0.06); o.frequency.exponentialRampToValueAtTime(330 * mul, t + 0.2); o.frequency.exponentialRampToValueAtTime(150 * mul, t + 0.95);
    for (const [f, q, v] of [[780, 7, 1], [1180, 9, 0.7], [2600, 10, 0.3]]) {
      const bp = ac.createBiquadFilter(), k = ac.createGain(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; k.gain.value = v;
      o.connect(bp); bp.connect(k); k.connect(g);
    }
    o.start(t + 0.05); o.stop(t + 1);
  }
  burst({ dur: 0.12, freq: 1400, q: 0.7, vol: 0.5 * vol });   // 「は」の息
}
export const step = via('step', _step);
export const distant = via('amb', _distant);
export const hiss = via('kaii', _hiss);
export const sting = via('kaii', _sting);
export const heart = via('kaii', _heart);
export const whisper = via('kaii', _whisper);
export const curse = via('kaii', _curse);
export const piano = via('kaii', _piano);
export const stone = via('kaii', _stone);
export const shout = via('kaii', _shout);
