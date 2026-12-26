// 纯 WebAudio 程序化音效引擎（无外部音频素材）

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.dry = null;
    this.reverb = null;
    this.reverbGain = null;
    this.noiseBuffer = null;
    this.volume = 0.65;
    this.muted = false;
    this.ambientStarted = false;
    this.lastBotShot = 0;
    this.lastFootstep = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) {
      this.ctx = null;
      return;
    }
    const ctx = this.ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 22;
    comp.ratio.value = 7;
    comp.attack.value = 0.003;
    comp.release.value = 0.18;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    this.dry = ctx.createGain();
    this.dry.gain.value = 1;
    this.dry.connect(this.master);

    // 混响
    const len = Math.floor(ctx.sampleRate * 0.55);
    const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (ch ? 0.85 : 1);
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = impulse;
    this.reverbGain = ctx.createGain();
    this.reverbGain.gain.value = 0.34;
    conv.connect(this.reverbGain);
    this.reverbGain.connect(this.master);
    this.reverb = conv;

    // 白噪声缓冲
    const nLen = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, nLen, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < nLen; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;

    this.startAmbient();
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.02);
  }

  startAmbient() {
    if (!this.ctx || this.ambientStarted) return;
    this.ambientStarted = true;
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.055;
    out.connect(this.master);

    // 风声
    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuffer;
    wind.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    lp.Q.value = 0.6;
    const wg = ctx.createGain();
    wg.gain.value = 0.55;
    wind.connect(lp);
    lp.connect(wg);
    wg.connect(out);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.22;
    lfo.connect(lfoG);
    lfoG.connect(wg.gain);
    wind.start();
    lfo.start();

    // 低频工业嗡鸣
    const hum = ctx.createOscillator();
    hum.type = 'sine';
    hum.frequency.value = 48;
    const hg = ctx.createGain();
    hg.gain.value = 0.06;
    hum.connect(hg);
    hg.connect(out);
    hum.start();

    const hum2 = ctx.createOscillator();
    hum2.type = 'triangle';
    hum2.frequency.value = 96.5;
    const hg2 = ctx.createGain();
    hg2.gain.value = 0.018;
    hum2.connect(hg2);
    hg2.connect(out);
    hum2.start();
  }

  _out(pan = 0) {
    const ctx = this.ctx;
    if (!ctx) return null;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      p.connect(this.dry);
      return p;
    }
    return this.dry;
  }

  _send(node, amount = 0.3) {
    if (!this.ctx || !this.reverb) return;
    const g = this.ctx.createGain();
    g.gain.value = amount;
    node.connect(g);
    g.connect(this.reverb);
  }

  _noise({ dur = 0.12, type = 'bandpass', freq = 800, freqEnd = null, q = 0.8, gain = 0.5, pan = 0, when = 0, send = 0.3, attack = 0.002 }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (freqEnd !== null) f.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    const out = this._out(pan);
    g.connect(out);
    if (send > 0) this._send(g, send);
    src.start(t0, Math.random() * 0.4);
    src.stop(t0 + dur + 0.05);
  }

  _tone({ freq = 200, freqEnd = null, dur = 0.15, type = 'sine', gain = 0.4, pan = 0, when = 0, attack = 0.002, send = 0.2 }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (freqEnd !== null) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    const out = this._out(pan);
    g.connect(out);
    if (send > 0) this._send(g, send);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
  }

  playGun(id = 'rifle', { volume = 1, pan = 0, when = 0 } = {}) {
    if (!this.ctx) return;
    const v = volume;
    const r = 0.94 + Math.random() * 0.12;
    if (id === 'rifle' || id === 'm4a4') {
      // 5.56 步枪：清脆高频 + 中频冲击（M4A4 音调略亮）
      const bright = id === 'm4a4' ? 1.12 : 1.0;
      this._noise({ dur: 0.19, type: 'lowpass', freq: 4200 * r * bright, freqEnd: 420, q: 0.9, gain: 0.72 * v, pan, when, send: 0.55, attack: 0.001 });
      this._noise({ dur: 0.045, type: 'highpass', freq: 2600 * bright, q: 0.7, gain: 0.42 * v, pan, when, send: 0.4 });
      this._tone({ freq: 165 * r, freqEnd: 48, dur: 0.16, type: 'sine', gain: 0.72 * v, pan, when, send: 0.25 });
      this._tone({ freq: 820 * r * bright, freqEnd: 180, dur: 0.05, type: 'triangle', gain: 0.2 * v, pan, when, send: 0.2 });
    } else if (id === 'm4a1') {
      // 消音步枪：短促气流声 + 枪机回弹
      this._noise({ dur: 0.085, type: 'bandpass', freq: 1500 * r, freqEnd: 520, q: 0.9, gain: 0.56 * v, pan, when, send: 0.28, attack: 0.001 });
      this._noise({ dur: 0.035, type: 'highpass', freq: 2400, q: 0.7, gain: 0.2 * v, pan, when, send: 0.2 });
      this._tone({ freq: 210 * r, freqEnd: 68, dur: 0.09, type: 'sine', gain: 0.48 * v, pan, when, send: 0.16 });
      this._tone({ freq: 1250 * r, freqEnd: 900, dur: 0.03, type: 'triangle', gain: 0.07 * v, pan, when, send: 0.08 });
    } else if (id === 'ak47') {
      // 7.62 步枪：厚重低频 + 长尾音
      this._noise({ dur: 0.24, type: 'lowpass', freq: 3000 * r, freqEnd: 260, q: 0.9, gain: 0.86 * v, pan, when, send: 0.62, attack: 0.001 });
      this._noise({ dur: 0.05, type: 'highpass', freq: 1900, q: 0.7, gain: 0.38 * v, pan, when, send: 0.4 });
      this._tone({ freq: 128 * r, freqEnd: 38, dur: 0.22, type: 'sine', gain: 0.92 * v, pan, when, send: 0.3 });
      this._tone({ freq: 560 * r, freqEnd: 130, dur: 0.07, type: 'triangle', gain: 0.24 * v, pan, when, send: 0.25 });
    } else if (id === 'smg') {
      this._noise({ dur: 0.11, type: 'bandpass', freq: 1900 * r, freqEnd: 620, q: 0.9, gain: 0.48 * v, pan, when, send: 0.35, attack: 0.001 });
      this._noise({ dur: 0.032, type: 'highpass', freq: 3200, q: 0.7, gain: 0.26 * v, pan, when, send: 0.3 });
      this._tone({ freq: 220 * r, freqEnd: 72, dur: 0.085, type: 'sine', gain: 0.42 * v, pan, when, send: 0.15 });
    } else if (id === 'mac10') {
      // 机器手枪：尖锐短促的连发“哒哒”声
      this._noise({ dur: 0.075, type: 'bandpass', freq: 2600 * r, freqEnd: 900, q: 1.1, gain: 0.5 * v, pan, when, send: 0.3, attack: 0.001 });
      this._noise({ dur: 0.028, type: 'highpass', freq: 3800, q: 0.7, gain: 0.3 * v, pan, when, send: 0.25 });
      this._tone({ freq: 180 * r, freqEnd: 70, dur: 0.07, type: 'sine', gain: 0.4 * v, pan, when, send: 0.12 });
      this._tone({ freq: 260 * r, freqEnd: 90, dur: 0.05, type: 'square', gain: 0.12 * v, pan, when, send: 0.1 });
    } else if (id === 'mp9') {
      this._noise({ dur: 0.095, type: 'bandpass', freq: 2200 * r, freqEnd: 720, q: 1.0, gain: 0.46 * v, pan, when, send: 0.32, attack: 0.001 });
      this._noise({ dur: 0.03, type: 'highpass', freq: 3400, q: 0.7, gain: 0.24 * v, pan, when, send: 0.26 });
      this._tone({ freq: 240 * r, freqEnd: 82, dur: 0.07, type: 'sine', gain: 0.38 * v, pan, when, send: 0.14 });
    } else if (id === 'pistol') {
      this._noise({ dur: 0.2, type: 'bandpass', freq: 1500 * r, freqEnd: 380, q: 0.7, gain: 0.82 * v, pan, when, send: 0.65, attack: 0.001 });
      this._noise({ dur: 0.04, type: 'highpass', freq: 3600, q: 0.6, gain: 0.5 * v, pan, when, send: 0.4 });
      this._tone({ freq: 190 * r, freqEnd: 50, dur: 0.17, type: 'sine', gain: 0.82 * v, pan, when, send: 0.3 });
    } else if (id === 'usp') {
      // 消音手枪：低沉的“噗”
      this._noise({ dur: 0.1, type: 'bandpass', freq: 1300 * r, freqEnd: 420, q: 0.8, gain: 0.58 * v, pan, when, send: 0.35, attack: 0.001 });
      this._noise({ dur: 0.03, type: 'highpass', freq: 2600, q: 0.6, gain: 0.2 * v, pan, when, send: 0.2 });
      this._tone({ freq: 180 * r, freqEnd: 58, dur: 0.1, type: 'sine', gain: 0.52 * v, pan, when, send: 0.2 });
    } else if (id === 'deagle') {
      // 沙鹰：巨大爆裂声与强混响
      this._noise({ dur: 0.3, type: 'lowpass', freq: 3600 * r, freqEnd: 240, q: 0.8, gain: 0.95 * v, pan, when, send: 0.8, attack: 0.001 });
      this._noise({ dur: 0.06, type: 'highpass', freq: 2800, q: 0.7, gain: 0.55 * v, pan, when, send: 0.5 });
      this._tone({ freq: 110 * r, freqEnd: 34, dur: 0.28, type: 'sine', gain: 1.0 * v, pan, when, send: 0.35 });
      this._tone({ freq: 420 * r, freqEnd: 90, dur: 0.09, type: 'triangle', gain: 0.3 * v, pan, when, send: 0.3 });
    } else if (id === 'awp' || id === 'ssg08' || id === 'g3sg1') {
      // 狙击枪：撕裂空气的尖锐爆音 + 长回响
      const heavy = id === 'awp' ? 1.0 : id === 'ssg08' ? 0.86 : 0.8;
      const tail = id === 'awp' ? 0.38 : 0.3;
      this._noise({ dur: tail, type: 'lowpass', freq: 4600 * r, freqEnd: 200, q: 0.9, gain: 0.92 * v * heavy, pan, when, send: 0.95, attack: 0.001 });
      this._noise({ dur: 0.055, type: 'highpass', freq: 3200, q: 0.8, gain: 0.6 * v * heavy, pan, when, send: 0.6 });
      this._tone({ freq: (id === 'g3sg1' ? 150 : 118) * r, freqEnd: 30, dur: 0.3, type: 'sine', gain: 1.0 * v * heavy, pan, when, send: 0.45 });
      this._tone({ freq: 900 * r, freqEnd: 140, dur: 0.07, type: 'sawtooth', gain: 0.16 * v, pan, when, send: 0.3 });
    } else {
      // 敌方通用枪声
      this._noise({ dur: 0.15, type: 'lowpass', freq: 3000 * r, freqEnd: 480, q: 0.8, gain: 0.6 * v, pan, when, send: 0.55, attack: 0.001 });
      this._tone({ freq: 170 * r, freqEnd: 56, dur: 0.12, type: 'sine', gain: 0.55 * v, pan, when, send: 0.25 });
    }
  }

  playBotGun(dist = 20, pan = 0, id = 'rifle') {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBotShot < 0.025) return;
    this.lastBotShot = now;
    const atten = Math.max(0.08, Math.min(0.62, 22 / (dist + 10)));
    this.playGun(id, { volume: atten, pan: pan * 0.85 });
  }

  playEmpty() {
    if (!this.ctx) return;
    this._noise({ dur: 0.03, type: 'bandpass', freq: 3200, q: 3, gain: 0.3, send: 0.05 });
    this._tone({ freq: 880, freqEnd: 600, dur: 0.035, type: 'square', gain: 0.07, send: 0.05 });
  }

  playReload(stage) {
    if (!this.ctx) return;
    if (stage === 'out') {
      this._noise({ dur: 0.055, type: 'bandpass', freq: 1700, q: 2.2, gain: 0.32, send: 0.1 });
      this._tone({ freq: 300, freqEnd: 180, dur: 0.06, type: 'square', gain: 0.06, send: 0.05 });
    } else if (stage === 'in') {
      this._noise({ dur: 0.06, type: 'bandpass', freq: 900, q: 2.0, gain: 0.4, send: 0.12 });
      this._tone({ freq: 150, freqEnd: 80, dur: 0.07, type: 'sine', gain: 0.32, send: 0.08 });
    } else if (stage === 'rack') {
      this._noise({ dur: 0.05, type: 'bandpass', freq: 2400, q: 2.4, gain: 0.38, send: 0.12, when: 0.0 });
      this._noise({ dur: 0.06, type: 'bandpass', freq: 1300, q: 2.0, gain: 0.4, send: 0.12, when: 0.085 });
      this._tone({ freq: 420, freqEnd: 200, dur: 0.05, type: 'square', gain: 0.06, send: 0.05, when: 0.085 });
    }
  }

  playSwitch() {
    if (!this.ctx) return;
    this._noise({ dur: 0.09, type: 'bandpass', freq: 1100, freqEnd: 1900, q: 1.4, gain: 0.2, send: 0.1 });
    this._noise({ dur: 0.05, type: 'bandpass', freq: 2600, q: 2.5, gain: 0.14, send: 0.06, when: 0.11 });
  }

  playInspect() {
    if (!this.ctx) return;
    this._noise({ dur: 0.06, type: 'bandpass', freq: 1500, q: 2.2, gain: 0.18, send: 0.08, when: 0.12 });
    this._noise({ dur: 0.05, type: 'bandpass', freq: 2400, q: 2.4, gain: 0.16, send: 0.08, when: 0.78 });
    this._tone({ freq: 520, freqEnd: 360, dur: 0.06, type: 'triangle', gain: 0.04, send: 0.08, when: 1.05 });
  }

  playHit(headshot = false, kill = false) {
    if (!this.ctx) return;
    if (headshot) {
      // 爆头：清脆金属"叮"声 + 低频震感
      this._tone({ freq: 2350, freqEnd: 2100, dur: 0.22, type: 'sine', gain: 0.32, send: 0.25, attack: 0.001 });
      this._tone({ freq: 3520, freqEnd: 3100, dur: 0.16, type: 'triangle', gain: 0.16, send: 0.2, attack: 0.001 });
      this._noise({ dur: 0.05, type: 'bandpass', freq: 4200, q: 3, gain: 0.26, send: 0.1 });
      this._tone({ freq: 120, freqEnd: 55, dur: 0.14, type: 'sine', gain: 0.32, send: 0.05 });
    } else {
      this._tone({ freq: 1250, freqEnd: 880, dur: 0.055, type: 'triangle', gain: 0.22, send: 0.08, attack: 0.001 });
      this._noise({ dur: 0.035, type: 'bandpass', freq: 2100, q: 2.4, gain: 0.2, send: 0.05 });
    }
    if (kill) {
      this._tone({ freq: 640, freqEnd: 940, dur: 0.12, type: 'triangle', gain: 0.2, send: 0.12, when: 0.045 });
      this._tone({ freq: 980, freqEnd: 1280, dur: 0.12, type: 'sine', gain: 0.16, send: 0.12, when: 0.11 });
    }
  }

  playKillConfirm() {
    if (!this.ctx) return;
    this._tone({ freq: 520, freqEnd: 700, dur: 0.09, type: 'triangle', gain: 0.16, send: 0.1 });
    this._tone({ freq: 780, freqEnd: 1040, dur: 0.14, type: 'sine', gain: 0.14, send: 0.12, when: 0.08 });
  }

  playHurt(headshot = false) {
    if (!this.ctx) return;
    this._noise({ dur: 0.12, type: 'lowpass', freq: 420, q: 0.8, gain: 0.55, send: 0.08 });
    this._tone({ freq: 96, freqEnd: 48, dur: 0.18, type: 'sine', gain: 0.45, send: 0.05 });
    if (headshot) this._tone({ freq: 1800, freqEnd: 900, dur: 0.16, type: 'triangle', gain: 0.18, send: 0.15 });
  }

  playKnifeSwing() {
    if (!this.ctx) return;
    this._noise({ dur: 0.16, type: 'bandpass', freq: 500, freqEnd: 2800, q: 1.2, gain: 0.32, send: 0.1, attack: 0.03 });
  }

  playKnifeHit(headshot = false) {
    if (!this.ctx) return;
    this._noise({ dur: 0.09, type: 'lowpass', freq: 700, freqEnd: 180, q: 1, gain: 0.62, send: 0.15 });
    this._tone({ freq: 110, freqEnd: 46, dur: 0.16, type: 'sine', gain: 0.6, send: 0.1 });
    if (headshot) this._tone({ freq: 1900, freqEnd: 1200, dur: 0.15, type: 'triangle', gain: 0.2, send: 0.15 });
  }

  playImpact() {
    if (!this.ctx) return;
    this._noise({ dur: 0.045, type: 'bandpass', freq: 1500, q: 1.2, gain: 0.12, send: 0.15 });
  }

  playFootstep(sprint = false, volume = 1) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastFootstep < 0.16) return;
    this.lastFootstep = now;
    this._noise({ dur: 0.075, type: 'lowpass', freq: sprint ? 520 : 380, q: 0.9, gain: (sprint ? 0.2 : 0.13) * volume, send: 0.05 });
    this._tone({ freq: 95, freqEnd: 55, dur: 0.06, type: 'sine', gain: 0.1 * volume, send: 0.02 });
  }

  playTargetPop() {
    if (!this.ctx) return;
    this._tone({ freq: 320, freqEnd: 520, dur: 0.07, type: 'square', gain: 0.07, send: 0.08 });
  }

  playSpawn() {
    if (!this.ctx) return;
    this._tone({ freq: 620, freqEnd: 620, dur: 0.07, type: 'sine', gain: 0.12, send: 0.1 });
    this._tone({ freq: 930, freqEnd: 930, dur: 0.09, type: 'sine', gain: 0.12, send: 0.1, when: 0.09 });
  }

  playUi(ok = true) {
    if (!this.ctx) return;
    this._tone({ freq: ok ? 680 : 320, freqEnd: ok ? 900 : 240, dur: 0.055, type: 'triangle', gain: 0.08, send: 0.05 });
  }

  playStinger(win = true) {
    if (!this.ctx) return;
    const notes = win ? [392, 523.25, 659.25, 783.99] : [349.23, 311.13, 261.63, 207.65];
    notes.forEach((f, i) => {
      this._tone({ freq: f, dur: 0.42, type: 'triangle', gain: 0.12, send: 0.35, when: i * 0.14, attack: 0.01 });
      this._tone({ freq: f / 2, dur: 0.5, type: 'sine', gain: 0.1, send: 0.25, when: i * 0.14, attack: 0.01 });
    });
  }

  playCountdown() {
    if (!this.ctx) return;
    this._tone({ freq: 880, freqEnd: 880, dur: 0.09, type: 'triangle', gain: 0.14, send: 0.1 });
  }

  playClimb() {
    if (!this.ctx) return;
    this._noise({ dur: 0.24, type: 'bandpass', freq: 620, freqEnd: 1500, q: 1.0, gain: 0.34, send: 0.1, attack: 0.03 });
    this._noise({ dur: 0.12, type: 'lowpass', freq: 380, q: 0.9, gain: 0.3, send: 0.06, when: 0.2 });
    this._tone({ freq: 150, freqEnd: 90, dur: 0.12, type: 'sine', gain: 0.22, send: 0.05, when: 0.24 });
  }

  playSlide() {
    if (!this.ctx) return;
    this._noise({ dur: 0.42, type: 'bandpass', freq: 900, freqEnd: 320, q: 0.8, gain: 0.42, send: 0.12, attack: 0.02 });
    this._tone({ freq: 130, freqEnd: 70, dur: 0.2, type: 'sine', gain: 0.2, send: 0.05 });
  }

  playThrow() {
    if (!this.ctx) return;
    this._noise({ dur: 0.16, type: 'bandpass', freq: 520, freqEnd: 2200, q: 1.2, gain: 0.3, send: 0.1, attack: 0.025 });
  }

  playBounce() {
    if (!this.ctx) return;
    this._tone({ freq: 320, freqEnd: 180, dur: 0.06, type: 'triangle', gain: 0.14, send: 0.08 });
    this._noise({ dur: 0.04, type: 'bandpass', freq: 1400, q: 2, gain: 0.12, send: 0.06 });
  }

  playExplosion(dist = 10) {
    if (!this.ctx) return;
    const atten = Math.max(0.2, Math.min(1, 26 / (dist + 8)));
    this._noise({ dur: 0.85, type: 'lowpass', freq: 1800, freqEnd: 90, q: 0.7, gain: 1.0 * atten, send: 0.9, attack: 0.002 });
    this._noise({ dur: 0.12, type: 'highpass', freq: 1600, q: 0.6, gain: 0.6 * atten, send: 0.5 });
    this._tone({ freq: 84, freqEnd: 24, dur: 0.65, type: 'sine', gain: 1.0 * atten, send: 0.5 });
    this._tone({ freq: 180, freqEnd: 50, dur: 0.3, type: 'triangle', gain: 0.3 * atten, send: 0.3 });
  }

  playFlashPop(dist = 10) {
    if (!this.ctx) return;
    const atten = Math.max(0.2, Math.min(1, 24 / (dist + 8)));
    this._noise({ dur: 0.16, type: 'highpass', freq: 2400, q: 0.7, gain: 0.7 * atten, send: 0.5, attack: 0.001 });
    this._tone({ freq: 2400, freqEnd: 5200, dur: 0.25, type: 'sine', gain: 0.24 * atten, send: 0.4 });
    this._tone({ freq: 110, freqEnd: 50, dur: 0.18, type: 'sine', gain: 0.4 * atten, send: 0.2 });
  }

  playSmokeHiss() {
    if (!this.ctx) return;
    this._noise({ dur: 1.1, type: 'bandpass', freq: 1900, freqEnd: 900, q: 0.6, gain: 0.36, send: 0.3, attack: 0.06 });
    this._tone({ freq: 520, freqEnd: 300, dur: 0.4, type: 'sine', gain: 0.06, send: 0.2, when: 0.1 });
  }

  playBombBeep(fast = false) {
    if (!this.ctx) return;
    const f = fast ? 1480 : 1120;
    this._tone({ freq: f, freqEnd: f, dur: 0.07, type: 'square', gain: 0.12, send: 0.15 });
    this._tone({ freq: f * 2, freqEnd: f * 2, dur: 0.05, type: 'sine', gain: 0.07, send: 0.1 });
  }

  playPlantTick() {
    if (!this.ctx) return;
    this._noise({ dur: 0.04, type: 'bandpass', freq: 2200, q: 2.4, gain: 0.2, send: 0.06 });
    this._tone({ freq: 760, freqEnd: 620, dur: 0.05, type: 'square', gain: 0.06, send: 0.05 });
  }

  playBuy() {
    if (!this.ctx) return;
    this._tone({ freq: 880, freqEnd: 1100, dur: 0.07, type: 'triangle', gain: 0.12, send: 0.1 });
    this._tone({ freq: 1320, freqEnd: 1320, dur: 0.09, type: 'sine', gain: 0.1, send: 0.12, when: 0.07 });
    this._noise({ dur: 0.05, type: 'bandpass', freq: 3200, q: 2.5, gain: 0.12, send: 0.08 });
  }

  playDeny() {
    if (!this.ctx) return;
    this._tone({ freq: 240, freqEnd: 180, dur: 0.12, type: 'square', gain: 0.1, send: 0.06 });
  }
}
