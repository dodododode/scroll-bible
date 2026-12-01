// 스크롤 성경 배경 소리: 음원 파일 없이 앱 안에서 직접 연주 (저작권 걱정 없음)
const Music = (() => {
  let ctx = null, master = null, verb = null, track = null, timers = [], cur = "off", vol = 0.6;
  const TRACKS = { piano: "잔잔한 피아노", dawn: "새벽 묵상", rain: "빗소리" };

  function init() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3;
    master = ctx.createGain(); master.gain.value = vol * 0.5;
    master.connect(comp).connect(ctx.destination);
    // 공간감(잔향)
    const len = ctx.sampleRate * 3.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    verb = ctx.createConvolver(); verb.buffer = ir;
    const vg = ctx.createGain(); vg.gain.value = 0.45; verb.connect(vg).connect(master);
  }
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  let noiseBuf = null;
  function noise() {
    if (!noiseBuf) {
      const n = ctx.sampleRate * 2; noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); let b = 0;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.5 + b * 4; }
    }
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s;
  }
  // 부드러운 피아노 한 음
  function pianoNote(out, m, t, v = 0.25) {
    v *= 3.2;
    const f = hz(m), dur = m < 50 ? 5 : m < 64 ? 3.8 : 3;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(Math.min(4200, f * 6), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.5), t + dur);
    g.connect(lp); lp.connect(out); lp.connect(verb);
    [[1, 1, "sine"], [2, 0.28, "sine"], [3, 0.09, "sine"], [1.002, 0.18, "triangle"]].forEach(([k, a, type]) => {
      const o = ctx.createOscillator(), og = ctx.createGain(); o.type = type; o.frequency.value = f * k; og.gain.value = a;
      o.connect(og).connect(g); o.start(t); o.stop(t + dur + 0.1);
    });
  }
  // 피아노: 4마디 화음을 천천히 펼쳐 치기
  function startPiano(out) {
    const CH = [[48, 64, 67, 71, 74], [45, 60, 64, 67, 72], [41, 57, 60, 64, 69], [43, 59, 62, 67, 71]];
    const MEL = [72, 74, 76, 79, 81, 84];
    const beat = 0.95; let next = ctx.currentTime + 0.2, step = 0;
    const tick = () => {
      while (next < ctx.currentTime + 0.4) {
        const ch = CH[Math.floor(step / 8) % 4], s = step % 8;
        if (s === 0) { pianoNote(out, ch[0], next, 0.22); pianoNote(out, ch[0] + 12, next + 0.02, 0.1); }
        if (s === 1 || s === 3 || s === 5) pianoNote(out, ch[1 + (s >> 1) % 3], next, 0.13);
        if (s === 2 || s === 6) pianoNote(out, ch[2 + (Math.random() < .5 ? 0 : 1)], next, 0.1);
        if ((s === 4 || s === 7) && Math.random() < 0.55) pianoNote(out, MEL[Math.floor(Math.random() * MEL.length)], next, 0.09);
        next += beat * (s % 2 ? 0.98 : 1.02); step++;
      }
    };
    tick(); timers.push(setInterval(tick, 120));
  }
  // 새벽 묵상: 은은한 화음 + 바람 + 가끔 맑은 종소리
  function startDawn(out) {
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900; lp.Q.value = 0.4; lp.connect(out); lp.connect(verb);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.05; lg.gain.value = 450; lfo.connect(lg).connect(lp.frequency); lfo.start();
    const CH = [[50, 57, 62, 66], [47, 54, 59, 62], [43, 50, 55, 59], [45, 52, 57, 61]];
    let i = 0;
    const chord = () => {
      const t = ctx.currentTime, g = ctx.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07, t + 4); g.gain.setValueAtTime(0.07, t + 8); g.gain.linearRampToValueAtTime(0, t + 13);
      g.connect(lp);
      CH[i++ % 4].forEach(m => [-5, 5].forEach(c => { const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = hz(m); o.detune.value = c; o.connect(g); o.start(t); o.stop(t + 13.2); }));
    };
    chord(); timers.push(setInterval(chord, 9000));
    const w = noise(), bp = ctx.createBiquadFilter(), wg = ctx.createGain(); bp.type = "bandpass"; bp.frequency.value = 500; bp.Q.value = 0.7; wg.gain.value = 0.025;
    const wl = ctx.createOscillator(), wlg = ctx.createGain(); wl.frequency.value = 0.08; wlg.gain.value = 300; wl.connect(wlg).connect(bp.frequency); wl.start();
    w.connect(bp).connect(wg).connect(out); w.start();
    const BELL = [74, 78, 81, 86, 90];
    timers.push(setInterval(() => { if (Math.random() < 0.5) { const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = hz(BELL[Math.floor(Math.random() * 5)]); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.035, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + 4); o.connect(g); g.connect(verb); g.connect(out); o.start(t); o.stop(t + 4.1); } }, 3500));
    return [lfo, w, wl];
  }
  // 빗소리: 쏴아 하는 소리 + 빗방울
  function startRain(out) {
    const a = noise(), lp = ctx.createBiquadFilter(), ag = ctx.createGain(); lp.type = "lowpass"; lp.frequency.value = 1100; ag.gain.value = 0.22;
    a.connect(lp).connect(ag).connect(out); a.start();
    const b = noise(), hp = ctx.createBiquadFilter(), bg = ctx.createGain(); hp.type = "highpass"; hp.frequency.value = 4000; bg.gain.value = 0.03;
    b.connect(hp).connect(bg).connect(out); b.start(ctx.currentTime + 0.37);
    const drop = () => {
      const t = ctx.currentTime + Math.random() * 0.1, s = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = "bandpass"; f.frequency.value = 1800 + Math.random() * 4500; f.Q.value = 8;
      const v = 0.05 + Math.random() * 0.12; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.06 + Math.random() * 0.06);
      s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + 0.15);
    };
    timers.push(setInterval(() => { const n = 1 + Math.floor(Math.random() * 4); for (let k = 0; k < n; k++) drop(); }, 90));
    return [a, b];
  }

  function stopTrack() {
    timers.forEach(clearInterval); timers = [];
    if (track) { const { g, srcs } = track, t = ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.8); setTimeout(() => { (srcs || []).forEach(s => { try { s.stop() } catch (e) {} }); g.disconnect(); }, 900); track = null; }
  }
  function play(name) {
    if (name === "off" || !TRACKS[name]) { if (ctx) stopTrack(); cur = "off"; return; }
    init(); if (ctx.state === "suspended") ctx.resume();
    stopTrack(); cur = name;
    const g = ctx.createGain(), t = ctx.currentTime; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 1.5); g.connect(master);
    const srcs = name === "piano" ? startPiano(g) : name === "dawn" ? startDawn(g) : startRain(g);
    track = { g, srcs };
  }
  function setVol(v) { vol = v; if (master) master.gain.setTargetAtTime(v * 0.5, ctx.currentTime, 0.05); }
  // 화면을 끄거나 다른 앱으로 가면 잠시 멈춤
  document.addEventListener("visibilitychange", () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (cur !== "off") ctx.resume(); });
  return { play, setVol, TRACKS, get cur() { return cur }, get vol() { return vol } };
})();
