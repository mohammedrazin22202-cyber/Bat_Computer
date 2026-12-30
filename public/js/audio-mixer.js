// 4-Channel Procedural Web Audio Ambience Mixer (zero external audio files!).
// Channels: Gotham Rain, Distant Thunder, Batcave Server Hum, Deep Brown Noise.

export class AmbienceMixer {
  constructor() {
    this.ctx = null;
    this.levels = { rain: 0.45, thunder: 0.25, hum: 0.2, brown: 0.15 };
    this.nodes = {};
    this.active = false;
    this.thunderTimer = null;
  }

  _ensureCtx() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    return this.ctx;
  }

  _makeNoiseBuffer(ctx, kind = 'white', seconds = 3) {
    const len = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      } else {
        data[i] = white * 0.6;
      }
    }
    return buf;
  }

  start() {
    const ctx = this._ensureCtx();
    if (!ctx || this.active) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    // 1. Rain (bandpass white noise)
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = this._makeNoiseBuffer(ctx, 'white', 4);
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass'; rainFilter.frequency.value = 1100; rainFilter.Q.value = 0.55;
    const rainGain = ctx.createGain();
    rainGain.gain.value = this.levels.rain * 0.22;
    rainSrc.connect(rainFilter).connect(rainGain).connect(ctx.destination);
    rainSrc.start();

    // 2. Brown Noise
    const brSrc = ctx.createBufferSource();
    brSrc.buffer = this._makeNoiseBuffer(ctx, 'brown', 4);
    brSrc.loop = true;
    const brGain = ctx.createGain();
    brGain.gain.value = this.levels.brown * 0.26;
    brSrc.connect(brGain).connect(ctx.destination);
    brSrc.start();

    // 3. Server Hum (dual detuned low oscillators)
    const hum1 = ctx.createOscillator(); hum1.type = 'sine'; hum1.frequency.value = 58;
    const hum2 = ctx.createOscillator(); hum2.type = 'triangle'; hum2.frequency.value = 116.5;
    const humFilter = ctx.createBiquadFilter(); humFilter.type = 'lowpass'; humFilter.frequency.value = 180;
    const humGain = ctx.createGain(); humGain.gain.value = this.levels.hum * 0.08;
    hum1.connect(humFilter); hum2.connect(humFilter); humFilter.connect(humGain).connect(ctx.destination);
    hum1.start(); hum2.start();

    this.nodes = { rainSrc, brSrc, hum1, hum2, rainGain, brGain, humGain };
    this.active = true;

    // 4. Occasional distant thunder rumble
    const scheduleThunder = () => {
      if (!this.active) return;
      this.thunderTimer = setTimeout(() => {
        if (this.active && this.levels.thunder > 0.02) this.triggerThunder();
        scheduleThunder();
      }, 9000 + Math.random() * 14000);
    };
    scheduleThunder();
  }

  triggerThunder() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const src = ctx.createBufferSource();
    src.buffer = this._makeNoiseBuffer(ctx, 'brown', 3.5);
    const flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = 140;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    const amp = this.levels.thunder * 0.45;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.35);
    g.gain.exponentialRampToValueAtTime(0.001, now + 3.4);
    src.connect(flt).connect(g).connect(ctx.destination);
    src.start(now); src.stop(now + 3.5);
  }

  setChannel(ch, value) {
    const v = Math.max(0, Math.min(1, Number(value)));
    this.levels[ch] = v;
    if (!this.active || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (ch === 'rain' && this.nodes.rainGain) this.nodes.rainGain.gain.setTargetAtTime(v * 0.22, t, 0.08);
    if (ch === 'brown' && this.nodes.brGain) this.nodes.brGain.gain.setTargetAtTime(v * 0.26, t, 0.08);
    if (ch === 'hum' && this.nodes.humGain) this.nodes.humGain.gain.setTargetAtTime(v * 0.08, t, 0.08);
  }

  stop() {
    this.active = false;
    clearTimeout(this.thunderTimer);
    ['rainSrc', 'brSrc', 'hum1', 'hum2'].forEach((k) => {
      try { this.nodes[k]?.stop(); } catch {}
    });
    this.nodes = {};
  }

  toggle() {
    if (this.active) this.stop();
    else this.start();
    return this.active;
  }
}
