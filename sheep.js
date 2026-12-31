(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};

  function getGrazingSheep(catalog, save) {
    const slots = new Set([...(save.pastureSlots || []), ...(save.orchardSlots || [])]);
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
        const mud = tiles.reduce((sum,t) => sum + (t.mud || 0), 0);
        if (tiles.length && (mud > layers || (mud === layers && tiles.length > size))) {
          best = { type: skill.type, axis, index };
          layers = mud;
          size = tiles.length;
        }
      });
      return best;
    }
    if (skill?.type !== 'clear_color') return null;
    const counts = new Map();
    for (const t of board.flat()) {
      if (!t.blocked && t.type !== 'rainbow' && t.special !== 'rainbow')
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
    const grazingCount = [...(save.pastureSlots || []), ...(save.orchardSlots || [])].filter(Boolean).length;
    if (!save.starterSheepClaimed && !Object.keys(save.sheepInventory || {}).length) return 'clear_l1';
    if (!grazingCount) return 'place_sheep';
    if (!guide?.petted || !guide?.harvested) return 'interact';
    return guide.battledWithCompanion ? 'complete' : 'play_l2';
  }

  game.Sheep = { pickStarterSheep, getOnboardingStep, getGrazingSheep, getActiveCompanion, computePastureBonus, createSkillRuntime,
    chargeSkill, consumeSkillUse, getOpeningExtraMoves, mergeSpawnBias, getScoreMultiplier,
    getWolfDamageMultiplier, getMudBonusAddon, pickSkillTarget };
})();
