// Procedural Web Audio synthesizer: RPM-mapped engine hum, tire drift hiss, barrier scrape,
// start-lights countdown tones, apex boost, and lap/finish fanfare. Zero external audio assets.

export function createAudioEngine() {
  let ctx = null;
  let master = null;
  let engineOscA = null;
  let engineOscB = null;
  let engineGain = null;
  let skidGain = null;
  let muted = false;
  let ready = false;

  function unlock() {
    if (ready || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.28;
      master.connect(ctx.destination);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      filter.connect(master);

      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineGain.connect(filter);

      engineOscA = ctx.createOscillator();
      engineOscA.type = 'sawtooth';
      engineOscA.frequency.value = 72;
      engineOscA.connect(engineGain);
      engineOscA.start();

      engineOscB = ctx.createOscillator();
      engineOscB.type = 'triangle';
      engineOscB.frequency.value = 144;
      engineOscB.connect(engineGain);
      engineOscB.start();

      // Noise buffer for tire drift squeal
      const bufSize = ctx.sampleRate;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      noise.loop = true;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.value = 1350;
      bandpass.Q.value = 4.5;

      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      noise.connect(bandpass);
      bandpass.connect(skidGain);
      skidGain.connect(master);
      noise.start();

      ready = true;
    } catch {
      ready = false;
    }
  }

  function setMuted(next) {
    muted = Boolean(next);
    if (master && ctx) {
      master.gain.setTargetAtTime(muted ? 0 : 0.28, ctx.currentTime, 0.03);
    }
  }

  function isMuted() {
    return muted;
  }

  function updateEngine(rpm, throttle, driftAmount, active) {
    if (!ready || !ctx) return;
    const now = ctx.currentTime;
    if (!active) {
      engineGain.gain.setTargetAtTime(0, now, 0.05);
      skidGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }
    const baseFreq = 58 + rpm * 158;
    engineOscA.frequency.setTargetAtTime(baseFreq, now, 0.04);
    engineOscB.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.04);
    engineGain.gain.setTargetAtTime(0.11 + throttle * 0.1, now, 0.04);
    skidGain.gain.setTargetAtTime(Math.min(0.18, driftAmount * 0.16), now, 0.04);
  }

  function playTone(freq, duration, type = 'sine', gainVal = 0.22, delay = 0) {
    if (!ready || !ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(gainVal, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function playLightBeep(go = false) {
    if (go) {
      playTone(880, 0.26, 'triangle', 0.26, 0);
      playTone(1174.66, 0.3, 'triangle', 0.2, 0.04);
    } else {
      playTone(440, 0.12, 'square', 0.14, 0);
    }
  }

  function playScrape() {
    playTone(135, 0.11, 'sawtooth', 0.16, 0);
  }

  function playBoost() {
    playTone(587.33, 0.14, 'triangle', 0.16, 0);
    playTone(880, 0.18, 'triangle', 0.14, 0.05);
  }

  function playLap(finalLap = false) {
    playTone(523.25, 0.14, 'triangle', 0.2, 0);
    playTone(659.25, 0.14, 'triangle', 0.2, 0.08);
    playTone(783.99, finalLap ? 0.36 : 0.2, 'triangle', 0.24, 0.16);
    if (finalLap) playTone(1046.5, 0.42, 'triangle', 0.24, 0.26);
  }

  return {
    unlock,
    setMuted,
    isMuted,
    updateEngine,
    playLightBeep,
    playScrape,
    playBoost,
    playLap,
  };
}
