// SWER Football — Web Audio bilan yaratilgan ovozlar (tashqi fayl kerak emas)
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.unlocked = false;
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.75;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this._makeNoiseBuffer(2.2);
      this.unlocked = true;
      this._startAmbience();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch (_) {
      this.ctx = null;
    }
  }

  setMuted(muted) {
    this.muted = !!muted;
    try {
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.75, this.ctx.currentTime, 0.03);
      }
    } catch (_) { /* ovoz xatosi o'yinni buzmaydi */ }
  }

  _makeNoiseBuffer(seconds) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  _tone({ freq = 440, endFreq = null, type = 'sine', dur = 0.15, gain = 0.25, delay = 0, attack = 0.006 }) {
    if (!this.ctx || this.muted) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq != null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch (_) { /* jim */ }
  }

  _noise({ dur = 0.15, gain = 0.2, filter = 'lowpass', freq = 800, endFreq = null, q = 0.8, delay = 0, attack = 0.008, curve = 'exp' }) {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = filter;
      f.Q.value = q;
      f.frequency.setValueAtTime(freq, t0);
      if (endFreq != null) f.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t0 + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      if (curve === 'exp') {
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      } else {
        g.gain.linearRampToValueAtTime(gain, t0 + attack);
        g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
      }
      src.connect(f).connect(g).connect(this.master);
      src.start(t0);
      src.stop(t0 + dur + 0.05);
    } catch (_) { /* jim */ }
  }

  _startAmbience() {
    // Doimiy past stadion shovqini
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 420;
      f.Q.value = 0.6;
      const g = this.ctx.createGain();
      g.gain.value = 0.018;
      src.connect(f).connect(g).connect(this.master);
      src.start();
      this._ambienceGain = g;
    } catch (_) { /* jim */ }
  }

  _crowdSwell(peak = 0.32, dur = 2.4, delay = 0) {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(650, t0);
      f.frequency.linearRampToValueAtTime(1500, t0 + dur * 0.35);
      f.frequency.linearRampToValueAtTime(700, t0 + dur);
      f.Q.value = 0.45;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.22);
      g.gain.linearRampToValueAtTime(peak * 0.75, t0 + dur * 0.6);
      g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f).connect(g).connect(this.master);
      src.start(t0);
      src.stop(t0 + dur + 0.1);
    } catch (_) { /* jim */ }
  }

  ui() {
    this._tone({ freq: 660, endFreq: 880, type: 'sine', dur: 0.07, gain: 0.12 });
  }

  pass() {
    this._tone({ freq: 250, endFreq: 130, type: 'sine', dur: 0.07, gain: 0.26 });
    this._noise({ dur: 0.05, gain: 0.1, filter: 'bandpass', freq: 1600, q: 1.2 });
  }

  kick(power = 0.8) {
    const p = Math.max(0.3, Math.min(1, power));
    this._tone({ freq: 190 + p * 40, endFreq: 48, type: 'sine', dur: 0.14, gain: 0.45 + p * 0.25 });
    this._tone({ freq: 420, endFreq: 100, type: 'triangle', dur: 0.08, gain: 0.18 });
    this._noise({ dur: 0.1, gain: 0.28, filter: 'lowpass', freq: 1800, endFreq: 300, q: 0.7 });
  }

  tackle() {
    this._noise({ dur: 0.16, gain: 0.32, filter: 'lowpass', freq: 520, endFreq: 160, q: 0.6 });
    this._tone({ freq: 110, endFreq: 55, type: 'sine', dur: 0.14, gain: 0.3 });
  }

  slide() {
    this._noise({ dur: 0.28, gain: 0.16, filter: 'bandpass', freq: 1500, endFreq: 500, q: 0.9 });
  }

  save() {
    this._noise({ dur: 0.12, gain: 0.3, filter: 'lowpass', freq: 900, endFreq: 250, q: 0.8 });
    this._tone({ freq: 140, endFreq: 70, type: 'triangle', dur: 0.12, gain: 0.22 });
  }

  post() {
    this._tone({ freq: 1180, endFreq: 900, type: 'triangle', dur: 0.28, gain: 0.34 });
    this._tone({ freq: 1760, endFreq: 1320, type: 'sine', dur: 0.22, gain: 0.2 });
    this._noise({ dur: 0.06, gain: 0.16, filter: 'highpass', freq: 2400, q: 0.7 });
  }

  whistle(kind = 'short') {
    const long = kind === 'long';
    const dur = long ? 0.95 : 0.34;
    const base = 2350;
    // Ikki ohangli hushtak + tebranish
    for (const [mult, gain] of [[1, 0.16], [1.006, 0.12], [1.5, 0.045]]) {
      this._tone({ freq: base * mult, endFreq: base * mult * 0.985, type: 'sine', dur, gain, attack: 0.02 });
    }
    if (long) {
      this._tone({ freq: base, endFreq: base * 1.01, type: 'sine', dur: 0.38, gain: 0.14, delay: 0.42, attack: 0.02 });
    }
    this._noise({ dur: long ? 0.3 : 0.12, gain: 0.045, filter: 'bandpass', freq: 2400, q: 4 });
  }

  goal() {
    // Ko'tarinki akkord + tomoshabinlar hayqirig'i
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      this._tone({ freq: f, type: 'triangle', dur: 0.32, gain: 0.17, delay: i * 0.085 });
      this._tone({ freq: f * 2, type: 'sine', dur: 0.22, gain: 0.06, delay: i * 0.085 });
    });
    this._tone({ freq: 523.25, type: 'sawtooth', dur: 1.2, gain: 0.055, delay: 0.42, attack: 0.05 });
    this._tone({ freq: 659.25, type: 'sawtooth', dur: 1.2, gain: 0.05, delay: 0.42, attack: 0.05 });
    this._tone({ freq: 783.99, type: 'sawtooth', dur: 1.2, gain: 0.05, delay: 0.42, attack: 0.05 });
    this._crowdSwell(0.34, 2.6, 0.05);
    this._noise({ dur: 0.3, gain: 0.3, filter: 'lowpass', freq: 2400, endFreq: 500, q: 0.7 });
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.5];
    notes.forEach((f, i) => this._tone({ freq: f, type: 'triangle', dur: 0.28, gain: 0.18, delay: i * 0.12 }));
    this._crowdSwell(0.3, 2.8, 0.1);
  }

  lose() {
    const notes = [392, 349.23, 329.63, 261.63];
    notes.forEach((f, i) => this._tone({ freq: f, type: 'sine', dur: 0.35, gain: 0.16, delay: i * 0.16 }));
  }
}
