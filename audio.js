(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  let context, master, bgmGain, bgmTimer = null, bgmStep = 0;
  let muted = false, bgmEnabled = true, interacted = false;
  const notes = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
  const bgmMelody = [523.25, 659.25, 783.99, 659.25, 880, 783.99, 659.25, 587.33,
    523.25, 587.33, 659.25, 783.99, 880, 1046.5, 880, 783.99];
  const bgmBass = [261.63, 349.23, 293.66, 392.0];

  function musicBoxNote(hz, duration, volume, wave = 'sine') {
    if (muted || !bgmEnabled || !context || !bgmGain) return;
    try {
      const start = context.currentTime;
      const osc = context.createOscillator(), env = context.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(hz, start);
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(volume, start + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(env);
      env.connect(bgmGain);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    } catch { /* Keep gameplay independent of device support. */ }
  }
  function stopBgm() {
    if (bgmTimer !== null) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }
  function tickBgm() {
    if (muted || !bgmEnabled || !context || globalThis.document?.hidden || context.state !== 'running') {
      stopBgm();
      return;
    }
    const i = bgmStep % bgmMelody.length;
    const hz = bgmMelody[i];
    musicBoxNote(hz, 0.92, 0.28, 'sine');
    musicBoxNote(hz * 2, 0.36, 0.07, 'triangle');
    if (i % 4 === 0) musicBoxNote(bgmBass[(i / 4) % bgmBass.length], 1.65, 0.16, 'triangle');
    bgmStep++;
  }
  function syncBgm() {
    if (bgmEnabled && !muted && interacted && context && !globalThis.document?.hidden) {
      if (bgmTimer === null) bgmTimer = setInterval(tickBgm, 540);
    } else stopBgm();
  }

  function unlock() {
    interacted = true;
    if (muted && !bgmEnabled) return;
    try {
      if (!context && !muted) {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        const ctx = new Context();
        const output = ctx.createGain();
        output.gain.value = 0.14;
        output.connect(ctx.destination);
        const music = ctx.createGain();
        music.gain.value = 0.24;
        music.connect(output);
        context = ctx;
        master = output;
        bgmGain = music;
      }
      if (context && !muted && (context.state === 'suspended' || context.state === 'interrupted')) {
        context.resume().then(syncBgm).catch(() => {});
      }
      syncBgm();
    } catch { /* Sound is optional. */ }
  }
  for (const event of ['pointerdown', 'keydown', 'click']) {
    globalThis.addEventListener?.(event, unlock, { capture: true, passive: true });
  }
  globalThis.document?.addEventListener?.('visibilitychange', syncBgm);

  function setMuted(value) {
    muted = Boolean(value);
    try {
      if (!muted && interacted && (!context || context.state !== 'running')) unlock();
      if (master) master.gain.value = muted ? 0 : 0.14;
      syncBgm();
    } catch { /* Device disconnected. */ }
  }
  function setBgmEnabled(value) {
    bgmEnabled = Boolean(value);
    try {
      if (bgmEnabled && !muted && interacted && (!context || context.state !== 'running')) unlock();
      syncBgm();
    } catch { /* Sound is optional. */ }
  }

  // Each voice has its own attack, pitch glide and release.
  function tone(hz, duration, delay = 0, end = hz, volume = 0.45, wave = 'sine') {
    if (muted || !context) return;
    try {
      const start = context.currentTime + delay;
      const osc = context.createOscillator(), env = context.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(hz, start);
      osc.frequency.exponentialRampToValueAtTime(end, start + duration);
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(volume, start + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(env);
      env.connect(master);
      osc.start(start);
      osc.stop(start + duration + 0.01);
    } catch { /* Keep gameplay independent of device support. */ }
  }
  function chime(pitches, gap, duration) {
    pitches.forEach((hz, i) => tone(hz, duration, i * gap, hz, 0.32, 'triangle'));
  }
  game.Audio = {
    setMuted, isMuted: () => muted,
    setBgmEnabled, isBgmEnabled: () => bgmEnabled, isBgmPlaying: () => bgmTimer !== null,
    select() { tone(560, 0.085, 0, 270); },
    woolCollect() { tone(490, 0.12, 0, 810); chime([880, 1175], 0.065, 0.28); },
    decorPlace() { tone(320, 0.14, 0, 145, 0.47, 'triangle'); tone(1047, 0.36, 0.08, 1175, 0.25); },
    swap() { tone(300, 0.16, 0, 700, 0.32); },
    invalid() { chime([270, 210], 0.09, 0.16); },
    clear(comboIndex = 0) {
      const hz = notes[Math.min(notes.length - 1, Math.max(0, comboIndex))];
      tone(hz, 0.39);
      tone(hz * 2, 0.15, 0, hz * 2, 0.12);
    },
    special() { chime([784, 988, 1175], 0.05, 0.3); },
    blast() { tone(190, 0.29, 0, 58, 0.8, 'triangle'); tone(1245, 0.22, 0.06, 1400, 0.19); },
    rainbow() { [440, 554, 659, 880].forEach((hz, i) => tone(hz, 0.48, i * 0.055, hz * 2, 0.26)); },
    skill() { chime([659, 988, 1319, 1568], 0.065, 0.42); },
    wolfRaid() {
      if (muted || !context) return;
      tone(155, 0.24, 0.08, 54, 0.72, 'triangle');
      tone(140, 0.28, 0.28, 48, 0.76, 'triangle');
      tone(220, 0.48, 0.52, 148);
      tone(262, 0.36, 0.56, 220, 0.25, 'triangle');
    },
    wolfCapture() {
      tone(340, 0.12, 0.08, 460, 0.32, 'triangle');
      tone(420, 0.12, 0.22, 540, 0.32, 'triangle');
      tone(392, 0.42, 0.56, 247, 0.38);
      tone(311, 0.48, 0.78, 196, 0.34);
    },
    wolfFlee() {
      chime([523.25, 659.25, 783.99, 1046.5], 0.08, 0.36);
      tone(820, 0.42, 0.36, 220, 0.34);
    },
    rescueRally() {
      tone(392, 0.18, 0.05, 392, 0.34, 'triangle');
      tone(523.25, 0.2, 0.2, 523.25, 0.38, 'triangle');
      tone(659.25, 0.42, 0.38, 783.99, 0.42, 'triangle');
    },
    rescueFarewell() {
      [440, 392, 330, 261.63].forEach((hz, i) => tone(hz, 0.52, 0.12 + i * 0.26, hz * 0.96, 0.32));
    },
    wolfHit(isCrit) {
      tone(265, 0.19, 0, 85, 0.68, 'triangle');
      if (isCrit) tone(1397, 0.32, 0.035);
    },
    giftOpen(isHidden) {
      chime([659, 831, 988, 1319, 1661], 0.075, 0.51);
      if (isHidden) tone(1568, 0.8, 0.32, 2637, 0.22);
    },
    win() { chime([523.25, 659.25, 783.99, 1046.5], 0.105, 0.65); },
    lose() { tone(392, 0.48, 0, 330); tone(330, 0.57, 0.18, 247); },
    sheepTap() { tone(580, 0.15, 0, 820); tone(760, 0.2, 0.095, 660); }
  };
})();
