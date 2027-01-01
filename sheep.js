(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};

  function sanitizeNickname(raw, maxLen = game.DATA.PROFILE_CONFIG.maxNicknameLength) {
    if (typeof raw !== 'string') return '';
    const name = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
    return [...name].slice(0, maxLen).join('');
  }
  function formatSheepDisplayName(sheep, save) {
    const nick = save?.sheepRecords?.[sheep.id]?.nickname;
    return nick ? sheep.name + ' · ' + nick : sheep.name;
  }
  function formatSheepShortName(sheep, save) {
    return save?.sheepRecords?.[sheep.id]?.nickname || sheep.name;
  }
  function computeCompanionDays(unlockedAt, nowMs = Date.now()) {
    if (!Number.isFinite(unlockedAt) || !Number.isFinite(nowMs) || unlockedAt < 0 || unlockedAt > nowMs) return 1;
    function midnight(ms) {
      const d = new Date(ms);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    }
    const days = Math.round((midnight(nowMs) - midnight(unlockedAt)) / 86400000);
    return Number.isFinite(days) ? Math.max(1, days + 1) : 1;
  }
  function buildSheepProfile(sheep, catalog, save, affectionTier, moodDef, nowMs = Date.now()) {
    const { PERSONALITIES, PROFILE_CONFIG } = game.DATA;
    const item = save.sheepInventory?.[sheep.id];
    const record = save.sheepRecords?.[sheep.id];
    const friend = catalog.find(s => s.id === sheep.bestFriendId);
    const bestFriend = friend ? { id: friend.id, name: friend.name,
      displayName: formatSheepDisplayName(friend, save), owned: Boolean(save.sheepInventory?.[friend.id]) } : null;
    const stories = (sheep.stories || []).map(({ level, title, text }) =>
      ({ level, title, text, unlocked: affectionTier.level >= level }));
    const signatureLine = moodDef?.lines?.[0]?.replaceAll('{name}', '伙伴') || sheep.quote;
    return {
      displayName: formatSheepDisplayName(sheep, save), shortName: formatSheepShortName(sheep, save),
      nickname: record?.nickname || '', personalityName: PERSONALITIES[sheep.personality]?.name || '',
      moodIcon: moodDef?.icon || '😴', moodLabel: moodDef?.label || '仓库休息', affectionTier,
      companionDays: computeCompanionDays(item?.unlockedAt, nowMs), bestFriend, favoriteFood: sheep.favoriteFood,
      battles: record?.battles || 0, pets: record?.pets || 0, rescueBadges: item?.rescueBadges || 0,
      hasBestFriendBadge: affectionTier.level >= (PROFILE_CONFIG.bestFriendBadgeLevel || 5), stories, signatureLine
    };
  }
  function computePastureStats(catalog, decorations, levels, save) {
    const { wolfDefends = 0, wolfRescues = 0, maxCombo = 0, levelsCleared = 0 } = save.stats || {};
    // Captured sheep remain part of the collection.
    return { wolfDefends, wolfRescues, maxCombo, levelsCleared,
      sheepOwned: catalog.filter(s => save.sheepInventory?.[s.id]).length, sheepTotal: catalog.length,
      decorOwned: decorations.filter(d => save.decorOwned?.includes(d.id)).length, decorTotal: decorations.length,
      totalStars: levels.reduce((sum, level) => sum + (save.levelStars?.[level.id] || 0), 0), maxStars: levels.length * 3 };
  }

  function getGrazingSheep(catalog, save) {
    const slots = new Set([...(save.pastureSlots || []), ...(save.orchardSlots || []), ...(save.forestSlots || []), ...(save.starlightSlots || [])]);
    return catalog.filter(s => slots.has(s.id) && save.sheepInventory[s.id]?.status === 'owned');
  }
  function getActiveCompanion(catalog, save) {
    return getGrazingSheep(catalog, save).find(s => s.id === save.activeSheepId) ?? null;
  }
  function computePastureBonus(catalog, save, pastureConfig) {
    const herd = getGrazingSheep(catalog, save);
    const grazingCount = herd.length;
    const counted = Math.min(grazingCount, pastureConfig.maxBonusSheep ?? 5);
    const activeSynergies = pastureConfig.synergies.filter(rule =>
      herd.filter(s => s.tags.includes(rule.tag)).length >= rule.minCount);
    const total = key => activeSynergies.reduce((sum, rule) => sum + (rule.effect[key] || 0), 0);
    return {
      grazingCount, activeSynergies,
      scoreRatio: counted * pastureConfig.scoreBonusPerSheep + total('scoreBonus'),
      battlePointsRatio: counted * pastureConfig.battlePointsPerSheep,
      wolfExtraMoves: total('wolfExtraMoves')
    };
  }

  function createSkillRuntime(companion) {
    if (!companion) return null;
    const { type, name, desc, params } = companion.skill;
    const isActive = type === 'clear_line' || type === 'clear_color';
    return { type, name, desc, isActive, charge: 0, maxCharge: params.charge || 0,
      uses: 0, maxUses: params.maxUses || 0, ready: false };
  }
  function chargeSkill(runtime, clearedCount) {
    if (!runtime) return null;
    const canCharge = runtime.isActive && runtime.uses < runtime.maxUses;
    const charge = canCharge ? Math.min(runtime.maxCharge, runtime.charge + clearedCount) : 0;
    return { ...runtime, charge, ready: canCharge && charge >= runtime.maxCharge };
  }
  function consumeSkillUse(runtime) {
    if (!runtime?.ready) return runtime;
    return { ...runtime, charge: 0, uses: runtime.uses + 1, ready: false };
  }
  const paramsFor = (companion, type) => companion?.skill?.type === type ? companion.skill.params : null;
  const unfinished = goals => (goals || []).filter(g => g.type === 'collect' && g.current < g.target);

  function getOpeningExtraMoves(companion, pastureBonus, kind) {
    const extra = paramsFor(companion, 'extra_moves')?.moves || 0;
    return extra + (['defense','rescue'].includes(kind) ? pastureBonus?.wolfExtraMoves || 0 : 0);
  }
  function mergeSpawnBias(pityBias, companion, goalProgress) {
    const params = paramsFor(companion, 'boost_goal_tile');
    const boostTypes = unfinished(goalProgress).map(g => g.tile);
    if (!params || !boostTypes.length) return pityBias;
    const boostFactor = Math.min(params.maxFactor, (pityBias?.boostFactor ?? 1) * params.factor);
    return { boostTypes, boostFactor };
  }
  function getScoreMultiplier(companion, pastureBonus) {
    return 1 + (pastureBonus?.scoreRatio || 0) + (paramsFor(companion, 'score_boost')?.ratio || 0);
  }
  function getWolfDamageMultiplier(companion, goalProgress) {
    return 1 + (paramsFor(companion, 'score_boost')?.wolfDamageRatio || 0) +
      (paramsFor(companion, 'boost_goal_tile')?.fallbackWolfRatio || 0);
  }
  function getMudBonusAddon(companion, goalProgress) {
    return unfinished(goalProgress).length ? 0 : paramsFor(companion, 'boost_goal_tile')?.fallbackMudBonus || 0;
  }

  function pickSkillTarget(board, skill, goalProgress, rng = Math.random) {
    if (skill?.type === 'clear_line') {
      const { axis } = skill.params;
      const lines = axis === 'row' ? board : board[0].map((_,c) => board.map(row => row[c]));
      let best = null, layers = -1, size = 0;
      lines.forEach((line, index) => {
        const tiles = line.filter(t => !t.blocked);
        const weight = tiles.reduce((sum,t) => sum + (t.mud || 0) + (t.ice || 0) + (t.crate || 0), 0);
        if (tiles.length && (weight > layers || (weight === layers && tiles.length > size))) {
          best = { type: skill.type, axis, index };
          layers = weight;
          size = tiles.length;
        }
      });
      return best;
    }
    if (skill?.type !== 'clear_color') return null;
    const counts = new Map();
    for (const t of board.flat()) {
      if (!t.blocked && !(t.crate > 0) && t.type && t.type !== 'rainbow' && t.special !== 'rainbow')
        counts.set(t.type, (counts.get(t.type) || 0) + 1);
    }
    const targets = unfinished(goalProgress).map(g => g.tile).filter(t => counts.has(t));
    const pool = targets.length ? targets : [...counts.keys()];
    if (!pool.length) return null;
    const max = Math.max(...pool.map(t => counts.get(t)));
    const tied = pool.filter(t => counts.get(t) === max);
    return { type: skill.type, color: tied.length === 1 ? tied[0] : tied[Math.floor(rng()*tied.length)] };
  }

  function pickStarterSheep(catalog, config = game.DATA.ONBOARDING_CONFIG) {
    return catalog.find(s => s.rarity === 'normal' && s.skill?.type === config.starterSkillType) ||
      catalog.find(s => s.rarity === 'normal') || catalog[0] || null;
  }

  function getOnboardingStep(save) {
    const guide = save.onboarding;
    if (guide?.dismissed || guide?.rewardClaimed) return null;
    const grazingCount = [...(save.pastureSlots || []), ...(save.orchardSlots || []), ...(save.forestSlots || []), ...(save.starlightSlots || [])].filter(Boolean).length;
    if (!save.starterSheepClaimed && !Object.keys(save.sheepInventory || {}).length) return 'clear_l1';
    if (!grazingCount) return 'place_sheep';
    if (!guide?.petted || !guide?.harvested) return 'interact';
    return guide.battledWithCompanion ? 'complete' : 'play_l2';
  }

  function pickCompanionCheer(companion, event, context = {}, config = game.DATA.COMPANION_CHEERS, rng = Math.random) {
    if (!companion || !config?.byEvent) return null;
    const emotes = { start: '🎵', wolfStart: '🔥', combo: '✨', interrupt: '⚡', skillReady: '🌟',
      skillCast: '💥', lowMoves: '💪', invalid: '🍀', idle: '💡', tap: '💕' };
    const rt = context.skillRuntime;
    const pLines = config.byPersonality?.[companion.personality] || [];
    let raw = [];
    if (event === 'tap') {
      if (rt?.isActive && !rt.ready) {
        if (rt.uses >= rt.maxUses) raw = [...(config.byEvent.tapExhausted || []), ...pLines];
        else {
          const left = Math.max(1, (rt.maxCharge || 1) - (rt.charge || 0));
          raw = [...(config.byEvent.tapCharging || []).map(s => s.replaceAll('{left}', String(left))), ...pLines];
        }
      } else {
        raw = [...(config.byEvent.tap || []), ...pLines, ...(companion.quotes || []).slice(0, 3)];
      }
    } else if (event === 'skillCast') {
      const skillName = rt?.name || companion.skill?.name || '伙伴技能';
      raw = (config.byEvent.skillCast || []).map(s => s.replaceAll('{skill}', skillName));
    } else {
      raw = config.byEvent[event] || config.byEvent.tap || [];
    }
    const unique = [...new Set(raw.filter(Boolean))];
    if (!unique.length) return null;
    const recent = new Set(context.recentLines || []);
    const fresh = unique.filter(line => !recent.has(line));
    const pool = fresh.length ? fresh : unique;
    return { text: pool[Math.floor(rng() * pool.length)], emote: emotes[event] || '✨' };
  }

  function formatSkillBadge(sheep, mode = 'level') {
    if (!sheep?.skill) return '';
    const { type, name, params: p = {} } = sheep.skill;
    if (type === 'extra_moves') return '+' + (p.moves || 1) + '步';
    if (type === 'clear_line') return (p.axis === 'col' ? '清列' : '清行') + '×' + (p.maxUses || 1);
    if (type === 'clear_color') return '清色×' + (p.maxUses || 1);
    if (type === 'score_boost') {
      return mode === 'wolf'
        ? '狼伤+' + Math.round((p.wolfDamageRatio || 0) * 100) + '%'
        : '得分+' + Math.round((p.ratio || 0) * 100) + '%';
    }
    if (type === 'boost_goal_tile') {
      return mode === 'wolf'
        ? '狼伤+' + Math.round((p.fallbackWolfRatio || 0) * 100) + '%'
        : '目标↑';
    }
    return name || '';
  }

  function recommendCompanion(grazingSheep, context = {}) {
    if (!Array.isArray(grazingSheep) || grazingSheep.length < 2) return null;
    const scoreOf = sheep => {
      const { type, params: p = {} } = sheep?.skill || {};
      if (context.mode === 'wolf') {
        if (context.hasCage || context.hasShield) {
          if (type === 'clear_line') return 100 + (p.maxUses || 1) * 5;
          if (type === 'clear_color') return 95;
          if (type === 'score_boost') return 85 + (p.wolfDamageRatio || 0) * 100;
          if (type === 'extra_moves') return 75 + (p.moves || 1) * 10;
          if (type === 'boost_goal_tile') return 60 + (p.fallbackWolfRatio || 0) * 100;
          return 0;
        }
        if (type === 'score_boost') return 100 + (p.wolfDamageRatio || 0) * 100;
        if (type === 'clear_color') return 90;
        if (type === 'clear_line') return 88;
        if (type === 'extra_moves') return 80 + (p.moves || 1) * 10;
        if (type === 'boost_goal_tile') return 70 + (p.fallbackWolfRatio || 0) * 100;
        return 0;
      }
      const hasCollect = Boolean(context.hasCollect);
      const hasObstacles = Boolean(context.hasObstacles);
      if (hasObstacles && !hasCollect) {
        return ({ clear_line: 100, extra_moves: 90, clear_color: 85, score_boost: 75, boost_goal_tile: 65 })[type] || 0;
      }
      if (hasCollect && hasObstacles) {
        return ({ clear_line: 96, boost_goal_tile: 94, clear_color: 92, extra_moves: 88, score_boost: 80 })[type] || 0;
      }
      if (hasCollect) {
        return ({ boost_goal_tile: 100, clear_color: 92, extra_moves: 88, score_boost: 82, clear_line: 76 })[type] || 0;
      }
      return ({ extra_moves: 95, score_boost: 90, clear_line: 85, clear_color: 82, boost_goal_tile: 75 })[type] || 0;
    };
    let best = null, bestScore = -1;
    for (const s of grazingSheep) {
      const sc = scoreOf(s);
      if (sc > bestScore) { bestScore = sc; best = s; }
    }
    return best?.id || null;
  }

  game.Sheep = { sanitizeNickname, formatSheepDisplayName, formatSheepShortName, computeCompanionDays,
    buildSheepProfile, computePastureStats, pickStarterSheep, getOnboardingStep, getGrazingSheep, getActiveCompanion, computePastureBonus, createSkillRuntime,
    chargeSkill, consumeSkillUse, getOpeningExtraMoves, mergeSpawnBias, getScoreMultiplier,
    getWolfDamageMultiplier, getMudBonusAddon, pickSkillTarget, pickCompanionCheer,
    formatSkillBadge, recommendCompanion };
})();
