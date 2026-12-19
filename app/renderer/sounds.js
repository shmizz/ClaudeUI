// Synthesized sounds, no audio files: a thocky press for buttons and a
// lighter, quicker thock for typing (Enter rings a soft bell).
window.Sounds = (() => {
  let ctx = null;
  let noise = null;
  function audio() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  // "Thock" button press, tuned to measurements of a thocky keyboard
  // (see project notes), made heavier than the typing sound: main
  // resonance ~1.55 kHz with a strong 600-950 Hz body, nothing above ~3 kHz.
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
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2700; lp.Q.value = 0.6;
      lp.connect(out); out.connect(c.destination);
      [[1550, 4, 1], [2050, 6, 0.18], [950, 3, 0.55], [600, 3, 0.7]].forEach(([hz, q, amp]) => {
        const n = c.createBufferSource(); n.buffer = thockNoise;
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = hz * r; bp.Q.value = q;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(amp, t + 0.0008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
        n.connect(bp).connect(g).connect(lp); n.start(t); n.stop(t + 0.04);
      });
    } catch {}
  }
  const tick = () => thock(3.2, 1);
  const release = () => thock(1.0, 1.12);
  // Thocky typing, a lighter sibling of the button thock: main resonance
  // ~1.75 kHz, less 500-1000 Hz body, shorter and quieter, each key a little
  // different; spacebar deeper and longer; Enter gets a soft bell.
  function key(k) {
    try {
      const c = audio(); const t = c.currentTime + 0.002;
      if (!noise) {
        noise = c.createBuffer(1, Math.floor(c.sampleRate * 0.05), c.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 6);
      }
      const isSpace = k === ' ', isBack = k === 'Backspace', isEnter = k === 'Enter';
      const r = 0.92 + Math.random() * 0.16;
      const out = c.createGain(); out.gain.value = 1.8;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = isSpace ? 2400 : 3300; lp.Q.value = 0.6;
      lp.connect(out); out.connect(c.destination);
      const parts = isSpace ? [[1050, 3, 1], [1500, 5, 0.3], [420, 2.5, 0.7]]
        : isBack ? [[1550, 4, 1], [2000, 6, 0.3], [600, 3, 0.4]]
        : [[1750, 4, 1], [2250, 6, 0.3], [1000, 3, 0.3]];
      const len = isSpace ? 0.03 : 0.016;
      parts.forEach(([hz, q, amp]) => {
        const n = c.createBufferSource(); n.buffer = noise; n.playbackRate.value = r;
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = hz * r; bp.Q.value = q;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(amp, t + 0.001); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        n.connect(bp).connect(g).connect(lp); n.start(t); n.stop(t + 0.05);
      });
      if (isEnter) {
        const b = c.createOscillator(); b.type = 'sine'; b.frequency.value = 1568;
        const bg = c.createGain(); const bt = t + 0.05;
        bg.gain.setValueAtTime(0.0001, bt); bg.gain.exponentialRampToValueAtTime(0.025, bt + 0.006); bg.gain.exponentialRampToValueAtTime(0.0001, bt + 0.6);
        b.connect(bg).connect(c.destination); b.start(bt); b.stop(bt + 0.7);
      }
    } catch (e) {}
  }
  return { tick, release, key };
})();
