// sound.js — tiny synthesized sound effects (no audio files needed)
let ctx = null, master, engineOsc, engineGain, alarmOsc, alarmGain, rainNode;
export function initSound() {
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  } catch (e) { ctx = null; }
}
function noise(dur, filterFreq = 2000, vol = 0.4, type = 'lowpass') {
  if (!ctx) return;
  const len = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = filterFreq;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(master); src.start();
}
function tone(freq, dur, type = 'sine', vol = 0.2, slide = 0) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), ctx.currentTime + dur);
  g.gain.setValueAtTime(vol, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g); g.connect(master); o.start(); o.stop(ctx.currentTime + dur);
}
let lastThud = 0;
export const sfx = {
  thud(v = 5) { if (!ctx || ctx.currentTime - lastThud < 0.05) return; lastThud = ctx.currentTime; noise(0.12, 300 + v * 40, Math.min(0.5, v * 0.05)); },
  glass() { noise(0.5, 6000, 0.45, 'highpass'); for (let i = 0; i < 5; i++) setTimeout(() => tone(2500 + Math.random() * 2500, 0.12, 'triangle', 0.06), i * 40); },
  pick() { tone(520, 0.08, 'square', 0.06, 200); },
  drop() { tone(300, 0.1, 'square', 0.05, -120); },
  coin() { tone(880, 0.08, 'square', 0.07); setTimeout(() => tone(1320, 0.15, 'square', 0.07), 70); },
  door() { noise(0.25, 500, 0.2); tone(140, 0.2, 'sawtooth', 0.04, -40); },
  click() { tone(1200, 0.03, 'square', 0.05); },
  whoosh() { noise(0.25, 900, 0.15, 'bandpass'); },
  fall() { tone(500, 0.35, 'triangle', 0.12, -380); noise(0.2, 400, 0.4); },
  scream() { tone(900, 0.5, 'sawtooth', 0.05, 300); },
  horn() { tone(380, 0.35, 'square', 0.07); tone(470, 0.35, 'square', 0.05); },
  engine(on, speed = 0) {
    if (!ctx) return;
    if (on && !engineOsc) {
      engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth';
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
      engineGain = ctx.createGain(); engineGain.gain.value = 0.05;
      engineOsc.connect(f); f.connect(engineGain); engineGain.connect(master); engineOsc.start();
    }
    if (!on && engineOsc) { engineOsc.stop(); engineOsc = null; return; }
    if (engineOsc) engineOsc.frequency.value = 45 + Math.abs(speed) * 6;
  },
  alarm(on) {
    if (!ctx) return;
    if (on && !alarmOsc) {
      alarmOsc = ctx.createOscillator(); alarmOsc.type = 'square';
      const lfo = ctx.createOscillator(); lfo.frequency.value = 2; const lg = ctx.createGain(); lg.gain.value = 250;
      lfo.connect(lg); lg.connect(alarmOsc.frequency); alarmOsc.frequency.value = 900; lfo.start();
      alarmGain = ctx.createGain(); alarmGain.gain.value = 0.04; alarmOsc.connect(alarmGain); alarmGain.connect(master); alarmOsc.start();
      alarmOsc._lfo = lfo;
    } else if (!on && alarmOsc) { alarmOsc.stop(); alarmOsc._lfo.stop(); alarmOsc = null; }
  },
  setAlarmVolume(v) { if (alarmGain) alarmGain.gain.value = v; },
};
