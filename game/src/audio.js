// Ashen Banner Tactics — tiny WebAudio synth: no audio files, everything is oscillators.
let ctx = null;
let muted = false;

export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }

function ac() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const a = ac(); if (!a) return;
  const t0 = a.currentTime + delay;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(a.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

function noise(dur, vol = 0.1, delay = 0) {
  if (muted) return;
  const a = ac(); if (!a) return;
  const t0 = a.currentTime + delay;
  const buf = a.createBuffer(1, a.sampleRate * dur, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = a.createBufferSource(); src.buffer = buf;
  const gain = a.createGain(); gain.gain.value = vol;
  const filter = a.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 900;
  src.connect(filter).connect(gain).connect(a.destination);
  src.start(t0);
}

export const sfx = {
  select() { tone(660, 0.07, 'triangle', 0.06); },
  move() { tone(220, 0.12, 'sine', 0.05, 330); },
  swing() { noise(0.12, 0.07); tone(480, 0.1, 'sawtooth', 0.03, 160); },
  hit() { noise(0.16, 0.14); tone(140, 0.18, 'square', 0.08, 70); },
  crit() { noise(0.22, 0.18); tone(880, 0.2, 'square', 0.07, 220); tone(1320, 0.16, 'triangle', 0.06, null, 0.04); },
  miss() { tone(900, 0.14, 'sine', 0.05, 1400); },
  bow() { tone(1100, 0.16, 'triangle', 0.06, 500); },
  fire() { noise(0.45, 0.16); tone(90, 0.45, 'sawtooth', 0.09, 45); },
  frost() { tone(1560, 0.3, 'sine', 0.07, 780); tone(2090, 0.24, 'sine', 0.05, 1040, 0.06); },
  heal() { [523, 659, 784].forEach((f, i) => tone(f, 0.22, 'sine', 0.07, null, i * 0.09)); },
  shield() { tone(392, 0.25, 'triangle', 0.08); tone(587, 0.3, 'triangle', 0.06, null, 0.08); },
  poison() { tone(300, 0.3, 'sawtooth', 0.05, 120); },
  death() { tone(220, 0.5, 'triangle', 0.1, 55); noise(0.3, 0.08, 0.05); },
  levelup() { [440, 554, 659, 880].forEach((f, i) => tone(f, 0.26, 'triangle', 0.09, null, i * 0.1)); },
  chest() { [784, 988, 1175].forEach((f, i) => tone(f, 0.18, 'square', 0.05, null, i * 0.08)); },
  victory() { [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.4, 'triangle', 0.1, null, i * 0.14)); },
  defeat() { [392, 370, 349, 262].forEach((f, i) => tone(f, 0.45, 'triangle', 0.09, null, i * 0.18)); },
  turn() { tone(523, 0.09, 'triangle', 0.05); tone(784, 0.12, 'triangle', 0.05, null, 0.08); },
};
