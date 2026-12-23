// Ears: turns the microphone (only after the person switches it on) or the page's own audio into level, bands, beat and clap.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export function createListen(ctx, sound) {
  let an = null, src = null, stream = null, bins, prev, ownAt = -9; const A = ctx.audio, agc = { l: .05 }, flux = new Float32Array(64), D = { hf: 0, lf: 0, quiet: 0, at: -9, beatAt: -9, fi: 0 }; A.bands = new Float32Array(32);
  const L = { own(t) { ownAt = t; },
    async mic() { L.off(); const ac = sound.start(); stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } }); src = ac.createMediaStreamSource(stream); open(ac); A.on = true; A.source = 'mic'; },
    element(el) { L.off(); const ac = sound.start(); src = el.__src ??= ac.createMediaElementSource(el); src.connect(ac.destination); open(ac); A.on = true; A.source = 'page'; },
    node(ac, n) { src = n; open(ac); A.on = true; A.source = 'test'; },
    off() { try { src?.disconnect(an); } catch {} stream?.getTracks().forEach(t => t.stop()); stream = src = an = null; Object.assign(A, { on: false, level: 0, bass: 0, mid: 0, treble: 0, beat: 0, clap: false, source: null }); A.bands.fill(0); },
    update(dt = ctx.dt) { A.clap = false; if (!an) return; an.getFloatFrequencyData(bins); const now = an.context.currentTime, hz = an.context.sampleRate / an.fftSize, sum = (a, b) => { let s = 0, i0 = Math.max(1, a / hz | 0), i1 = Math.min(bins.length - 1, b / hz | 0); for (let i = i0; i <= i1; i++) s += Math.pow(10, bins[i] / 10); return Math.sqrt(s); };
      const bass = sum(35, 180), mid = sum(180, 2000), hi = sum(2000, 9000), all = Math.hypot(bass, mid, hi); agc.l = Math.max(all, agc.l + (Math.max(all, .004) - agc.l) * (all > agc.l ? 1 : 1 - Math.exp(-dt / 5))); const g = 1 / Math.max(agc.l, .006), up = (o, v, a = 26, r = 7) => o + (v - o) * (1 - Math.exp(-(v > o ? a : r) * dt));
      A.level = up(A.level, clamp(all * g)); A.bass = up(A.bass, clamp(bass * g * 1.2)); A.mid = up(A.mid, clamp(mid * g * 1.3)); A.treble = up(A.treble, clamp(hi * g * 2.2)); for (let i = 0; i < 32; i++) { const f0 = 45 * Math.pow(2, i * .245), v = sum(f0, f0 * 1.185) * g * (1.3 + i * .09); A.bands[i] = up(A.bands[i], clamp(v), 30, 9); }
      // beat: low-end rise against its own recent average
      let fx = 0; for (let i = 1, n = 260 / hz | 0; i <= n; i++) { const v = Math.max(-90, bins[i]); fx += Math.max(0, v - prev[i]); } let m = 0; for (const v of flux) m += v; m /= 64; flux[D.fi++ % 64] = fx; A.beat *= Math.exp(-6 * dt); if (fx > m * 2.1 + 12 && bass * g > .22 && now - D.beatAt > .24) { D.beatAt = now; A.beat = 1; }
      // clap: a sudden wide-band crack out of quiet, over in a blink, that this app did not make itself
      const rise = hi / (D.hf + .0015), wide = hi / (bass + mid * .6 + .002); if (rise > 6 && hi > .010 && wide > .42 && now - D.at > .30 && now - ownAt > .20) D.cand = { t: now, hi }; if (D.cand && now - D.cand.t > .055) { if (hi < D.cand.hi * .5) { A.clap = true; D.at = D.cand.t; } D.cand = null; } D.hf += (hi - D.hf) * (1 - Math.exp(-dt * 9)); prev.set(bins); } };
  const open = ac => { an = ac.createAnalyser(); an.fftSize = 1024; an.smoothingTimeConstant = 0; bins = new Float32Array(an.frequencyBinCount); prev = new Float32Array(an.frequencyBinCount).fill(-90); src.connect(an); };
  return L;
}
