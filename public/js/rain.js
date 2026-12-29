// Zero-dependency Web Audio Batcave Rain & Sub-Ambience Synthesizer
// Plays soft filtered rain + faint deep cave rumble only after user clicks toggle.

export class CaveAudio {
  constructor() {
    this.ctx = null;
    this.gain = null;
    this.active = false;
  }

  toggle() {
    if (this.active) {
      this.stop();
      return false;
    }
    this.start();
    return true;
  }

  start() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const sr = this.ctx.sampleRate;

      // 3-second seamless pink-ish rain noise buffer
      const buf = this.ctx.createBuffer(1, sr * 3, sr);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.08) * 0.45;
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;

      // Bandpass rain hitting tall Batcave glass
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1150;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 260;

      // Subtle deep concrete Batcave sub-hum
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.value = 54;
      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.028;

      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0.0001;

      noise.connect(hp);
      hp.connect(lp);
      lp.connect(this.gain);
      sub.connect(subGain);
      subGain.connect(this.gain);
      this.gain.connect(this.ctx.destination);

      noise.start();
      sub.start();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.gain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.gain.gain.exponentialRampToValueAtTime(0.28, this.ctx.currentTime + 1.1);
    this.active = true;
  }

  stop() {
    if (!this.ctx || !this.gain) return;
    this.gain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.55);
    this.active = false;
  }

  // Crisp subtle tactical relay sound effects (only when Cave Audio is active)
  tick() {
    if (!this.active || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(68, t + 0.045);
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    osc.connect(g); g.connect(this.ctx.destination);
    osc.start(t); osc.stop(t + 0.06);
  }

  confirm() {
    if (!this.active || !this.ctx) return;
    const t = this.ctx.currentTime;
    [110, 165, 220].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.05);
      g.gain.setValueAtTime(0.05, t + i * 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.05 + 0.35);
      osc.connect(g); g.connect(this.ctx.destination);
      osc.start(t + i * 0.05); osc.stop(t + i * 0.05 + 0.38);
    });
  }

  // Standalone focus-complete chime (works even when rain ambience is muted)
  focusComplete() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx || new AC();
      if (ctx.state === 'suspended') ctx.resume();
      const t = ctx.currentTime;
      [220, 277.18, 329.63].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t + i * 0.14);
        g.gain.setValueAtTime(0.07, t + i * 0.14);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.14 + 0.65);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(t + i * 0.14); osc.stop(t + i * 0.14 + 0.7);
      });
    } catch (_) {}
  }
}
