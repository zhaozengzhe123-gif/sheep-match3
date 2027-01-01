(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  const getOwnedSheep = (catalog, inventory) =>
    catalog.filter(s => inventory[s.id]?.status === 'owned');
  const getCapturedSheep = (catalog, inventory) =>
    catalog.filter(s => inventory[s.id]?.status === 'captured')
      .sort((a, b) => inventory[a.id].capturedAt - inventory[b.id].capturedAt);

  function sheepOrigin(slotsOrMap, id) {
    const { pastureSlots = [], orchardSlots = [], forestSlots = [] } = Array.isArray(slotsOrMap)
      ? { pastureSlots: slotsOrMap } : slotsOrMap;
    const meadow = pastureSlots.indexOf(id);
    if (meadow >= 0) return { pastureId: 'meadow', slotIndex: meadow };
    const orchard = orchardSlots.indexOf(id);
    if (orchard >= 0) return { pastureId: 'orchard', slotIndex: orchard };
    const forest = forestSlots.indexOf(id);
    return forest >= 0 ? { pastureId: 'forest', slotIndex: forest }
      : { pastureId: 'warehouse', slotIndex: null };
  }

  function computeTargetWeights(catalog, inventory, slotsOrMap, wolfConfig) {
    return getOwnedSheep(catalog, inventory).map(sheep => {
      const { pastureId: source, slotIndex } = sheepOrigin(slotsOrMap, sheep.id);
      const location = source === 'warehouse' ? 'warehouse' : 'pasture';
      return { sheep, location, source, slotIndex, weight: sheep.wolfWeight * wolfConfig.locationMultiplier[location] };
    });
  }

  function pickWolfTarget(catalog, inventory, slotsOrMap, wolfConfig, rng = Math.random) {
    const entries = computeTargetWeights(catalog, inventory, slotsOrMap, wolfConfig);
    if (!entries.length) return null;
    let roll = rng() * entries.reduce((sum, e) => sum + e.weight, 0);
    for (const entry of entries) {
      roll -= entry.weight;
      if (roll < 0) return entry;
    }
    return entries[entries.length - 1];
  }

  function shouldTriggerRaid(save, catalog, wolfConfig, rng = Math.random) {
    const { sheepInventory, pastureSlots, orchardSlots = [], forestSlots = [], wolfState } = save;
    const owned = getOwnedSheep(catalog, sheepInventory);
    // Emergency defense takes priority even during the cooldown.
    if (!owned.length) {
      return wolfState.rescueChances === 0 && getCapturedSheep(catalog, sheepInventory).length > 0;
    }
    if (wolfState.cooldownGames > 0) return false;
    const allSlots = [...pastureSlots, ...orchardSlots, ...forestSlots];
    const grazing = owned.some(s => allSlots.includes(s.id));
    return rng() < wolfConfig.raidChance[grazing ? 'pasture' : 'warehouse'];
  }

  function battle(kind, targetSheep, spec) {
    const { hp, moves, tileCount, blocked } = spec;
    return { kind, targetSheep, hp, moves, rows: 7, cols: 7, tileCount,
      blocked: blocked.map(p => p.slice()), mud: [] };
  }
  function getDefenseTier(ownedSheep) {
    if (!Array.isArray(ownedSheep) || !ownedSheep.length) return 'empty';
    if (ownedSheep.some(s => s.rarity === 'hidden')) return 'hidden';
    if (ownedSheep.some(s => s.rarity === 'rare')) return 'rare';
    return 'normal';
  }
  function buildDefenseBattle(ownedOrTier, wolfConfig) {
    const requested = typeof ownedOrTier === 'string' ? ownedOrTier : getDefenseTier(ownedOrTier);
    const tier = Object.hasOwn(wolfConfig.defenseByRarity, requested) ? requested : 'empty';
    return { ...battle('defense', null, wolfConfig.defenseByRarity[tier]), tier, hasOwnedSheep: tier !== 'empty' };
  }
  function buildRescueBattle(capturedSheep, wolfConfig) {
    return battle('rescue', capturedSheep, wolfConfig.rescueByRarity[capturedSheep.rarity]);
  }

  function computeStepDamage(step, stepIndex, combatConfig) {
    const { perTileDamage, fourCritBonus, lineCritBonus, mudDamageBonus, comboStep } = combatConfig;
    const hits = (step.activated ?? step.lines).length;
    const base = step.cleared.length * perTileDamage + step.spawned.length * fourCritBonus +
      hits * lineCritBonus + (step.mudCleared?.length ?? 0) * mudDamageBonus;
    return { damage: Math.round(base * (1 + stepIndex * comboStep)),
      isCrit: step.spawned.length + hits > 0 };
  }

  function copyState(save) {
    const sheepInventory = {};
    for (const [id, item] of Object.entries(save.sheepInventory)) sheepInventory[id] = { ...item };
    return { ...save, sheepInventory, pastureSlots: save.pastureSlots.slice(),
      orchardSlots: Array.isArray(save.orchardSlots) ? save.orchardSlots.slice() : [null, null, null, null, null],
      forestSlots: Array.isArray(save.forestSlots) ? save.forestSlots.slice() : [null, null, null, null, null],
      wolfState: { ...save.wolfState } };
  }
  const hasCaptives = data => Object.values(data.sheepInventory).some(item => item.status === 'captured');

  function resolveDefenseState(save, capturedSheepId, won, wolfConfig, nowMs) {
    const next = copyState(save);
    const { wolfState, sheepInventory } = next;
    wolfState.cooldownGames = wolfConfig.raidCooldownGames;
    wolfState.trackProgress = 0;
    if (won) {
      next.bonusPoints += wolfConfig.defenseRewardPoints;
      if (hasCaptives(next)) {
        wolfState.rescueChances = Math.max(wolfState.rescueChances, wolfConfig.defendBonusRescueChances);
      }
    } else {
      const target = sheepInventory[capturedSheepId];
      if (target?.status === 'owned') {
        target.status = 'captured';
        target.capturedAt = nowMs;
        target.capturedFrom = sheepOrigin(next, capturedSheepId);
        if (next.activeSheepId === capturedSheepId) next.activeSheepId = null;
        next.pastureSlots = next.pastureSlots.map(id => id === capturedSheepId ? null : id);
        next.orchardSlots = next.orchardSlots.map(id => id === capturedSheepId ? null : id);
        next.forestSlots = next.forestSlots.map(id => id === capturedSheepId ? null : id);
      }
      wolfState.rescueChances = wolfConfig.captureRescueChances;
    }
    return next;
  }

  function resolveRescueState(save, targetSheepId, won, wolfConfig) {
    const next = copyState(save);
    const target = next.sheepInventory[targetSheepId];
    next.wolfState.rescueChances = Math.max(0, next.wolfState.rescueChances - 1);
    if (won && target?.status === 'captured') {
      const origin = target.capturedFrom;
      delete target.capturedFrom;
      target.status = 'owned';
      target.capturedAt = null;
      target.rescueBadges++;
      next.bonusPoints += wolfConfig.rescueRewardPoints;
      if (origin?.pastureId === 'meadow' || origin?.pastureId === 'orchard' || origin?.pastureId === 'forest') {
        const slots = origin.pastureId === 'orchard' ? next.orchardSlots :
          origin.pastureId === 'forest' ? next.forestSlots : next.pastureSlots;
        const index = Number.isInteger(origin.slotIndex) && slots[origin.slotIndex] === null
          ? origin.slotIndex : slots.indexOf(null);
        if (index >= 0) {
          slots[index] = targetSheepId;
          if (!next.activeSheepId) next.activeSheepId = targetSheepId;
        }
      }
      if (!hasCaptives(next)) {
        next.wolfState.rescueChances = 0;
        next.wolfState.trackProgress = 0;
      }
    }
    return next;
  }

  function describeRescueReturn(beforeSave, afterSave, targetSheepId) {
    const origin = beforeSave.sheepInventory[targetSheepId]?.capturedFrom;
    const originalPastureId = origin?.pastureId ?? 'warehouse';
    const { pastureId, slotIndex } = sheepOrigin(afterSave, targetSheepId);
    if (pastureId === 'warehouse') return { placed: false, pastureId, originalPastureId,
      reason: originalPastureId === 'warehouse' ? 'warehouse' : 'full' };
    return { placed: true, pastureId, slotIndex,
      exactSlot: originalPastureId === pastureId && origin.slotIndex === slotIndex };
  }

  function advanceTrackState(save, wolfConfig) {
    const next = copyState(save);
    const goal = wolfConfig.trackGoal || 3;
    const state = next.wolfState;
    if (!hasCaptives(next) || state.rescueChances > 0) {
      state.trackProgress = 0;
      return { save: next, found: false, progress: 0, goal };
    }
    const progress = (state.trackProgress || 0) + 1;
    const found = progress >= goal;
    state.trackProgress = found ? 0 : progress;
    if (found) state.rescueChances = wolfConfig.captureRescueChances;
    return { save: next, found, progress: found ? goal : progress, goal };
  }

  game.Wolf = { getOwnedSheep, getCapturedSheep, computeTargetWeights, pickWolfTarget,
    shouldTriggerRaid, getDefenseTier, buildDefenseBattle, buildRescueBattle, computeStepDamage,
    resolveDefenseState, resolveRescueState, describeRescueReturn, advanceTrackState };
})();
