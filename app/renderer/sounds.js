// Synthesized sounds, no audio files: modelled button presses (presets) and a
// lighter, quicker thock for typing (Enter rings a soft bell).
window.Sounds = (() => {
  // fixed-seed noise so presses are consistent; variation is added on purpose
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  let ctx = null;
  let noise = null;
  function audio() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  // ---------- buttons: small physical model ----------
  // A press = an impulse (the keycap bottoming out) that rings a few damped
  // resonators (case and plate modes), plus a low "body" thump for bass and
  // an optional contact click. Release (top-out) is the same model, lighter,
  // higher and with less bass. Every press varies a little.
  let burst = null;
  function impulse(c) {
    if (!burst) {
      burst = c.createBuffer(1, Math.floor(c.sampleRate * 0.006), c.sampleRate);
      const d = burst.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / d.length, 2);
    }
    const n = c.createBufferSource(); n.buffer = burst; return n;
  }
  // modes: [Hz, Q (higher = longer ring), gain]; body: [startHz, endHz, ms, gain]
  const PRESETS = {
    deep: { label: 'Deep thock', modes: [[180, 9, 1.0], [420, 10, 0.55], [950, 12, 0.35], [1600, 14, 0.25]], body: [125, 70, 80, 0.108], click: 0.06, lp: 2200, level: 0.153 },
    marble: { label: 'Marble', modes: [[260, 10, 0.8], [620, 14, 0.6], [1350, 18, 0.45], [2100, 20, 0.2]], body: [170, 95, 55, 0.072], click: 0.12, lp: 3200, level: 0.13 },
    wood: { label: 'Wood block', modes: [[220, 6, 0.9], [540, 7, 0.7], [1180, 8, 0.3]], body: [150, 100, 60, 0.066], click: 0.04, lp: 2000, level: 0.131 },
    soft: { label: 'Soft', modes: [[160, 5, 0.9], [380, 6, 0.4], [800, 6, 0.15]], body: [110, 65, 70, 0.096], click: 0, lp: 1300, level: 0.26 },
    clicky: { label: 'Clicky', modes: [[900, 12, 0.5], [2300, 18, 0.7], [3800, 20, 0.5]], body: [200, 140, 30, 0.03], click: 0.35, lp: 9000, level: 0.048 },
  };
  let preset = 'deep';
  // gentle tanh limiter so a loud random press never hard-clips
  let shaper = null;
  function softClip(c) {
    if (!shaper) {
      shaper = c.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(1.5 * x) / Math.tanh(1.5); }
      shaper.curve = curve; shaper.connect(c.destination);
    }
    return shaper;
  }
  function strike(spec, level, shift, bass) {
    try {
      const c = audio(); const t = c.currentTime + 0.002;
      const r = (0.95 + Math.random() * 0.1) * shift;
      const v = level * spec.level * (0.85 + Math.random() * 0.3);
      const out = c.createGain(); out.gain.value = v;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = spec.lp * r; lp.Q.value = 0.5;
      lp.connect(out).connect(softClip(c));
      spec.modes.forEach(([hz, q, g]) => {
        const n = impulse(c);
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = hz * r * (0.97 + Math.random() * 0.06); bp.Q.value = q;
        const gg = c.createGain(); gg.gain.value = g * 45 * Math.sqrt(hz / 200);
        n.connect(bp).connect(gg).connect(lp); n.start(t); n.stop(t + 0.01);
      });
      const [f0, f1, ms, bg] = spec.body;
      if (bg * bass > 0) {
        const o = c.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(f0 * r, t); o.frequency.exponentialRampToValueAtTime(f1 * r, t + ms / 1000);
        const og = c.createGain();
        og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(bg * bass, t + 0.003); og.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
        o.connect(og).connect(out); o.start(t); o.stop(t + ms / 1000 + 0.01);
      }
      if (spec.click > 0) {
        const n = impulse(c); n.playbackRate.value = 1.5;
        const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
        const cg = c.createGain(); cg.gain.value = spec.click * 4;
        n.connect(hp).connect(cg).connect(out); n.start(t); n.stop(t + 0.01);
      }
    } catch (e) {}
  }
  const tick = () => strike(PRESETS[preset] || PRESETS.deep, 1, 1, 1);
  const release = () => strike(PRESETS[preset] || PRESETS.deep, 0.35, 1.25, 0.25);
  const setPreset = (id) => { if (PRESETS[id]) preset = id; };
  const presets = () => Object.entries(PRESETS).map(([id, p]) => [id, p.label]);

  function key(k) {
    try {
      const c = audio(); const t = c.currentTime + 0.002;
      if (!noise) {
        noise = c.createBuffer(1, Math.floor(c.sampleRate * 0.05), c.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / d.length, 6);
      }
      const isSpace = k === ' ', isBack = k === 'Backspace', isEnter = k === 'Enter';
      const r = 0.92 + Math.random() * 0.16;
      const out = c.createGain(); out.gain.value = 4;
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
      // a little low end so typing isn't thin, but far less than buttons
      const o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime((isSpace ? 170 : 240) * r, t); o.frequency.exponentialRampToValueAtTime((isSpace ? 110 : 160) * r, t + 0.03);
      const og = c.createGain();
      og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(isSpace ? 0.03 : 0.012, t + 0.002); og.gain.exponentialRampToValueAtTime(0.0001, t + (isSpace ? 0.045 : 0.03));
      o.connect(og).connect(out); o.start(t); o.stop(t + 0.06);
      if (isEnter) {
        const b = c.createOscillator(); b.type = 'sine'; b.frequency.value = 1568;
        const bg = c.createGain(); const bt = t + 0.05;
        bg.gain.setValueAtTime(0.0001, bt); bg.gain.exponentialRampToValueAtTime(0.025, bt + 0.006); bg.gain.exponentialRampToValueAtTime(0.0001, bt + 0.6);
        b.connect(bg).connect(c.destination); b.start(bt); b.stop(bt + 0.7);
      }
    } catch (e) {}
  }
  return { tick, release, key, setPreset, presets };
})();
