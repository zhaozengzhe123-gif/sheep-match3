(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  let context, master, bgmGain, bgmTimer = null, bgmStep = 0, bgmScene = 'pasture';
  let muted = false, bgmEnabled = true, interacted = false;
  const notes = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
  const BGM_SCENES = {
    pasture: {
      tempoMs: 540, wave: 'sine', noteDur: 0.92, noteVol: 0.28, overtoneVol: 0.07,
      bassVol: 0.16, attack: 0.014, percussive: false,
      melody: [523.25, 659.25, 783.99, 659.25, 880, 783.99, 659.25, 587.33,
        523.25, 587.33, 659.25, 783.99, 880, 1046.5, 880, 783.99],
      bass: [261.63, 349.23, 293.66, 392.0]
    },
    pasture_night: {
      tempoMs: 720, wave: 'sine', noteDur: 1.32, noteVol: 0.22, overtoneVol: 0.045,
      bassVol: 0.13, attack: 0.024, percussive: false,
      melody: [349.23, 440, 523.25, 659.25, 587.33, 523.25, 440, 392,
        349.23, 392, 440, 523.25, 587.33, 523.25, 440, 349.23],
      bass: [174.61, 220, 196, 174.61]
    },
    play: {
      tempoMs: 340, wave: 'triangle', noteDur: 0.34, noteVol: 0.24, overtoneVol: 0.06,
      bassVol: 0.14, attack: 0.008, percussive: false,
      melody: [392, 493.88, 587.33, 659.25, 783.99, 659.25, 587.33, 493.88,
        440, 523.25, 659.25, 587.33, 493.88, 587.33, 783.99, 659.25],
      bass: [196, 261.63, 293.66, 246.94]
    },
    wolf: {
      tempoMs: 260, wave: 'triangle', noteDur: 0.26, noteVol: 0.24, overtoneVol: 0.05,
      bassVol: 0.2, attack: 0.006, percussive: true,
      melody: [293.66, 349.23, 440, 466.16, 440, 392, 349.23, 329.63,
        293.66, 349.23, 440, 523.25, 466.16, 440, 392, 329.63],
      bass: [146.83, 116.54, 130.81, 110.0]
    }
  };

  function musicBoxNote(hz, duration, volume, wave = 'sine', attack = 0.014) {
    if (muted || !bgmEnabled || !context || !bgmGain) return;
    try {
      const start = context.currentTime;
      const osc = context.createOscillator(), env = context.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(hz, start);
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(volume, start + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(env);
      env.connect(bgmGain);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    } catch { /* Keep gameplay independent of device support. */ }
  }
  function percPulse(accent) {
    if (muted || !bgmEnabled || !context || !bgmGain) return;
    try {
      const start = context.currentTime;
      const osc = context.createOscillator(), env = context.createGain();
      osc.type = 'triangle';
      if (accent) {
        osc.frequency.setValueAtTime(118, start);
        osc.frequency.exponentialRampToValueAtTime(48, start + 0.14);
        env.gain.setValueAtTime(0, start);
        env.gain.linearRampToValueAtTime(0.24, start + 0.005);
        env.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      } else {
        osc.frequency.setValueAtTime(760, start);
        osc.frequency.exponentialRampToValueAtTime(310, start + 0.055);
        env.gain.setValueAtTime(0, start);
        env.gain.linearRampToValueAtTime(0.09, start + 0.003);
        env.gain.exponentialRampToValueAtTime(0.0001, start + 0.065);
      }
      osc.connect(env);
      env.connect(bgmGain);
      osc.start(start);
      osc.stop(start + 0.18);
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
    const scene = BGM_SCENES[bgmScene] || BGM_SCENES.pasture;
    const i = bgmStep % scene.melody.length;
    const hz = scene.melody[i];
    musicBoxNote(hz, scene.noteDur, scene.noteVol, scene.wave, scene.attack);
    musicBoxNote(hz * 2, scene.noteDur * 0.42, scene.overtoneVol, 'triangle', scene.attack);
    if (i % 4 === 0) musicBoxNote(scene.bass[(i / 4) % scene.bass.length], scene.noteDur * 1.8, scene.bassVol, 'triangle', scene.attack);
    if (scene.percussive) {
      if (i % 4 === 0) percPulse(true);
      else if (i % 4 === 2) percPulse(false);
    }
    bgmStep++;
  }
  function syncBgm() {
    if (bgmEnabled && !muted && interacted && context && !globalThis.document?.hidden) {
      const tempo = (BGM_SCENES[bgmScene] || BGM_SCENES.pasture).tempoMs;
      if (bgmTimer === null) bgmTimer = setInterval(tickBgm, tempo);
    } else stopBgm();
  }
  function setBgmScene(scene) {
    const next = BGM_SCENES[scene] ? scene : 'pasture';
    if (next === bgmScene) return bgmScene;
    bgmScene = next;
    bgmStep = 0;
    if (bgmTimer !== null) {
      stopBgm();
      syncBgm();
    }
    return bgmScene;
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
  const HAPTIC_PATTERNS = {
    tap: 10,
    invalid: [16, 28, 16],
    combo: [14, 24, 18],
    special: [18, 22, 26],
    shuffle: [16, 20, 24],
    blast: [26, 28, 42],
    crit: [24, 20, 36],
    win: [18, 30, 22, 30, 40]
  };
  function haptic(kind = 'tap') {
    if (muted) return false;
    try {
      if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return false;
      const nav = globalThis.navigator;
      if (!nav || typeof nav.vibrate !== 'function') return false;
      if (nav.userActivation && !nav.userActivation.hasBeenActive) return false;
      nav.vibrate(HAPTIC_PATTERNS[kind] ?? HAPTIC_PATTERNS.tap);
      return true;
    } catch { return false; }
  }
  game.Audio = {
    setMuted, isMuted: () => muted,
    setBgmEnabled, isBgmEnabled: () => bgmEnabled, isBgmPlaying: () => bgmTimer !== null,
    setBgmScene, getBgmScene: () => bgmScene, getBgmScenes: () => Object.keys(BGM_SCENES),
    haptic,
    select() { tone(560, 0.085, 0, 270); },
    woolCollect() { tone(490, 0.12, 0, 810); chime([880, 1175], 0.065, 0.28); },
    decorPlace() { tone(320, 0.14, 0, 145, 0.47, 'triangle'); tone(1047, 0.36, 0.08, 1175, 0.25); },
    swap() { tone(300, 0.16, 0, 700, 0.32); },
    invalid() { chime([270, 210], 0.09, 0.16); haptic('invalid'); },
    clear(comboIndex = 0) {
      const hz = notes[Math.min(notes.length - 1, Math.max(0, comboIndex))];
      tone(hz, 0.39);
      tone(hz * 2, 0.15, 0, hz * 2, 0.12);
    },
    special() { chime([784, 988, 1175], 0.05, 0.3); haptic('special'); },
    shuffle() { chime([440, 554.37, 659.25, 880], 0.042, 0.22); tone(330, 0.18, 0, 660, 0.22); haptic('shuffle'); },
    blast() { tone(190, 0.29, 0, 58, 0.8, 'triangle'); tone(1245, 0.22, 0.06, 1400, 0.19); haptic('blast'); },
    rainbow() { [440, 554, 659, 880].forEach((hz, i) => tone(hz, 0.48, i * 0.055, hz * 2, 0.26)); haptic('blast'); },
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
      haptic(isCrit ? 'crit' : 'tap');
    },
    giftOpen(isHidden) {
      chime([659, 831, 988, 1319, 1661], 0.075, 0.51);
      if (isHidden) tone(1568, 0.8, 0.32, 2637, 0.22);
    },
    win() { chime([523.25, 659.25, 783.99, 1046.5], 0.105, 0.65); haptic('win'); },
    lose() { tone(392, 0.48, 0, 330); tone(330, 0.57, 0.18, 247); },
    sheepTap() { tone(580, 0.15, 0, 820); tone(760, 0.2, 0.095, 660); }
  };
})();
