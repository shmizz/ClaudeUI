// Synthesized sounds: a thocky press for buttons, soft typewriter keys
// for typing (Enter rings a small bell). No audio files.
window.Sounds = (() => {
  let ctx = null;
  let noise = null;
  function audio() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  // "Thock" button press, tuned to measurements of a thocky keyboard
  // (see project notes): energy focused at ~1.7 kHz and ~2.2 kHz, a little
  // at ~600 Hz, almost nothing above 4.8 kHz, gone in about 25 ms.
  let thockNoise = null;
  function thock(level, shift) {
    try {
      const c = audio(); const t = c.currentTime + 0.002;
      if (!thockNoise) {
        thockNoise = c.createBuffer(1, Math.floor(c.sampleRate * 0.04), c.sampleRate);
        const d = thockNoise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 6);
      }
      const r = (0.96 + Math.random() * 0.08) * shift;
      const out = c.createGain(); out.gain.value = level;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3000; lp.Q.value = 0.6;
      lp.connect(out); out.connect(c.destination);
      [[1700, 4, 1], [2150, 6, 0.22], [950, 3, 0.4], [610, 3, 0.5]].forEach(([hz, q, amp]) => {
        const n = c.createBufferSource(); n.buffer = thockNoise;
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = hz * r; bp.Q.value = q;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(amp, t + 0.0008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);
        n.connect(bp).connect(g).connect(lp); n.start(t); n.stop(t + 0.04);
      });
    } catch {}
  }
  const tick = () => thock(2.4, 1);
  const release = () => thock(0.8, 1.12);
  function key(k) {
    try {
      const c = audio(); const t = c.currentTime + 0.002;
      if (!noise) {
        noise = c.createBuffer(1, Math.floor(c.sampleRate * 0.06), c.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
      }
      const out = c.createGain(); out.gain.value = 0.55; out.connect(c.destination);
      const r = 0.9 + Math.random() * 0.2;
      const isSpace = k === ' ', isBack = k === 'Backspace', isEnter = k === 'Enter';
      const n = c.createBufferSource(); n.buffer = noise; n.playbackRate.value = r;
      const f = c.createBiquadFilter(); f.type = isBack ? 'highpass' : 'bandpass';
      f.frequency.value = (isSpace ? 2000 : isBack ? 3800 : 3400) * r; f.Q.value = 1.3;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(isBack ? 0.16 : 0.28, t + 0.0012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + 0.06);
      // sharp click transient
      const ck = c.createBufferSource(); ck.buffer = noise; ck.playbackRate.value = 1.4 * r;
      const kf = c.createBiquadFilter(); kf.type = 'highpass'; kf.frequency.value = 4500 * r;
      const kg = c.createGain();
      kg.gain.setValueAtTime(0.0001, t); kg.gain.exponentialRampToValueAtTime(isSpace ? 0.18 : 0.3, t + 0.0008); kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.01);
      ck.connect(kf).connect(kg).connect(out); ck.start(t); ck.stop(t + 0.03);
      if (!isBack) {
        const o = c.createOscillator(); o.type = 'triangle';
        o.frequency.setValueAtTime((isSpace ? 140 : 210) * r, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.05);
        const og = c.createGain();
        og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(isSpace ? 0.16 : 0.1, t + 0.002); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        o.connect(og).connect(out); o.start(t); o.stop(t + 0.08);
      }
      if (isEnter) {
        [2093, 4186].forEach((hz, i) => {
          const b = c.createOscillator(); b.type = 'sine'; b.frequency.value = hz;
          const bg = c.createGain(); const bt = t + 0.07;
          bg.gain.setValueAtTime(0.0001, bt); bg.gain.exponentialRampToValueAtTime(i ? 0.012 : 0.05, bt + 0.004); bg.gain.exponentialRampToValueAtTime(0.0001, bt + 0.9);
          b.connect(bg).connect(out); b.start(bt); b.stop(bt + 1);
        });
      }
    } catch {}
  }
  return { tick, release, key };
})();
