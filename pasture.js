(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  const config = game.DATA.PASTURE_STAGE;
  const nightTime = game.DATA.PASTURE_TIMES.at(-1).id;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  function computeCoverRect(srcW, srcH, dstW, dstH) {
    if (![srcW, srcH, dstW, dstH].every(n => Number.isFinite(n) && n > 0)) {
      return { sx: 0, sy: 0, sw: Math.max(0, srcW || 0), sh: Math.max(0, srcH || 0) };
    }
    const srcRatio = srcW / srcH, dstRatio = dstW / dstH;
    if (srcRatio > dstRatio) {
      const sw = srcH * dstRatio;
      return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH };
    }
    const sh = srcW / dstRatio;
    return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh };
  }
  function clampPoint(x, y, bounds = config.bounds) {
    return { x: clamp(x, bounds.minX, bounds.maxX), y: clamp(y, bounds.minY, bounds.maxY) };
  }
  function getAffectionTier(points, levels = game.DATA.AFFECTION_LEVELS) {
    const current = Number.isFinite(points) ? Math.max(0, points) : 0;
    let index = 0;
    while (index + 1 < levels.length && current >= levels[index + 1].min) index++;
    const tier = levels[index], nextMin = levels[index+1]?.min ?? null;
    return { ...tier, current, nextMin, progress: nextMin === null ? 1 : (current-tier.min)/(nextMin-tier.min) };
  }
  function perspectiveScale(y, bounds = config.bounds) {
    return 0.84 + 0.24 * clamp((y - bounds.minY) / (bounds.maxY - bounds.minY), 0, 1);
  }
  function checkDecorOverlap(id, x, y, placedDecorations, decorDefs = game.DATA.DECORATIONS, minGap = 0.13) {
    const ground = key => Boolean(decorDefs.find(d => d.id === key)?.ground);
    return placedDecorations.some(p => p.id !== id && ground(p.id) === ground(id) &&
      Math.hypot(p.x-x, p.y-y) < minGap);
  }
  function findOpenDecorSpot(id, placed, bounds = config.bounds, defs = game.DATA.DECORATIONS) {
    for (const v of [0.32, 0.76, 0, 1]) {
      for (const u of [0.5, 0.2, 0.8, 0, 1]) {
        const x = bounds.minX + u*(bounds.maxX-bounds.minX);
        const y = bounds.minY + v*(bounds.maxY-bounds.minY);
        const clearAll = placed.every(p => p.id === id || Math.hypot(p.x-x, p.y-y) >= 0.16);
        if (clearAll && !checkDecorOverlap(id,x,y,placed,defs)) return { x, y };
      }
    }
    return clampPoint(0.5, 0.65, bounds);
  }
  function resolveSheepMood(actor, context = {}) {
    if (context.celebrating) return 'excited';
    if (context.hasWolf) return 'scared';
    if (context.hasCaptives) return 'missing';
    if (context.pastureTime === nightTime) return 'sleepy';
    if (context.pastureWeather === 'rain') {
      const behavior = game.DATA.PERSONALITIES[context.personality]?.rainBehavior;
      if (['splash', 'normal', 'observe'].includes(behavior)) return 'happy';
      return behavior === 'comfort' ? 'affectionate' : 'sleepy';
    }
    if (context.personality === 'sleepy' && actor?.state === 'nap') return 'sleepy';
    if (context.recentlyPetted || actor?.petBoostTimer > 0 || context.affection >= 60) return 'affectionate';
    return 'happy';
  }
  function formatMoodLine(moodId, targetName = '', rng = Math.random, moods = game.DATA.SHEEP_MOODS) {
    const lines = moods?.[moodId]?.lines;
    if (!lines?.length) return '';
    return lines[Math.floor(rng() * lines.length)].replaceAll('{name}', () => targetName || '伙伴');
  }
  function pickNonRepeatingLine(candidates, recentLines = [], rng = Math.random) {
    const unique = [...new Set(candidates.filter(line => typeof line === 'string' && line.trim()))];
    if (!unique.length) return '';
    const fresh = unique.filter(line => !recentLines.includes(line));
    const pool = fresh.length ? fresh : unique.filter(line => unique.length === 1 || line !== recentLines.at(-1));
    const chosen = pool[Math.floor(rng() * pool.length)];
    recentLines.push(chosen);
    recentLines.splice(0, Math.max(0, recentLines.length - 8));
    return chosen;
  }
  function buildDialoguePool(actor, options = {}) {
    const { mood = actor.mood, targetName, sheepMeta, pastureTime, pastureWeather, affection = 0,
      moodDefs = game.DATA.SHEEP_MOODS, personalityDefs = game.DATA.PERSONALITIES,
      dialogueDefs = game.DATA.PASTURE_DIALOGUES } = options;
    const lines = (moodDefs?.[mood]?.lines || []).map(line => line.replaceAll('{name}', () => targetName || '伙伴'));
    if (['excited', 'scared', 'missing'].includes(mood)) return lines;
    const sheep = sheepMeta?.[actor.id];
    const tier = affection >= 150 ? 'high' : affection >= 60 ? 'mid' : 'low';
    return lines.concat(personalityDefs[sheep?.personality]?.lines || [],
      dialogueDefs.weatherLines?.[pastureWeather] || [], dialogueDefs.timeLines?.[pastureTime] || [],
      dialogueDefs.affectionLines?.[tier] || [], sheep?.quotes || []);
  }
  function pickConversation(actors, options = {}) {
    const { sheepMeta, pastureTime, pastureWeather, hasWolf = false,
      dialogueDefs = game.DATA.PASTURE_DIALOGUES, recentConvIds = [], rng = Math.random } = options;
    const awake = actors.filter(a => a.state !== 'house_rest');
    const matches = [];
    for (const def of dialogueDefs.conversations || []) {
      if ((def.time && def.time !== pastureTime) || (def.weather && def.weather !== pastureWeather) ||
          (typeof def.wolfPresent === 'boolean' && def.wolfPresent !== hasWolf) || !def.turns?.length) continue;
      const roles = def.speakers || def.personalities;
      if (!roles) continue;
      const key = a => def.speakers ? a.id : sheepMeta?.[a.id]?.personality;
      const first = awake.find(a => key(a) === roles[0]);
      const second = awake.find(a => a !== first && key(a) === roles[1]);
      if (first && second) matches.push({ def, pair: [first, second] });
    }
    if (!matches.length) return null;
    const fresh = matches.filter(m => !recentConvIds.includes(m.def.id));
    const pool = fresh.length ? fresh : matches;
    const exact = pool.filter(m => m.def.speakers);
    const choices = exact.length ? exact : pool;
    return choices[Math.floor(rng() * choices.length)];
  }
  function triggerRescueCelebration(sim, rescuedSheepId, durationSec = 8) {
    sim.celebration = { sheepId: rescuedSheepId, timer: durationSec };
    sim.chatterCooldown = 0.6;
    const { minX, maxX, minY, maxY } = sim.bounds;
    const rescued = sim.actors.find(a => a.id === rescuedSheepId);
    const x = rescued?.tx ?? minX + (maxX-minX) * 0.44;
    const y = rescued?.ty ?? minY + (maxY-minY) * 0.62;
    const peers = sim.actors.filter(a => a !== rescued && a.state !== 'house_rest');
    // Leave the right-hand entrance clear for the returning sheep.
    peers.forEach((a, i) => {
      const angle = peers.length === 1 ? 0 : Math.PI * (i / (peers.length - 1) - 0.5);
      const p = avoidWolfPoint(x - 0.21 * Math.cos(angle), y + 0.16 * Math.sin(angle), sim.wolf, sim.bounds);
      Object.assign(a, { tx: p.x, ty: p.y, state: 'celebrate_gather', timer: durationSec,
        mood: 'excited', decorId: null, chaseTargetId: null });
    });
    return { x, y, symbol: '🎉' };
  }
  function personality(meta, id) {
    const key = meta?.[id]?.personality;
    return typeof key === 'string' ? game.DATA.PERSONALITIES[key] : key;
  }
  function sortByDepth(items) {
    return items.slice().sort((a,b) => a.y - b.y || a.id.localeCompare(b.id));
  }
  function isInWolfZone(x, y, wolf) {
    return !!wolf && (Math.hypot((x - wolf.x) / 0.28, (y - wolf.y) / 0.24) < 1 ||
      (x >= wolf.x - 0.24 && y <= wolf.y + 0.16));
  }
  function avoidWolfPoint(x, y, wolf, bounds = config.bounds) {
    const p = clampPoint(x, y, bounds);
    if (!isInWolfZone(p.x, p.y, wolf)) return p;
    // Slide to the nearer free edge of the ellipse and its upper-right extension.
    const arc = t => Math.sqrt(Math.max(0, 1 - t * t));
    const left = wolf.x - Math.max(0.24, 0.28 * arc((p.y - wolf.y) / 0.24)) - 0.002;
    const below = wolf.y + Math.max(0.16, 0.24 * arc((p.x - wolf.x) / 0.28)) + 0.002;
    if (below > bounds.maxY || (left >= bounds.minX && p.x - left <= below - p.y)) {
      return clampPoint(left, p.y, bounds);
    }
    return clampPoint(p.x, below, bounds);
  }
  function wolfPoint(bounds) {
    return {
      x: bounds.minX + (bounds.maxX - bounds.minX) * 0.74,
      y: bounds.minY + (bounds.maxY - bounds.minY) * 0.22
    };
  }
  function createWolfActor(bounds = config.bounds, rng = Math.random) {
    const { x, y } = wolfPoint(bounds);
    return { id: 'wolf', x, y, tx: x, ty: y, facing: 1, state: 'sit',
      phase: rng() * 6.28, fxCooldown: 2.2 + rng() * 2.2 };
  }
  function stepWolf(wolfActor, dt, options = {}) {
    const { bounds = config.bounds, rng = Math.random, actors = [], reducedMotion } = options;
    const a = wolfActor, fx = [];
    if (!a) return fx;
    const elapsed = clamp(dt, 0, 0.05);
    a.state = 'sit';
    a.facing = 1;
    Object.assign(a, clampPoint(a.x, a.y, bounds));
    if (!reducedMotion) {
      a.phase += elapsed * 2;
      a.fxCooldown -= elapsed;
      if (a.fxCooldown <= 0) {
        fx.push({ x: a.x, y: a.y, symbol: rng() < 0.5 ? '😈' : '💧' });
        a.fxCooldown = 3 + rng() * 3;
      }
    }
    repelSheep(a, actors, bounds, 0.26, elapsed * 4.2);
    for (const sheep of actors) {
      if (sheep.state === 'house_rest') continue;
      const inside = isInWolfZone(sheep.x, sheep.y, a);
      if (inside) Object.assign(sheep, avoidWolfPoint(sheep.x, sheep.y, a, bounds));
      if (!reducedMotion && sheep.fxCooldown <= 0 && (inside || Math.hypot(sheep.x-a.x, sheep.y-a.y) < 0.26)) {
        fx.push({ x: sheep.x, y: sheep.y, symbol: '💦' });
        sheep.fxCooldown = 2.5;
      }
    }
    return fx;
  }
  function shepherdPoint(bounds, rng) {
    return {
      x: bounds.minX + (bounds.maxX - bounds.minX) * (0.17 + rng() * 0.66),
      y: bounds.minY + (bounds.maxY - bounds.minY) * (0.30 + rng() * 0.46)
    };
  }
  function createShepherdActor(bounds = config.bounds, rng = Math.random) {
    const { x, y } = shepherdPoint(bounds, rng);
    return { id: 'shepherd', x, y, tx: x, ty: y, facing: x < 0.5 ? -1 : 1,
      state: 'pause', timer: 1.6 + rng() * 2, phase: rng() * 6.28,
      speed: 0.052 + rng() * 0.022, fxCooldown: 2 + rng() * 2 };
  }
  function greetShepherd(shepherd) {
    if (!shepherd) return null;
    Object.assign(shepherd, { state: 'wave', timer: 1.4, phase: 0 });
    return { x: shepherd.x, y: shepherd.y, symbol: '✨' };
  }
  function stepShepherd(shepherd, dt, options = {}) {
    const { bounds = config.bounds, rng = Math.random, placedDecorations = [], actors = [], reducedMotion } = options;
    const a = shepherd, fx = [];
    if (!a) return fx;
    const elapsed = clamp(dt, 0, 0.05);
    a.timer -= elapsed;
    a.fxCooldown -= elapsed;
    if (!reducedMotion) a.phase += elapsed * (a.state === 'stroll' ? 10 : a.state === 'wave' ? 14 : 2);
    if (a.state === 'stroll') {
      const dx = a.tx - a.x, dy = a.ty - a.y;
      const distance = Math.hypot(dx, dy), stride = elapsed * a.speed;
      if (dx) a.facing = dx > 0 ? -1 : 1;
      if (distance <= stride) {
        a.x = a.tx;
        a.y = a.ty;
        a.state = 'pause';
        a.timer = 2.4 + rng() * 3.2;
      } else {
        a.x += dx * stride / distance;
        a.y += dy * stride / distance;
      }
    } else {
      if (!reducedMotion && a.fxCooldown <= 0) {
        fx.push({ x: a.x, y: a.y, symbol: rng() < 0.5 ? '✨' : '🎒' });
        a.fxCooldown = 3 + rng() * 4;
      }
      if (a.timer <= 0) {
        a.state = 'pause';
        a.timer = 1;
        for (let i = 0; i < 10; i++) {
          let { x, y } = shepherdPoint(bounds, rng);
          if (Math.hypot(a.x-x, a.y-y) < 0.1) {
            x = bounds.minX + (bounds.maxX - bounds.minX) * (a.x < (bounds.minX + bounds.maxX)/2 ? 0.8 : 0.2);
          }
          if (options.wolf && Math.hypot(options.wolf.x-x, options.wolf.y-y) < 0.16) continue;
          if (placedDecorations.some(d => Math.hypot(d.x-x, d.y-y) < 0.11)) continue;
          Object.assign(a, { tx: x, ty: y, state: 'stroll' });
          break;
        }
      }
    }
    repelSheep(a, actors, bounds, 0.14, elapsed * 1.6);
    Object.assign(a, clampPoint(a.x, a.y, bounds));
    return fx;
  }
  // Grass calls only steer grazing sheep. Visitors stay on their own routes.
  function repelSheep(a, actors, bounds, radius, strength) {
    for (const sheep of actors) {
      if (sheep.state === 'house_rest') continue;
      const dx = a.x - sheep.x, dy = a.y - sheep.y, distance = Math.hypot(dx, dy);
      const push = Math.max(0, radius - distance) * strength;
      if (!push) continue;
      const offsetX = distance ? dx * push / distance : push;
      const offsetY = distance ? dy * push / distance : 0;
      Object.assign(sheep, clampPoint(sheep.x - offsetX, sheep.y - offsetY, bounds));
    }
  }
  function createSimulation({ sheepIds, placedDecorations = [], woolReadyAt, nowMs = 0,
    bounds = config.bounds, sheepMeta = {}, hasShepherd = false, hasWolf = false, rng = Math.random }) {
    const wolf = hasWolf ? createWolfActor(bounds, rng) : null;
    const actors = sheepIds.filter(Boolean).map((id, i, ids) => {
      const { x, y } = avoidWolfPoint(
        bounds.minX + (bounds.maxX - bounds.minX) * (i + 0.5) / ids.length,
        bounds.minY + (bounds.maxY - bounds.minY) * (i % 2 ? 0.78 : 0.32), wolf, bounds);
      const timer = 1 + i * 0.52 + rng(), phase = rng() * 6.28, baseSpeed = 0.075 + rng() * 0.04;
      return { id, x, y, tx: x, ty: y, facing: x < 0.5 ? -1 : 1, state: 'graze',
        mood: 'happy', petBoostTimer: 0, timer, phase, baseSpeed, speed: baseSpeed * (personality(sheepMeta,id)?.speedMul ?? 1),
        decorId: null, chaseTargetId: null, woolReady: (woolReadyAt?.[id] ?? Infinity) <= nowMs,
        fxCooldown: 0.6 + rng() * 2, socialAt: nowMs };
    });
    const shepherd = hasShepherd ? createShepherdActor(bounds, rng) : null;
    return { actors, shepherd, wolf, celebration: null, chatterCooldown: 3.5 + rng() * 2.5,
      recentLines: [], recentConvIds: [], conversation: null,
      sheepMeta, placedDecorations, bounds, rng, nowMs, woolReadyAt };
  }
  function enterReturningActor(sim, sheepId) {
    const a = sim.actors.find(actor => actor.id === sheepId);
    if (!a) return null;
    const { minX, maxX, minY, maxY } = sim.bounds;
    const y = minY + (maxY - minY) * 0.62;
    Object.assign(a, { x: maxX, y, tx: minX + (maxX - minX) * 0.44, ty: y, facing: 1,
      state: 'returning', timer: 3.2, decorId: null, chaseTargetId: null });
    return { x: a.x, y, symbol: '✨' };
  }
  function petActor(sim, id) {
    const a = sim.actors.find(actor => actor.id === id);
    if (!a) return null;
    Object.assign(a, { state: 'excited', petBoostTimer: 10, timer: 1.25, phase: 0, decorId: null, chaseTargetId: null });
    return { x: a.x, y: a.y, symbol: '💕' };
  }
  function nearest(sim, x, y, meta, sheepAffection = {}) {
    const distance = a => {
      const eager = sheepAffection?.[a.id] >= 60 || a.mood === 'affectionate' || a.petBoostTimer > 0;
      return Math.hypot(a.x - x, a.y - y) / (personality(meta,a.id)?.callPriority || 1) / (eager ? 1.8 : 1);
    };
    return sim.actors.filter(a => a.state !== 'returning' && a.state !== 'excited' && a.state !== 'house_rest').sort((a,b) => distance(a) - distance(b));
  }
  function direct(a, x, y, bounds, wolf, decorId = null) {
    const p = avoidWolfPoint(x, y, wolf, bounds);
    Object.assign(a, { tx: p.x, ty: p.y, decorId, chaseTargetId: null, timer: 0, state: decorId ? 'to_decor' : 'walk' });
  }
  function callActorsTo(sim, x, y, bounds = sim.bounds, sheepMeta = sim.sheepMeta, wolf = sim.wolf, sheepAffection = {}) {
    const p = avoidWolfPoint(x, y, wolf, bounds);
    const list = nearest(sim, p.x, p.y, sheepMeta, sheepAffection).slice(0, 2);
    const gap = list.length === 2 ? Math.min(0.15, bounds.maxX - bounds.minX) : 0;
    const left = clamp(p.x - gap/2, bounds.minX, bounds.maxX - gap);
    list.sort((a,b) => a.x-b.x).forEach((a,i) => direct(a, left + i*gap, p.y, bounds, wolf));
    return list.map(a => a.id);
  }
  function inspect(a, d, bounds, wolf) {
    const sign = d.x > (bounds.minX + bounds.maxX)/2 ? -1 : 1;
    direct(a, d.id === 'house' ? d.x : d.x + sign * 0.115, d.y + 0.035, bounds, wolf, d.id);
  }
  function attractToDecor(sim, decor, bounds = sim.bounds) {
    const a = nearest(sim, decor.x, decor.y)[0];
    if (!a) return null;
    inspect(a, decor, bounds, sim.wolf);
    return a.id;
  }
  const calm = a => a.state === 'graze' || a.state === 'walk';
  function stepSimulation(sim, dt, options = {}) {
    const elapsed = clamp(dt, 0, 0.05);
    const { bounds = sim.bounds, sheepMeta = sim.sheepMeta, rng = sim.rng, nowMs = sim.nowMs + elapsed * 1000, reducedMotion = false,
      placedDecorations = sim.placedDecorations, woolReadyAt = sim.woolReadyAt, pastureTime = 'morning',
      pastureId = 'meadow', pastureWeather = 'clear', wolf = sim.wolf,
      capturedNames = [], rescuedName = '', sheepAffection = {}, moodDefs = game.DATA.SHEEP_MOODS,
      dialogueDefs = game.DATA.PASTURE_DIALOGUES,
      socialDistance = config.socialDistance, socialCooldownMs = config.socialCooldownMs } = options;
    const { actors } = sim, fx = [];
    const timerStep = reducedMotion ? Math.max(0, (nowMs - sim.nowMs)/1000) : elapsed;
    sim.chatterCooldown -= timerStep;
    if (sim.celebration) {
      sim.celebration.timer -= timerStep;
      if (sim.celebration.timer <= 0) sim.celebration = null;
    }
    Object.assign(sim, { sheepMeta, nowMs, placedDecorations, woolReadyAt });
    function emit(a, symbol) { fx.push({ x: a.x, y: a.y, symbol }); }
    function rest(a) {
      Object.assign(a, { state: 'graze', decorId: null, chaseTargetId: null, timer: 2 + rng()*3, fxCooldown: 0.8 + rng() });
    }
    const worried = a => a.mood === 'scared' || a.mood === 'missing';
    function approachPeer(a, hiding, preferred = []) {
      const peers = actors.filter(b => b !== a && b.state !== 'house_rest');
      const favorites = peers.filter(b => preferred.includes(sheepMeta[b.id]?.personality));
      const distance = b => Math.hypot(a.x-b.x, a.y-b.y);
      const peer = (favorites.length ? favorites : peers).sort((b,c) => distance(b)-distance(c))[0];
      if (!peer) return false;
      const offset = hiding ? -0.08 : a.x <= peer.x ? -0.09 : 0.09;
      direct(a, peer.x + offset, peer.y + (hiding ? 0.02 : 0), bounds, wolf);
      a.facing = offset < 0 ? -1 : 1;
      emit(a, hiding ? '💦' : '💕');
      return true;
    }
    function rainActivity(a, behavior) {
      switch (behavior) {
        case 'splash':
          Object.assign(a, { state: 'puddle_hop', timer: 1.6, phase: 0 });
          emit(a, '💧');
          break;
        case 'shelter': {
          const house = placedDecorations.find(d => d.id === 'house');
          if (house) inspect(a, house, bounds, wolf);
          else rest(a);
          break;
        }
        case 'comfort': return approachPeer(a, false);
        case 'nap':
          if (rng() >= 0.85) return false;
          Object.assign(a, { state: 'nap', timer: 3.4 + rng()*2 });
          emit(a, '💤');
          break;
        case 'observe':
          rest(a);
          emit(a, rng() < 0.5 ? '✨' : '💧');
          break;
        default: return false;
      }
      return true;
    }
    function wolfActivity(a, behavior) {
      const width = bounds.maxX - bounds.minX, height = bounds.maxY - bounds.minY;
      if (behavior === 'hide' && approachPeer(a, true, ['brave', 'clingy'])) return;
      if (behavior === 'comfort' && approachPeer(a, false, ['timid'])) return;
      if (behavior === 'guard' || behavior === 'watch') {
        const guard = behavior === 'guard';
        direct(a, bounds.minX + width * (guard ? 0.44 : 0.24),
          bounds.minY + height * (guard ? 0.54 : 0.52), bounds, wolf);
        a.facing = -1;
        emit(a, guard ? '🛡️' : '⭐');
        return;
      }
      direct(a, bounds.minX + rng() * width * 0.44,
        bounds.minY + (0.45 + rng() * 0.50) * height, bounds, wolf);
      if (behavior === 'dart') {
        a.state = 'nervous_dart';
        emit(a, '💦');
      }
    }
    function grazeActivity(a) {
      const personalityId = sheepMeta?.[a.id]?.personality;
      const nap = 0.12 + (a.mood === 'sleepy' ? 0.22 : 0) + (personalityId === 'sleepy' ? 0.22 : 0) +
        (pastureTime === nightTime || (pastureWeather === 'rain' && a.mood === 'sleepy') ? 0.16 : 0);
      const playful = ['lively', 'clingy'].includes(personalityId) && pastureWeather === 'clear';
      const roll = rng();
      if (roll < nap) {
        Object.assign(a, { state: 'nap', timer: 3.4 + rng()*2 });
        emit(a, '💤');
      } else if (!worried(a) && roll < nap + (playful ? 0.32 : 0.13)) {
        Object.assign(a, { state: 'roll', timer: 1.4, phase: 0 });
        emit(a, '🌼');
      } else if (a.mood === 'happy' && pastureWeather === 'clear' && roll >= 0.55 && roll < 0.7) {
        Object.assign(a, { state: 'butterfly_hop', timer: 1.6, phase: 0 });
        emit(a, pastureId === 'orchard' ? '🐝' : '🦋');
      } else return false;
      return true;
    }
    function aim(a, x, y) {
      const target = avoidWolfPoint(x, y, wolf, bounds);
      a.tx = target.x;
      a.ty = target.y;
    }
    function runTo(a) {
      const angle = rng() * Math.PI * 2;
      const dx = Math.cos(angle)*0.27, dy = Math.sin(angle)*0.27;
      // Turn back into the pasture instead of running in place at a corner.
      const p = clampPoint(a.x + dx, a.y + dy, bounds);
      const target = Math.hypot(p.x-a.x, p.y-a.y) < 0.1 ? clampPoint(a.x-dx, a.y-dy, bounds) : p;
      aim(a, target.x, target.y);
    }
    function meet(a, b) {
      const roll = rng(), mid = { x: (a.x+b.x)/2, y: (a.y+b.y)/2 };
      a.socialAt = b.socialAt = nowMs + socialCooldownMs;
      if (roll < 0.45) {
        const gap = Math.min(0.075, (bounds.maxX - bounds.minX)/2);
        const x = bounds.minX + gap + rng()*(bounds.maxX - bounds.minX - 2*gap);
        const y = bounds.minY + rng()*(bounds.maxY - bounds.minY);
        const offset = a.x <= b.x ? gap : -gap;
        a.state = b.state = 'pair_walk';
        a.timer = b.timer = 6;
        aim(a, x-offset, y);
        aim(b, x+offset, y);
        emit(mid, '🎶');
      } else if (roll < 0.70 && !worried(a) && !worried(b)) {
        const timer = 2.6 + rng();
        Object.assign(a, { state: 'chase', timer, chaseTargetId: null });
        Object.assign(b, { state: 'chase', timer, chaseTargetId: a.id });
        aim(b, a.x, a.y);
        runTo(a);
        emit(mid, '💨');
      } else {
        a.state = b.state = 'social';
        a.timer = b.timer = 1.9;
        a.facing = b.x >= a.x ? -1 : 1;
        b.facing = -a.facing;
        emit(mid, '💕');
      }
    }
    for (const a of actors) {
      a.petBoostTimer = Math.max(0, (a.petBoostTimer || 0) - timerStep);
      const wasScared = a.mood === 'scared';
      a.mood = resolveSheepMood(a, { hasWolf: Boolean(wolf), hasCaptives: capturedNames.length > 0,
        celebrating: Boolean(sim.celebration), pastureTime, pastureWeather, affection: sheepAffection?.[a.id],
        recentlyPetted: a.petBoostTimer > 0, personality: sheepMeta?.[a.id]?.personality });
      const traits = personality(sheepMeta, a.id);
      const nightActive = pastureTime === nightTime && sheepMeta?.[a.id]?.personality === 'mystic';
      a.speed = a.baseSpeed * (traits?.speedMul ?? 1) * (nightActive ? 1.18 : 1) * (a.mood === 'missing' ? 0.78 : 1);
      a.woolReady = (woolReadyAt?.[a.id] ?? Infinity) <= nowMs;
      a.timer = Math.max(0, a.timer - timerStep);
      a.fxCooldown -= timerStep;
      const decor = placedDecorations.find(d => d.id === a.decorId);
      if (a.decorId && !decor) rest(a);
      if (a.state === 'house_rest') {
        Object.assign(a, clampPoint(decor.x, decor.y + 0.035, bounds));
        if (!a.timer) {
          rest(a);
          emit(a, '✨');
        }
        continue;
      }
      if (a.mood === 'scared' && traits?.wolfBehavior === 'startled' && a.state === 'nap') {
        Object.assign(a, { state: 'alert_look', timer: 2, phase: 0 });
        emit(a, '❗');
        continue;
      }
      if (a.state === 'alert_look') {
        a.phase += elapsed * 8;
        a.facing = Math.floor(a.timer * 3) % 2 ? 1 : -1;
        if (!a.timer || !wolf) rest(a);
        continue;
      }
      if (a.mood === 'scared' && !wasScared && traits?.wolfBehavior && calm(a) && !reducedMotion) {
        wolfActivity(a, traits.wolfBehavior);
        continue;
      }
      const gathering = a.state === 'celebrate_gather';
      if ((!sim.celebration && (gathering || a.state === 'celebrate')) ||
          (worried(a) && ['roll', 'chase', 'butterfly_hop'].includes(a.state))) {
        rest(a);
        continue;
      }
      if (a.state === 'celebrate') {
        a.phase += elapsed * 13;
        if (!reducedMotion && a.fxCooldown <= 0) {
          emit(a, rng() < 0.5 ? '🎉' : '💕');
          a.fxCooldown = 1.5 + rng() * 1.5;
        }
        continue;
      }
      const chasing = a.state === 'chase', paired = a.state === 'pair_walk';
      if ((chasing || paired) && !a.timer) {
        rest(a);
        continue;
      }
      if (chasing && a.chaseTargetId) {
        const runner = actors.find(b => b.id === a.chaseTargetId);
        if (runner?.state !== 'chase') {
          rest(a);
          continue;
        }
        aim(a, runner.x, runner.y);
      }
      const returning = a.state === 'returning';
      const darting = a.state === 'nervous_dart';
      if (darting && !wolf) {
        rest(a);
        continue;
      }
      if (darting || gathering || returning || a.state === 'walk' || a.state === 'to_decor' || paired || chasing) {
        if (decor) inspect(a, decor, bounds, wolf);
        const dx = a.tx - a.x, dy = a.ty - a.y, distance = Math.hypot(dx,dy);
        const speed = gathering || darting ? 0.17 : returning ? 0.24 : paired ? 0.12 : chasing ? (a.chaseTargetId ? 0.19 : 0.16) : a.speed;
        const stride = reducedMotion ? distance : elapsed * speed;
        if (a.mood === 'scared' && ['guard', 'watch'].includes(traits?.wolfBehavior)) a.facing = -1;
        else if (Math.abs(dx) > 0.001) a.facing = dx > 0 ? -1 : 1;
        a.phase += elapsed * (chasing ? 17 : paired ? 13 : 10);
        // A friend may already occupy the destination. Finish the approach
        // beside them instead of continually walking against separation.
        const crowded = !gathering && !returning && !chasing && !paired && decor?.id !== 'house' && distance < 0.13 && actors.some(b => b !== a &&
          Math.hypot(b.x-a.tx, b.y-a.ty) < 0.12);
        if (distance <= stride + 0.001 || crowded || (returning && !a.timer)) {
          if (!crowded) {
            a.x = a.tx;
            a.y = a.ty;
          }
          if (gathering) {
            a.state = 'celebrate';
            a.timer = Math.max(1.5, sim.celebration?.timer || 2);
            a.fxCooldown = 1.5;
            emit(a, '🎉');
          } else if (returning) {
            a.state = 'excited';
            a.timer = 1.4;
            emit(a, '💕');
            emit(a, '✨');
          } else if (chasing) {
            if (!a.chaseTargetId) runTo(a);
          } else if (decor?.id === 'house') {
            a.state = 'house_rest';
            a.timer = 3.6;
            emit(a, '💤');
          } else if (decor) {
            a.state = 'decor_idle';
            a.timer = 3;
            a.facing = decor.x > a.x ? -1 : 1;
            emit(a, decor.fx ?? game.DATA.DECORATIONS.find(d => d.id === decor.id)?.fx ?? '✨');
          } else rest(a);
        } else {
          a.x += dx * stride / distance;
          a.y += dy * stride / distance;
        }
      } else {
        a.phase += elapsed * (a.state === 'excited' || a.state === 'butterfly_hop' || a.state === 'puddle_hop' ? 13 : 2);
        if (!reducedMotion && a.state === 'graze' && a.fxCooldown <= 0) {
          const local = pastureId === 'orchard' ? (rng() < 0.5 ? '🍎' : '🐝') : '🍀';
          if (a.mood === 'missing' && rng() < 0.5) a.facing = -1;
          const moodFx = a.mood !== 'happy' && moodDefs?.[a.mood]?.fx;
          emit(a, moodFx || (nightActive ? '⭐' : traits?.idleFx && rng() < 0.35 ? traits.idleFx : local));
          a.fxCooldown = nightActive ? 2 + rng() * 1.5 : 3 + rng()*2;
        }
        if (a.timer <= 0) {
          if (reducedMotion || ['excited','social','nap','roll','butterfly_hop','puddle_hop'].includes(a.state)) rest(a);
          else if (a.mood === 'scared') wolfActivity(a, traits?.wolfBehavior);
          else if (a.state === 'graze' && pastureWeather === 'rain' && !wolf && !sim.celebration &&
              rainActivity(a, traits?.rainBehavior)) continue;
          else if (a.state === 'graze' && placedDecorations.length && rng() < 0.4) {
            const favorites = placedDecorations.filter(d => traits?.preferredDecor?.includes(d.id));
            const others = placedDecorations.filter(d => !favorites.includes(d));
            const pool = favorites.length && (!others.length || rng() < 0.7) ? favorites : others;
            inspect(a, pool[Math.floor(rng() * pool.length)], bounds, wolf);
          } else if (a.state !== 'graze' || !grazeActivity(a)) {
            direct(a, bounds.minX + rng()*(bounds.maxX-bounds.minX),
              bounds.minY + rng()*(bounds.maxY-bounds.minY), bounds, wolf);
          }
        }
      }
    }
    for (let i = 0; i < actors.length; i++) {
      for (let j = i + 1; j < actors.length; j++) {
        const a = actors[i], b = actors[j];
        if (a.state === 'house_rest' || b.state === 'house_rest') continue;
        const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx,dy);
        if (!reducedMotion && !wolf && distance <= socialDistance && calm(a) && calm(b) && nowMs >= Math.max(a.socialAt,b.socialAt)) {
          meet(a, b);
        }
        const push = Math.max(0, 0.145 - distance) * (reducedMotion ? 0.5 : elapsed * 2);
        if (push) {
          const px = distance ? dx * push / distance : push, py = distance ? dy * push / distance : 0;
          Object.assign(a, clampPoint(a.x-px, a.y-py, bounds));
          Object.assign(b, clampPoint(b.x+px, b.y+py, bounds));
        }
      }
    }
    if (sim.shepherd) fx.push(...stepShepherd(sim.shepherd, elapsed,
      { bounds, rng, actors, placedDecorations, reducedMotion, wolf }));
    if (wolf) fx.push(...stepWolf(wolf, elapsed, { bounds, rng, actors, reducedMotion }));
    let chatter = null;
    function speak(a, text, isConversation) {
      chatter = { actorId: a.id, speakerName: sheepMeta?.[a.id]?.name || '', x: a.x, y: a.y,
        mood: a.mood, icon: moodDefs?.[a.mood]?.icon || '😊', text, isConversation };
    }
    function nextTurn() {
      const scene = sim.conversation;
      const turn = scene.def.turns[scene.index++];
      scene.pair.forEach((a, i) => {
        if (wolf && ['guard', 'watch'].includes(personality(sheepMeta, a.id)?.wolfBehavior)) return;
        a.facing = scene.pair[1-i].x > a.x ? -1 : 1;
      });
      speak(scene.pair[turn.speaker], turn.text, true);
      if (scene.index < scene.def.turns.length) scene.timer = 2.8;
      else {
        sim.conversation = null;
        sim.chatterCooldown = 7 + rng() * 3;
      }
    }
    if (sim.conversation) {
      const scene = sim.conversation;
      if (reducedMotion || sim.celebration || scene.pair.some(a => !actors.includes(a) || a.state === 'house_rest')) {
        sim.conversation = null;
      } else {
        scene.timer -= timerStep;
        if (scene.timer <= 1e-9) nextTurn();
      }
    } else if (!reducedMotion && actors.length && sim.chatterCooldown <= 0) {
      const match = !sim.celebration && actors.length >= 2 && rng() < 0.42 &&
        pickConversation(actors, { sheepMeta, pastureTime, pastureWeather, hasWolf: Boolean(wolf),
          dialogueDefs, recentConvIds: sim.recentConvIds, rng });
      if (match) {
        sim.recentConvIds.push(match.def.id);
        if (sim.recentConvIds.length > 3) sim.recentConvIds.shift();
        sim.conversation = { ...match, index: 0, timer: 0 };
        nextTurn();
      } else {
        const awake = actors.filter(a => a.state !== 'house_rest');
        const peers = sim.celebration ? awake.filter(a => a.id !== sim.celebration.sheepId) : awake;
        const speakers = peers.length ? peers : awake;
        if (speakers.length) {
          const speaker = speakers[Math.floor(rng() * speakers.length)];
          const targetName = sim.celebration ? rescuedName : capturedNames[0] || '';
          const pool = buildDialoguePool(speaker, { targetName, sheepMeta, pastureTime, pastureWeather,
            affection: sheepAffection?.[speaker.id], moodDefs, dialogueDefs });
          speak(speaker, pickNonRepeatingLine(pool, sim.recentLines, rng), false);
          sim.chatterCooldown = sim.celebration ? 3.2 : 6.5 + rng() * 3.5;
        }
      }
    }
    return { actors, fx, chatter };
  }
  function wrapCanvasText(text, maxUnits = 13) {
    const chars = [...String(text ?? '').replace(/\s+/g, ' ').trim()];
    if (!chars.length) return [];
    const lines = [];
    let current = '', units = 0;
    const widthOf = ch => ch.charCodeAt(0) <= 0x7f ? 0.55 : 1;
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const w = widthOf(ch);
      if (units > 0 && units + w > maxUnits) {
        if (lines.length === 2) {
          const glyphs = [...current];
          lines.push((glyphs.length > 1 ? glyphs.slice(0, -1).join('') : current) + '…');
          return lines;
        }
        lines.push(current);
        current = ch;
        units = w;
      } else {
        current += ch;
        units += w;
      }
    }
    if (current) lines.push(current);
    return lines;
  }
  game.Pasture = { computeCoverRect, wrapCanvasText, pickNonRepeatingLine, buildDialoguePool, pickConversation,
    resolveSheepMood, formatMoodLine, triggerRescueCelebration,
    isInWolfZone, avoidWolfPoint, enterReturningActor, createWolfActor, stepWolf, createShepherdActor, greetShepherd, stepShepherd,
    getAffectionTier, perspectiveScale, checkDecorOverlap, findOpenDecorSpot,
    clampPoint, sortByDepth, createSimulation, stepSimulation, petActor, callActorsTo, attractToDecor };
})();
