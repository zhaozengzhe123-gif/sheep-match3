(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  const getOwnedSheep = (catalog, inventory) =>
    catalog.filter(s => inventory[s.id]?.status === 'owned');
  const getCapturedSheep = (catalog, inventory) =>
    catalog.filter(s => inventory[s.id]?.status === 'captured')
      .sort((a, b) => inventory[a.id].capturedAt - inventory[b.id].capturedAt);

  function sheepOrigin(slotsOrMap, id) {
    const { pastureSlots = [], orchardSlots = [], forestSlots = [], starlightSlots = [] } = Array.isArray(slotsOrMap)
      ? { pastureSlots: slotsOrMap } : slotsOrMap;
    const meadow = pastureSlots.indexOf(id);
    if (meadow >= 0) return { pastureId: 'meadow', slotIndex: meadow };
    const orchard = orchardSlots.indexOf(id);
    if (orchard >= 0) return { pastureId: 'orchard', slotIndex: orchard };
    const forest = forestSlots.indexOf(id);
    if (forest >= 0) return { pastureId: 'forest', slotIndex: forest };
    const starlight = starlightSlots.indexOf(id);
    return starlight >= 0 ? { pastureId: 'starlight', slotIndex: starlight }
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
    const { sheepInventory, pastureSlots, orchardSlots = [], forestSlots = [], starlightSlots = [], wolfState } = save;
    const owned = getOwnedSheep(catalog, sheepInventory);
    // Emergency defense takes priority even during the cooldown.
    if (!owned.length) {
      return wolfState.rescueChances === 0 && getCapturedSheep(catalog, sheepInventory).length > 0;
    }
    if (wolfState.cooldownGames > 0) return false;
    const allSlots = [...pastureSlots, ...orchardSlots, ...forestSlots, ...starlightSlots];
    const grazing = owned.some(s => allSlots.includes(s.id));
    return rng() < wolfConfig.raidChance[grazing ? 'pasture' : 'warehouse'];
  }

  const DEFAULT_MECH = {
    weaknessMultiplier: 1.5, weaknessRotateMoves: 2, shieldDamageScale: 0.75, shieldBrokenBonus: 1.35,
    cageBreakDamage: 240, interruptBonusDamage: 160, crateDamageBonus: 45, iceDamageBonus: 40
  };
  const DEFAULT_CHAPTER = {
    chapter: 1, title: '草地灰狼', icon: '🐺', hpScale: 1, extraMoves: 0, tileCount: 5, rows: 7, cols: 7,
    voids: [], blocked: [[3,2],[3,4]], defenseCrates: [], defenseIce: [], rescueCrates: [], rescueIce: [],
    weakness: false, shield: false, cageRescue: false, counterInterval: 0, counterAction: null,
    rewardCoinMult: 1, rewardWool: 0, rewardAffectionBonus: 0
  };
  const chapterForUnlockedLevel = unlockedLevel =>
    Math.max(1, Math.min(4, Math.ceil((Number(unlockedLevel) || 1) / 6)));
  function getChapterSpec(wolfConfig, chapter = 1) {
    const chNum = Math.max(1, Math.min(4, Math.floor(Number(chapter) || 1)));
    return wolfConfig?.chapters?.find(c => c.chapter === chNum) || wolfConfig?.chapters?.[0] || DEFAULT_CHAPTER;
  }
  const cloneCoords = list => (list || []).map(p => p.slice());

  function battle(kind, targetSheep, spec, wolfConfig, chapter = 1) {
    const ch = getChapterSpec(wolfConfig, chapter);
    const useClassic = !wolfConfig?.chapters || ch.chapter === 1;
    const crate = cloneCoords(kind === 'defense' ? ch.defenseCrates : ch.rescueCrates);
    const ice = cloneCoords(kind === 'defense' ? ch.defenseIce : ch.rescueIce);
    const blocked = cloneCoords(useClassic ? spec.blocked : ch.blocked);
    const voids = cloneCoords(ch.voids);
    const hasShield = kind === 'defense' && Boolean(ch.shield && crate.length);
    const hasCage = kind === 'rescue' && Boolean(ch.cageRescue && (crate.length + ice.length));
    return {
      kind, targetSheep,
      hp: Math.round(spec.hp * (ch.hpScale || 1)),
      moves: spec.moves + (ch.extraMoves || 0),
      rows: ch.rows || 7, cols: ch.cols || 7,
      tileCount: useClassic ? spec.tileCount : (ch.tileCount || spec.tileCount),
      voids, blocked, mud: [], crate, ice,
      chapter: ch.chapter, wolfTitle: ch.title, wolfIcon: ch.icon,
      battleMode: ch.chapter === 1 ? 'classic' : (kind === 'defense' ? 'shield_counter' : 'cage_rescue'),
      hasWeakness: Boolean(ch.weakness), hasShield, hasCage,
      counterInterval: ch.counterInterval || 0,
      counterAction: ch.counterAction ? { ...ch.counterAction } : null,
      rewardCoinMult: ch.rewardCoinMult || 1,
      rewardWool: ch.rewardWool || 0,
      rewardAffectionBonus: ch.rewardAffectionBonus || 0
    };
  }
  function getDefenseTier(ownedSheep) {
    if (!Array.isArray(ownedSheep) || !ownedSheep.length) return 'empty';
    if (ownedSheep.some(s => s.rarity === 'hidden')) return 'hidden';
    if (ownedSheep.some(s => s.rarity === 'rare')) return 'rare';
    return 'normal';
  }
  function buildDefenseBattle(ownedOrTier, wolfConfig, chapter = 1) {
    const requested = typeof ownedOrTier === 'string' ? ownedOrTier : getDefenseTier(ownedOrTier);
    const tier = Object.hasOwn(wolfConfig.defenseByRarity, requested) ? requested : 'empty';
    return { ...battle('defense', null, wolfConfig.defenseByRarity[tier], wolfConfig, chapter), tier, hasOwnedSheep: tier !== 'empty' };
  }
  function buildRescueBattle(capturedSheep, wolfConfig, chapter = 1) {
    return battle('rescue', capturedSheep, wolfConfig.rescueByRarity[capturedSheep.rarity], wolfConfig, chapter);
  }

  const countShieldCrates = board => board.flat().reduce((sum, t) => sum + (t?.blocked ? 0 : Number(t?.crate || 0)), 0);
  const countCageLayers = board => board.flat().reduce((sum, t) => sum + (t?.blocked ? 0 : Number(t?.crate || 0) + Number(t?.ice || 0)), 0);
  function pickWeakTile(tileIds, prevTile, rng = Math.random) {
    const pool = tileIds.length > 1 ? tileIds.filter(id => id !== prevTile) : tileIds;
    if (!pool.length) return null;
    return pool[Math.floor(rng() * pool.length)];
  }
  function createBattleRuntime(b, tileIds, rng = Math.random, snapshot = null) {
    const mech = game.DATA?.WOLF_CONFIG?.combatMechanics || DEFAULT_MECH;
    const weakTile = !b.hasWeakness ? null :
      (snapshot?.weakTile && tileIds.includes(snapshot.weakTile) ? snapshot.weakTile : pickWeakTile(tileIds, null, rng));
    const weakMovesLeft = !b.hasWeakness ? 0 :
      (Number.isInteger(snapshot?.weakMovesLeft) && snapshot.weakMovesLeft > 0 ? snapshot.weakMovesLeft : mech.weaknessRotateMoves);
    const counterTurns = !b.counterInterval ? 0 :
      (Number.isInteger(snapshot?.counterTurns) && snapshot.counterTurns > 0 ? snapshot.counterTurns : b.counterInterval);
    const shieldBroken = Boolean(b.hasShield && snapshot?.shieldBroken);
    return { weakTile, weakMovesLeft, counterTurns, shieldBroken };
  }
  const didInterruptCounter = outcome => Boolean(outcome?.steps?.length >= 2 ||
    outcome?.steps?.some(s => s.spawned.length > 0 || (s.activated?.length || 0) > 0 || Boolean(s.combo)));
  const isBattleWon = (b, hp, board) => hp <= 0 && (!b.hasCage || countCageLayers(board) === 0);

  function computeStepDamage(step, stepIndex, combatConfig, context = null) {
    const { perTileDamage, fourCritBonus, lineCritBonus, mudDamageBonus, comboStep } = combatConfig;
    const hits = (step.activated ?? step.lines).length;
    if (!context) {
      const base = step.cleared.length * perTileDamage + step.spawned.length * fourCritBonus +
        hits * lineCritBonus + (step.mudCleared?.length ?? 0) * mudDamageBonus;
      return { damage: Math.round(base * (1 + stepIndex * comboStep)),
        isCrit: step.spawned.length + hits > 0 };
    }
    const mech = context.mechanics || DEFAULT_MECH;
    const crateHits = step.crateCleared?.length || 0;
    const iceHits = step.iceCleared?.length || 0;
    const base = step.cleared.length * perTileDamage + step.spawned.length * fourCritBonus +
      hits * lineCritBonus + (step.mudCleared?.length ?? 0) * mudDamageBonus +
      crateHits * mech.crateDamageBonus + iceHits * mech.iceDamageBonus;
    const weakHit = Boolean(context.weakTile && (step.clearedTypes?.[context.weakTile] || 0) > 0);
    const shieldScale = context.shieldActive ? mech.shieldDamageScale :
      context.shieldBroken ? mech.shieldBrokenBonus : 1;
    const cageBreaks = context.hasCage
      ? (step.crateCleared || []).filter(p => p.remaining === 0).length +
        (step.iceCleared || []).filter(p => p.remaining === 0).length
      : 0;
    const dmg = Math.round(base * (1 + stepIndex * comboStep) *
      (weakHit ? mech.weaknessMultiplier : 1) * shieldScale) + cageBreaks * mech.cageBreakDamage;
    return { damage: dmg, isCrit: Boolean(step.spawned.length + hits > 0 || weakHit || cageBreaks > 0), weakHit, cageBreaks };
  }

  function applyWolfCounterattack(board, action, rng = Math.random) {
    const next = board.map(row => row.map(tile => ({ ...tile })));
    if (!action) return { board: next, affected: [], heal: 0, label: '' };
    const candidates = [];
    next.forEach((row, r) => row.forEach((tile, c) => {
      if (!tile.blocked && !(tile.crate > 0) && !(tile.ice > 0) && !tile.special && tile.type !== 'rainbow') {
        candidates.push({ row: r, col: c });
      }
    }));
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    const affected = [];
    const canMove = () => !game.Engine?.findValidMoves || game.Engine.findValidMoves(next).length > 0;
    const putMud = limit => {
      let added = 0;
      for (const p of candidates) {
        if (added >= limit) break;
        const t = next[p.row][p.col];
        if (affected.some(a => a.row === p.row && a.col === p.col) || t.mud >= 2) continue;
        t.mud = Math.min(2, Number(t.mud || 0) + 1);
        affected.push({ ...p, kind: 'mud' });
        added++;
      }
      return added;
    };
    const putIce = limit => {
      let added = 0;
      for (const p of candidates) {
        if (added >= limit) break;
        const t = next[p.row][p.col];
        if (affected.some(a => a.row === p.row && a.col === p.col) || t.ice > 0) continue;
        t.ice = 1;
        if (!canMove()) {
          t.ice = 0;
          continue;
        }
        affected.push({ ...p, kind: 'ice' });
        added++;
      }
      if (added < limit) putMud(limit - added);
    };
    let heal = 0;
    if (action.kind === 'mud') putMud(action.count || 2);
    else if (action.kind === 'ice') putIce(action.count || 2);
    else if (action.kind === 'boss') {
      putIce(action.iceCount || 1);
      putMud(action.mudCount || 1);
      heal = action.heal || 0;
    }
    return { board: next, affected, heal, label: action.label || '大灰狼发动反击！' };
  }

  function resolveBattleTurn(b, runtime, currentHp, outcome, wolfConfig, tileIds, damageMultiplier = 1, rng = Math.random, isSkillOrBooster = false) {
    const mech = wolfConfig.combatMechanics || DEFAULT_MECH;
    const combat = wolfConfig.combat;
    const isClassic = b.battleMode === 'classic' || (!b.hasWeakness && !b.hasShield && !b.hasCage && !b.counterInterval);
    let hp = currentHp;
    let shieldBroken = Boolean(runtime?.shieldBroken);
    let weakTile = runtime?.weakTile ?? null;
    let weakMovesLeft = runtime?.weakMovesLeft ?? 0;
    let counterTurns = runtime?.counterTurns ?? (b.counterInterval || 0);
    let shieldJustBroke = false;
    let totalDamage = 0;
    const stepReports = [];
    let finalBoard = outcome.board;
    let won = false;
    for (const [i, step] of outcome.steps.entries()) {
      const shieldActive = Boolean(b.hasShield && !shieldBroken && countShieldCrates(step.before) > 0);
      const raw = computeStepDamage(step, i, combat, isClassic ? null : {
        mechanics: mech, weakTile, shieldActive, shieldBroken, hasCage: b.hasCage
      });
      const damage = Math.round(raw.damage * damageMultiplier);
      totalDamage += damage;
      hp = Math.max(0, hp - damage);
      if (b.hasShield && !shieldBroken && countShieldCrates(step.board) === 0) {
        shieldBroken = true;
        shieldJustBroke = true;
      }
      stepReports.push({ damage, isCrit: raw.isCrit, weakHit: Boolean(raw.weakHit), cageBreaks: raw.cageBreaks || 0 });
      if (isBattleWon(b, hp, step.board)) {
        finalBoard = step.board;
        won = true;
        break;
      }
    }
    let interrupted = false, interruptDamage = 0, countered = null;
    if (!won && !isSkillOrBooster) {
      if (b.counterInterval > 0) {
        if (didInterruptCounter(outcome)) {
          interrupted = true;
          interruptDamage = Math.round(mech.interruptBonusDamage * damageMultiplier);
          totalDamage += interruptDamage;
          hp = Math.max(0, hp - interruptDamage);
          counterTurns = b.counterInterval;
          won = isBattleWon(b, hp, finalBoard);
        } else {
          counterTurns--;
          if (counterTurns <= 0) {
            countered = applyWolfCounterattack(finalBoard, b.counterAction, rng);
            finalBoard = countered.board;
            if (countered.heal > 0) hp = Math.min(b.hp, hp + countered.heal);
            counterTurns = b.counterInterval;
          }
        }
      }
      if (!won && b.hasWeakness) {
        weakMovesLeft--;
        if (weakMovesLeft <= 0) {
          weakTile = pickWeakTile(tileIds, weakTile, rng);
          weakMovesLeft = mech.weaknessRotateMoves;
        }
      }
    }
    return {
      hp, board: finalBoard,
      runtime: { weakTile, weakMovesLeft, counterTurns, shieldBroken },
      stepReports, totalDamage, shieldJustBroke, interrupted, interruptDamage, countered, won
    };
  }

  function copyState(save) {
    const sheepInventory = {};
    for (const [id, item] of Object.entries(save.sheepInventory)) sheepInventory[id] = { ...item };
    return { ...save, sheepInventory, pastureSlots: save.pastureSlots.slice(),
      orchardSlots: Array.isArray(save.orchardSlots) ? save.orchardSlots.slice() : [null, null, null, null, null],
      forestSlots: Array.isArray(save.forestSlots) ? save.forestSlots.slice() : [null, null, null, null, null],
      starlightSlots: Array.isArray(save.starlightSlots) ? save.starlightSlots.slice() : [null, null, null, null, null],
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
        next.starlightSlots = next.starlightSlots.map(id => id === capturedSheepId ? null : id);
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
      if (origin?.pastureId === 'meadow' || origin?.pastureId === 'orchard' || origin?.pastureId === 'forest' || origin?.pastureId === 'starlight') {
        const slots = origin.pastureId === 'orchard' ? next.orchardSlots :
          origin.pastureId === 'forest' ? next.forestSlots :
          origin.pastureId === 'starlight' ? next.starlightSlots : next.pastureSlots;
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
    shouldTriggerRaid, getDefenseTier, chapterForUnlockedLevel, getChapterSpec,
    buildDefenseBattle, buildRescueBattle, countShieldCrates, countCageLayers,
    pickWeakTile, createBattleRuntime, didInterruptCounter, isBattleWon,
    computeStepDamage, applyWolfCounterattack, resolveBattleTurn,
    resolveDefenseState, resolveRescueState, describeRescueReturn, advanceTrackState };
})();
