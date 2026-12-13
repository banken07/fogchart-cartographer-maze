// Tiny WebAudio synth: no audio files, everything is oscillator blips.
let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function tone(freq, dur, type = 'sine', gain = 0.08, when = 0) {
  if (muted) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur);
  } catch { /* audio is decoration; never break the game for it */ }
}

export const sfx = {
  step: () => tone(220 + Math.random() * 40, 0.06, 'triangle', 0.03),
  bump: () => tone(110, 0.09, 'square', 0.04),
  key: () => { tone(880, 0.12, 'sine', 0.09); tone(1318, 0.18, 'sine', 0.09, 0.09); },
  gate: () => { tone(196, 0.3, 'sawtooth', 0.05); tone(392, 0.35, 'triangle', 0.08, 0.12); },
  relic: () => tone(1568, 0.14, 'sine', 0.07),
  flask: () => tone(523, 0.16, 'sine', 0.07),
  hurt: () => tone(160, 0.3, 'sawtooth', 0.1),
  danger: () => tone(740, 0.12, 'square', 0.05),
  clear: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, 'triangle', 0.09, i * 0.13)),
  over: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.32, 'triangle', 0.09, i * 0.16)),
};
