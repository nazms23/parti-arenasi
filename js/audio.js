// Procedural Arcade Sound Synthesizer (Web Audio API)
class ArcadeAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  toggle() {
    this.enabled = !this.enabled;
    return this.enabled;
  }

  play(freq, dur = 0.1, type = 'sine', vol = 0.12, endFreq = null) {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    }

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  beep(high = false) {
    this.play(high ? 880 : 440, high ? 0.22 : 0.12, 'triangle', 0.14);
  }

  shoot() {
    this.play(580, 0.11, 'square', 0.09, 180);
  }

  bounce() {
    this.play(320, 0.06, 'triangle', 0.07, 480);
  }

  dash() {
    this.play(260, 0.14, 'sine', 0.11, 620);
  }

  bump() {
    this.play(170, 0.12, 'sawtooth', 0.13, 80);
  }

  explode() {
    this.play(150, 0.28, 'sawtooth', 0.16, 38);
  }

  coin(big = false) {
    if (big) {
      this.play(784, 0.1, 'sine', 0.13, 1175);
      setTimeout(() => this.play(1175, 0.16, 'sine', 0.13, 1568), 65);
    } else {
      this.play(660, 0.09, 'sine', 0.11, 990);
    }
  }

  jump() {
    this.play(340, 0.15, 'sine', 0.11, 680);
  }

  bombPass() {
    this.play(520, 0.12, 'square', 0.11, 780);
  }

  win() {
    [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => {
      setTimeout(() => this.play(n, 0.22, 'triangle', 0.14), i * 80);
    });
  }

  champion() {
    [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.5].forEach((n, i) => {
      setTimeout(() => this.play(n, 0.26, 'triangle', 0.15), i * 105);
    });
  }
}

export const audio = new ArcadeAudio();
