(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  function localDayKey(ms) {
    const date = new Date(ms);
    const pad = n => String(n).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }
  const validDayKey = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
  function freshDaily(ms) {
    return { date: localDayKey(ms), progress: { pet: 0, harvest: 0, clear: 0 }, claimed: [], bonusClaimed: false };
  }
  const fresh = nowMs => ({
    boosters: { hammer: game.DATA.BOOSTERS.hammer.starter, shuffle: game.DATA.BOOSTERS.shuffle.starter, extraMoves: game.DATA.BOOSTERS.extraMoves.starter },
    dailyQuests: freshDaily(nowMs),
    dailyChallenge: { date: localDayKey(nowMs), cleared: false, bestScore: 0, bestStars: 0, rewardClaimed: false },
    dailyChallengeClaimedDates: [],
    winStreak: 0,
    sheepRecords: {}, stats: { wolfDefends: 0, wolfRescues: 0, maxCombo: 0, levelsCleared: 0, bestWinStreak: 0 },
    soundMuted: false, bgmEnabled: true, shopRotation: null, shepherdVisit: null, shepherdCooldown: 0,
    coins: 0, wool: 0, sheepAffection: {}, petCooldownAt: {}, woolReadyAt: {}, decorOwned: [], decorPlaced: [],
    decorPlacedByPasture: { meadow: [], orchard: [], forest: [], starlight: [] }, activePasture: 'meadow', pastureTime: 'morning', pastureWeather: 'clear',
    claimedMilestones: [], starterSheepClaimed: false,
    onboarding: { dismissed: false, rewardClaimed: false, petted: false, harvested: false, battledWithCompanion: false },
    version: 1, unlockedLevel: 1, levelStars: {}, levelFailStreak: {}, bonusPoints: 0, sheepInventory: {},
    pastureSlots: [null, null, null, null, null], orchardSlots: [null, null, null, null, null],
    forestSlots: [null, null, null, null, null], starlightSlots: [null, null, null, null, null],
    activeSheepId: null, levelFirstThreeStarClaimed: {}, activeBattle: null,
    wolfState: { rescueChances: 0, cooldownGames: 0, trackProgress: 0 }
  });
  const object = x => x && typeof x === 'object' && !Array.isArray(x);
  const natural = x => Number.isSafeInteger(x) && x >= 0;

  function cleanNickname(raw) {
    if (typeof raw !== 'string') return '';
    const name = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
    return [...name].slice(0, game.DATA.PROFILE_CONFIG.maxNicknameLength).join('');
  }

  // The checksum and base64 payload cover the same UTF-8 byte string.
  function checksum(bytes) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes.charCodeAt(i), 0x01000193);
    return (hash >>> 0).toString(16).padStart(8, '0');
  }
  function encodeSaveCode(data) {
    const bytes = unescape(encodeURIComponent(JSON.stringify(data)));
    return 'SHEEP1:' + checksum(bytes) + ':' + btoa(bytes);
  }
  function decodeSaveCode(code) {
    if (typeof code !== 'string') return null;
    const match = /^SHEEP1:([0-9a-f]{8}):([A-Za-z0-9+/]+={0,2})$/.exec(code.trim());
    if (!match) return null;
    try {
      const bytes = atob(match[2]);
      if (btoa(bytes) !== match[2] || checksum(bytes) !== match[1]) return null;
      const parsed = JSON.parse(decodeURIComponent(escape(bytes)));
      return object(parsed) && parsed.version === 1 ? parsed : null;
    } catch { return null; }
  }

  function normalizeBattle(snapshot, data, now) {
    if (!object(snapshot)) return null;
    const { kind, tier, targetSheepId, hp, maxHp, moves, initialMoves, tileCount, board,
      activeSheepId = data.activeSheepId, skillCharge = 0, skillUses = 0, expiresAt } = snapshot;
    const chapter = [1,2,3,4].includes(snapshot.chapter) ? snapshot.chapter : 1;
    const chSpec = game.DATA.WOLF_CONFIG?.chapters?.find(c => c.chapter === chapter) || { rows: 7, cols: 7 };
    if (expiresAt !== undefined && (!natural(expiresAt) || expiresAt <= now())) return null;
    if (kind === 'defense') {
      if (!['normal','rare','hidden','empty'].includes(tier) || targetSheepId != null) return null;
    } else if (kind === 'rescue') {
      if (typeof targetSheepId !== 'string' || data.sheepInventory[targetSheepId]?.status !== 'captured' ||
          !data.wolfState.rescueChances) return null;
    } else return null;
    if (![hp,maxHp,moves,initialMoves,tileCount,skillCharge,skillUses].every(natural) ||
        !hp || hp > maxHp || !moves || moves > initialMoves || tileCount < 3 ||
        tileCount > game.DATA.TILES.length || activeSheepId !== data.activeSheepId) return null;
    const companion = game.DATA.SHEEP_CATALOG.find(s => s.id === activeSheepId);
    const params = companion?.skill.params;
    if (skillCharge > (params?.charge || 0) || skillUses > (params?.maxUses || 0)) return null;
    const ids = new Set(), colors = new Set(game.DATA.TILES.map(t => t.id));
    function validCell(t) {
      if (!object(t) || ![0,1,2].includes(t.mud)) return false;
      if (t.ice !== undefined && ![0,1,2].includes(t.ice)) return false;
      if (t.crate !== undefined && ![0,1,2].includes(t.crate)) return false;
      if (t.void === true) return t.blocked === true && t.uid === -2 && t.type === null && t.special === null && t.mud === 0;
      if (t.blocked === true) return t.uid === -1 && t.type === null && t.special === null && t.mud === 0;
      if (t.blocked || !natural(t.uid) || ids.has(t.uid)) return false;
      ids.add(t.uid);
      if (t.crate > 0) return t.type === null && t.special === null;
      if (t.type === 'rainbow') return t.special === 'rainbow';
      return colors.has(t.type) && [null,'row','col','bomb','bigBomb'].includes(t.special);
    }
    if (!Array.isArray(board) || board.length !== chSpec.rows) return null;
    for (const row of board) {
      if (!Array.isArray(row) || row.length !== chSpec.cols) return null;
      for (const tile of row) if (!validCell(tile)) return null;
    }
    if (game.Engine.findMatches(board).length || !game.Engine.findValidMoves(board).length) return null;
    const boosterUses = {};
    for (const def of Object.values(game.DATA.BOOSTERS)) {
      const count = snapshot.boosterUses?.[def.id];
      boosterUses[def.id] = natural(count) ? Math.min(count, def.maxPerGame) : 0;
    }
    const extra = {};
    if (snapshot.chapter !== undefined) extra.chapter = chapter;
    if (snapshot.weakTile === null || colors.has(snapshot.weakTile)) extra.weakTile = snapshot.weakTile;
    if (natural(snapshot.weakMovesLeft)) extra.weakMovesLeft = snapshot.weakMovesLeft;
    if (natural(snapshot.counterTurns)) extra.counterTurns = snapshot.counterTurns;
    if (typeof snapshot.shieldBroken === 'boolean') extra.shieldBroken = snapshot.shieldBroken;
    return { kind, ...(kind === 'defense' ? { tier } : { targetSheepId }),
      hp, maxHp, moves, initialMoves, tileCount, board, activeSheepId, skillCharge, skillUses, boosterUses,
      ...extra, ...(expiresAt === undefined ? {} : { expiresAt }) };
  }

  function normalize(raw, now, keepPreviousRotation = false) {
    const out = fresh(now());
    if (!object(raw) || raw.version !== 1) return out;
    const { SHEEP_CATALOG, DECORATIONS, SHOP_CONFIG } = game.DATA;
    for (const id of Object.keys(game.DATA.BOOSTERS)) {
      if (object(raw.boosters) && Object.hasOwn(raw.boosters, id)) {
        out.boosters[id] = natural(raw.boosters[id]) ? raw.boosters[id] : 0;
      } else if (raw.boosters !== undefined && !object(raw.boosters)) {
        out.boosters[id] = 0;
      }
    }
    if (natural(raw.winStreak)) out.winStreak = raw.winStreak;
    for (const key of Object.keys(out.stats)) {
      if (natural(raw.stats?.[key])) out.stats[key] = raw.stats[key];
    }
    const daily = raw.dailyQuests;
    if (object(daily) && daily.date === out.dailyQuests.date) {
      for (const { id } of game.DATA.DAILY_QUESTS) {
        if (natural(daily.progress?.[id])) out.dailyQuests.progress[id] = daily.progress[id];
      }
      if (Array.isArray(daily.claimed)) {
        out.dailyQuests.claimed = [...new Set(daily.claimed.filter(id =>
          game.DATA.DAILY_QUESTS.some(q => q.id === id)))];
      }
      out.dailyQuests.bonusClaimed = daily.bonusClaimed === true;
    }
    const dc = raw.dailyChallenge;
    if (object(dc) && dc.date === out.dailyChallenge.date) {
      out.dailyChallenge.cleared = dc.cleared === true;
      out.dailyChallenge.rewardClaimed = dc.rewardClaimed === true;
      if (natural(dc.bestScore)) out.dailyChallenge.bestScore = dc.bestScore;
      if (natural(dc.bestStars)) out.dailyChallenge.bestStars = Math.min(3, dc.bestStars);
    }
    const claimedDateSet = new Set();
    if (Array.isArray(raw.dailyChallengeClaimedDates)) {
      for (const k of raw.dailyChallengeClaimedDates) if (validDayKey(k)) claimedDateSet.add(k);
    }
    if (object(dc) && dc.rewardClaimed === true && validDayKey(dc.date)) claimedDateSet.add(dc.date);
    if (out.dailyChallenge.rewardClaimed) claimedDateSet.add(out.dailyChallenge.date);
    out.dailyChallengeClaimedDates = [...claimedDateSet].sort().slice(-14);
    const rotation = raw.shopRotation, visit = raw.shepherdVisit;
    const validIds = (ids, pool, count) => Array.isArray(ids) && ids.length === count &&
      new Set(ids).size === count && ids.every(id => pool.some(item => item.id === id));
    if (object(rotation) && natural(rotation.refreshedAt) && natural(rotation.expiresAt) &&
        (keepPreviousRotation || rotation.expiresAt > now()) && rotation.expiresAt > rotation.refreshedAt &&
        validIds(rotation.sheepIds, SHEEP_CATALOG.filter(s => s.rarity !== 'hidden'), SHOP_CONFIG.sheepSlots) &&
        validIds(rotation.decorIds, DECORATIONS.filter(d => !d.hidden), SHOP_CONFIG.decorSlots)) {
      out.shopRotation = rotation;
    }
    if (natural(raw.shepherdCooldown)) out.shepherdCooldown = raw.shepherdCooldown;
    function validOffer(o) {
      if (!object(o) || typeof o.offerId !== 'string' || !natural(o.coins) || !natural(o.wool) ||
          typeof o.tag !== 'string' || !(o.discount > 0 && o.discount <= 1)) return false;
      if (o.kind === 'bundle') return natural(o.grantCoins) && natural(o.grantWool) && typeof o.label === 'string';
      if (o.kind === 'decor') return DECORATIONS.some(d => d.id === o.itemId);
      return o.kind === 'sheep' && SHEEP_CATALOG.some(s => s.id === o.itemId && s.rarity === 'hidden');
    }
    if (object(visit) && natural(visit.arrivedAt) && natural(visit.expiresAt) && visit.expiresAt > now() &&
        visit.expiresAt > visit.arrivedAt && typeof visit.greeting === 'string' && visit.id === 'visit-' + visit.arrivedAt &&
        Array.isArray(visit.offers) && [3,4].includes(visit.offers.length) && visit.offers.every(validOffer) &&
        Array.isArray(visit.purchasedIds)) {
      const ids = new Set(visit.offers.map(o => o.offerId));
      if (ids.size === visit.offers.length) out.shepherdVisit = { ...visit,
        purchasedIds: [...new Set(visit.purchasedIds.filter(id => ids.has(id)))] };
    }
    out.soundMuted = raw.soundMuted === true;
    out.bgmEnabled = raw.bgmEnabled !== false;
    const max = game.DATA.LEVELS.length;
    if (natural(raw.unlockedLevel)) out.unlockedLevel = Math.max(1, Math.min(max, raw.unlockedLevel));
    if (natural(raw.bonusPoints)) out.bonusPoints = raw.bonusPoints;
    if (raw.coins === undefined) out.coins = out.bonusPoints;
    else if (natural(raw.coins)) out.coins = raw.coins;
    if (natural(raw.wool)) out.wool = raw.wool;
    if (Array.isArray(raw.decorOwned)) {
      const ids = new Set(game.DATA.DECORATIONS.map(d => d.id));
      out.decorOwned = [...new Set(raw.decorOwned.filter(id => ids.has(id)))];
    }
    const normalizePlacedList = list => {
      const seen = [], result = [];
      if (!Array.isArray(list)) return result;
      for (const entry of list) {
        if (!object(entry)) continue;
        const { id, x, y } = entry;
        if (!out.decorOwned.includes(id) || seen.includes(id) ||
            !Number.isFinite(x) || !Number.isFinite(y)) continue;
        seen.push(id);
        result.push({ id, ...game.Pasture.clampPoint(x, y, game.DATA.PASTURE_STAGE.bounds) });
      }
      return result;
    };
    const rawByPasture = object(raw.decorPlacedByPasture) ? raw.decorPlacedByPasture : null;
    out.decorPlacedByPasture.meadow = normalizePlacedList(rawByPasture ? rawByPasture.meadow : raw.decorPlaced);
    out.decorPlacedByPasture.orchard = normalizePlacedList(rawByPasture?.orchard);
    out.decorPlacedByPasture.forest = normalizePlacedList(rawByPasture?.forest);
    out.decorPlacedByPasture.starlight = normalizePlacedList(rawByPasture?.starlight);
    out.decorPlaced = out.decorPlacedByPasture.meadow.map(p => ({ ...p }));
    const activeDef = game.DATA.PASTURES.find(p => p.id === raw.activePasture);
    out.activePasture = activeDef && out.unlockedLevel >= activeDef.unlockLevel ? activeDef.id : 'meadow';
    if (game.DATA.PASTURE_WEATHERS.some(w => w.id === raw.pastureWeather)) out.pastureWeather = raw.pastureWeather;
    out.pastureTime = game.DATA.PASTURE_TIMES.some(t => t.id === raw.pastureTime) ? raw.pastureTime : 'morning';
    if (Array.isArray(raw.claimedMilestones)) {
      const validMs = new Set(game.DATA.STAR_MILESTONES.map(m => m.stars));
      out.claimedMilestones = [...new Set(raw.claimedMilestones.filter(n => validMs.has(n)))];
    }
    for (const { id } of game.DATA.LEVELS) {
      const stars = raw.levelStars?.[id];
      if (object(raw.levelStars) && natural(stars) && stars <= 3) out.levelStars[id] = stars;
      const claimed = object(raw.levelFirstThreeStarClaimed) ? raw.levelFirstThreeStarClaimed[id] :
        (out.levelStars[id] === 3 ? true : undefined);
      if (typeof claimed === 'boolean') out.levelFirstThreeStarClaimed[id] = claimed;
      const streak = raw.levelFailStreak?.[id];
      if (object(raw.levelFailStreak) && natural(streak)) out.levelFailStreak[id] = streak;
    }
    // Pre-M27 saves that already cleared L12 advance to L13 (unlocking Chapter 3 & Snow Pasture).
    if ((out.levelStars[12] || 0) >= 1 && out.unlockedLevel === 12 && max >= 13) out.unlockedLevel = 13;
    const recheckDef = game.DATA.PASTURES.find(p => p.id === raw.activePasture);
    out.activePasture = recheckDef && out.unlockedLevel >= recheckDef.unlockLevel ? recheckDef.id : 'meadow';
    for (const { id } of game.DATA.SHEEP_CATALOG) {
      for (const key of ['sheepAffection', 'petCooldownAt', 'woolReadyAt']) {
        if (object(raw[key]) && natural(raw[key][id])) out[key][id] = raw[key][id];
      }
      const item = raw.sheepInventory?.[id];
      if (!object(item) || !['owned', 'captured'].includes(item.status) || !natural(item.unlockedAt)) continue;
      const rec = raw.sheepRecords?.[id];
      if (object(rec)) {
        out.sheepRecords[id] = { nickname: cleanNickname(rec.nickname),
          battles: natural(rec.battles) ? rec.battles : 0, pets: natural(rec.pets) ? rec.pets : 0 };
      }
      const origin = item.status === 'captured' && object(item.capturedFrom) ? item.capturedFrom : null;
      out.sheepInventory[id] = {
        ...(['meadow', 'orchard', 'forest', 'starlight', 'warehouse'].includes(origin?.pastureId) ? {
          capturedFrom: { pastureId: origin.pastureId,
            slotIndex: origin.pastureId !== 'warehouse' && natural(origin.slotIndex) && origin.slotIndex < 5
              ? origin.slotIndex : null }
        } : {}),
        status: item.status, unlockedAt: item.unlockedAt,
        capturedAt: item.status === 'captured' && natural(item.capturedAt) ? item.capturedAt : null,
        rescueBadges: natural(item.rescueBadges) ? item.rescueBadges : 0
      };
    }
    const hasSheep = Object.keys(out.sheepInventory).length > 0;
    out.starterSheepClaimed = raw.starterSheepClaimed === undefined ? hasSheep : raw.starterSheepClaimed === true;
    if (raw.onboarding === undefined) {
      out.onboarding.dismissed = out.onboarding.rewardClaimed = hasSheep || out.unlockedLevel > 1;
    } else if (object(raw.onboarding)) {
      for (const key of Object.keys(out.onboarding)) out.onboarding[key] = raw.onboarding[key] === true;
    }
    const seenGrazing = new Set();
    if (Array.isArray(raw.pastureSlots)) {
      raw.pastureSlots.slice(0, out.pastureSlots.length).forEach((id, i) => {
        if (typeof id === 'string' && out.sheepInventory[id]?.status === 'owned' && !seenGrazing.has(id)) {
          out.pastureSlots[i] = id;
          seenGrazing.add(id);
        }
      });
    }
    if (Array.isArray(raw.orchardSlots)) {
      raw.orchardSlots.slice(0, out.orchardSlots.length).forEach((id, i) => {
        if (typeof id === 'string' && out.sheepInventory[id]?.status === 'owned' && !seenGrazing.has(id)) {
          out.orchardSlots[i] = id;
          seenGrazing.add(id);
        }
      });
    }
    if (Array.isArray(raw.forestSlots)) {
      raw.forestSlots.slice(0, out.forestSlots.length).forEach((id, i) => {
        if (typeof id === 'string' && out.sheepInventory[id]?.status === 'owned' && !seenGrazing.has(id)) {
          out.forestSlots[i] = id;
          seenGrazing.add(id);
        }
      });
    }
    if (Array.isArray(raw.starlightSlots)) {
      raw.starlightSlots.slice(0, out.starlightSlots.length).forEach((id, i) => {
        if (typeof id === 'string' && out.sheepInventory[id]?.status === 'owned' && !seenGrazing.has(id)) {
          out.starlightSlots[i] = id;
          seenGrazing.add(id);
        }
      });
    }
    for (const key of Object.keys(out.wolfState)) {
      if (natural(raw.wolfState?.[key])) out.wolfState[key] = raw.wolfState[key];
    }
    if (out.wolfState.rescueChances || !Object.values(out.sheepInventory).some(item => item.status === 'captured')) {
      out.wolfState.trackProgress = 0;
    }
    const allGrazing = [...out.pastureSlots, ...out.orchardSlots, ...out.forestSlots, ...out.starlightSlots];
    // Sheep already grazing in pre-M7 saves can be harvested immediately.
    for (const id of allGrazing) if (id) out.woolReadyAt[id] ??= 0;
    out.activeSheepId = typeof raw.activeSheepId === 'string' && allGrazing.includes(raw.activeSheepId)
      ? raw.activeSheepId : allGrazing.find(Boolean) ?? null;
    out.activeBattle = normalizeBattle(raw.activeBattle, out, now);
    return out;
  }

  function createStore({ adapter, now = () => Date.now(), storageKey = 'sheep-match3.v1' } = {}) {
    let memory = null;
    try { adapter ??= globalThis.localStorage; } catch { adapter = null; }
    function load() { return readSave(false); }
    function readSave(keepPreviousRotation) {
      try { if (adapter) memory = adapter.getItem(storageKey); }
      catch { adapter = null; }
      try { return normalize(JSON.parse(memory), now, keepPreviousRotation); }
      catch { return fresh(now()); }
    }
    function save(data) {
      const clean = normalize(data, now);
      memory = JSON.stringify(clean);
      try { adapter?.setItem(storageKey, memory); }
      catch { adapter = null; }
      return clean;
    }
    function exportSaveCode() { return encodeSaveCode(load()); }
    function importSaveCode(code) {
      const parsed = decodeSaveCode(code);
      if (!parsed) return { ok: false, reason: '存档码无效或已损坏' };
      return { ok: true, save: save(parsed) };
    }
    function consumeBooster(id) {
      const data = load();
      if (!Object.hasOwn(game.DATA.BOOSTERS, id)) return { ok: false, reason: '未知道具', save: data };
      const def = game.DATA.BOOSTERS[id];
      if (data.boosters[id] > 0) {
        data.boosters[id]--;
        return { ok: true, source: 'stock', save: save(data) };
      }
      if (data.coins < def.coins || data.wool < def.wool) return { ok: false, reason: '金币或羊毛不足', save: data };
      data.coins -= def.coins;
      data.wool -= def.wool;
      return { ok: true, source: 'currency', save: save(data) };
    }
    function getDailyStatus() {
      const data = load(), daily = data.dailyQuests;
      const items = game.DATA.DAILY_QUESTS.map(q => {
        const progress = daily.progress[q.id], done = progress >= q.target, claimed = daily.claimed.includes(q.id);
        return { ...q, progress, done, claimed, ready: done && !claimed };
      });
      const allDone = items.every(q => q.done), bonusReady = allDone && !daily.bonusClaimed;
      const claimableCount = items.filter(q => q.ready).length + Number(bonusReady);
      return { date: daily.date, items, claimableCount, allDone, bonusReady, bonusClaimed: daily.bonusClaimed, save: data };
    }
    function grantDaily(data, reward) {
      data.coins += reward.coins;
      data.wool += reward.wool;
      for (const [id, count] of Object.entries(reward.boosters)) data.boosters[id] += count;
      return { ok: true, reward, save: save(data) };
    }
    function claimDailyQuest(questId) {
      const { items, save: data } = getDailyStatus();
      const quest = items.find(q => q.id === questId);
      if (!quest?.ready) return { ok: false, reason: quest?.claimed ? '已领取' : '任务尚未完成', save: data };
      data.dailyQuests.claimed.push(questId);
      return grantDaily(data, quest);
    }
    function claimDailyBonus() {
      const { bonusReady, bonusClaimed, save: data } = getDailyStatus();
      if (!bonusReady) return { ok: false, reason: bonusClaimed ? '已领取' : '请先完成全部任务', save: data };
      data.dailyQuests.bonusClaimed = true;
      return grantDaily(data, game.DATA.DAILY_BONUS);
    }
    function recordLevelResult(levelId, stars, totalLevels = game.DATA.LEVELS.length) {
      const data = load();
      if (!natural(stars) || stars > 3 || !natural(levelId) || levelId < 1 || levelId > totalLevels) return data;
      data.levelStars[levelId] = Math.max(data.levelStars[levelId] || 0, stars);
      data.levelFailStreak[levelId] = stars ? 0 :
        Math.min(Number.MAX_SAFE_INTEGER, (data.levelFailStreak[levelId] || 0) + 1);
      if (stars) {
        data.dailyQuests.progress.clear++;
        data.stats.levelsCleared++;
        data.winStreak = Math.min(Number.MAX_SAFE_INTEGER, (data.winStreak || 0) + 1);
        data.stats.bestWinStreak = Math.max(data.stats.bestWinStreak || 0, data.winStreak);
        data.unlockedLevel = Math.max(data.unlockedLevel, Math.min(totalLevels, levelId + 1));
      } else {
        data.winStreak = 0;
      }
      return save(data);
    }
    function unlockSheep(sheepId) {
      const data = load();
      if (game.DATA.SHEEP_CATALOG.some(s => s.id === sheepId)) {
        data.sheepInventory[sheepId] ??= { status: 'owned', unlockedAt: now(), capturedAt: null, rescueBadges: 0 };
      }
      return save(data);
    }
    function claimStarterSheep(sheepId) {
      const data = load(), sheep = game.DATA.SHEEP_CATALOG.find(s => s.id === sheepId);
      if (!sheep || data.starterSheepClaimed) return { claimedNow: false, sheep: null, save: data };
      data.starterSheepClaimed = true;
      data.sheepInventory[sheepId] ??= { status: 'owned', unlockedAt: now(), capturedAt: null, rescueBadges: 0 };
      return { claimedNow: true, sheep, save: save(data) };
    }
    function updateOnboarding(patch) {
      const data = load();
      for (const key of ['dismissed', 'petted', 'harvested', 'battledWithCompanion']) {
        if (typeof patch?.[key] === 'boolean') data.onboarding[key] = patch[key];
      }
      return save(data);
    }
    function claimOnboardingReward(coins = game.DATA.ONBOARDING_CONFIG.rewardCoins,
                                   wool = game.DATA.ONBOARDING_CONFIG.rewardWool) {
      const data = load();
      if (data.onboarding.rewardClaimed) return { claimedNow: false, coins: 0, wool: 0, save: data };
      data.onboarding.rewardClaimed = data.onboarding.dismissed = true;
      if (!natural(coins) || !natural(data.coins + coins)) coins = 0;
      if (!natural(wool) || !natural(data.wool + wool)) wool = 0;
      data.coins += coins;
      data.wool += wool;
      return { claimedNow: true, coins, wool, save: save(data) };
    }
    function setSoundMuted(muted) {
      return save({ ...load(), soundMuted: Boolean(muted) });
    }
    function setBgmEnabled(enabled) {
      return save({ ...load(), bgmEnabled: Boolean(enabled) });
    }
    function addBonusPoints(points) {
      const data = load();
      if (natural(points) && natural(data.bonusPoints + points)) data.bonusPoints += points;
      return save(data);
    }
    function credit(field, n) {
      const data = load();
      if (natural(n) && natural(data[field] + n)) data[field] += n;
      return save(data);
    }
    function addCoins(n) { return credit('coins', n); }
    function addWool(n) { return credit('wool', n); }
    function increaseAffection(data, id, amount) {
      if (!natural(amount) || data.sheepInventory[id]?.status !== 'owned') return 0;
      const old = data.sheepAffection[id] || 0;
      data.sheepAffection[id] = Math.min(Number.MAX_SAFE_INTEGER, old + amount);
      return data.sheepAffection[id] - old;
    }
    function addAffection(id, amount) {
      const data = load();
      return increaseAffection(data, id, amount) ? save(data) : data;
    }
    function feedSheepSnack(sheepId, coins = game.DATA.SNACK_CONFIG.coins, wool = game.DATA.SNACK_CONFIG.wool, points = game.DATA.SNACK_CONFIG.affection) {
      const data = load();
      const fail = reason => ({ ok: false, reason, gained: 0, affection: data.sheepAffection[sheepId] || 0, save: data });
      if (data.sheepInventory[sheepId]?.status !== 'owned') return fail('这只小羊现在不能喂食');
      if (![coins, wool, points].every(natural)) return fail('零食配置无效');
      if (data.coins < coins || data.wool < wool) return fail('金币或羊毛不足');
      data.coins -= coins;
      data.wool -= wool;
      const gained = increaseAffection(data, sheepId, points);
      return { ok: true, reason: '', gained, affection: data.sheepAffection[sheepId], save: save(data) };
    }
    function sheepRecord(data, id) {
      return data.sheepRecords[id] ??= { nickname: '', battles: 0, pets: 0 };
    }
    function setSheepNickname(sheepId, nickname) {
      const data = load();
      if (!Object.hasOwn(data.sheepInventory, sheepId)) return { ok: false, reason: '还未获得这只小羊', save: data };
      const cleaned = cleanNickname(nickname);
      sheepRecord(data, sheepId).nickname = cleaned;
      return { ok: true, nickname: cleaned, save: save(data) };
    }
    function recordSheepBattle(sheepId) {
      const data = load();
      if (!Object.hasOwn(data.sheepInventory, sheepId)) return data;
      sheepRecord(data, sheepId).battles++;
      return save(data);
    }
    function recordMaxCombo(chain) {
      const data = load();
      if (!natural(chain) || chain <= data.stats.maxCombo) return data;
      data.stats.maxCombo = chain;
      return save(data);
    }
    function petSheep(id, points = game.DATA.AFFECTION_CONFIG.petPoints, cooldownMs = game.DATA.AFFECTION_CONFIG.petCooldownMs) {
      const data = load(), time = now();
      const owned = data.sheepInventory[id]?.status === 'owned';
      if (owned) {
        data.dailyQuests.progress.pet++;
        sheepRecord(data, id).pets++;
      }
      let nextReadyAt = data.petCooldownAt[id] || 0, gained = 0;
      if (time >= nextReadyAt && natural(cooldownMs) && natural(time + cooldownMs)) {
        gained = increaseAffection(data, id, points);
        if (gained) nextReadyAt = data.petCooldownAt[id] = time + cooldownMs;
      }
      return { gained, affection: data.sheepAffection[id] || 0, nextReadyAt,
        remainingMs: Math.max(0, nextReadyAt - time), save: owned ? save(data) : data };
    }
    function collectAllWool(amountPerSheep, nextReadyAt) {
      const data = load(), time = now();
      const allSlots = [...data.pastureSlots, ...data.orchardSlots, ...data.forestSlots, ...data.starlightSlots];
      const harvestedIds = allSlots.filter(id => id && data.woolReadyAt[id] <= time);
      const count = harvestedIds.length;
      if (!count || !natural(amountPerSheep) || !amountPerSheep || !natural(nextReadyAt) ||
          !natural(data.wool + count * amountPerSheep)) {
        return { count: 0, woolAdded: 0, harvestedIds: [], save: data };
      }
      const woolAdded = count * amountPerSheep;
      data.wool += woolAdded;
      data.dailyQuests.progress.harvest += count;
      for (const id of harvestedIds) data.woolReadyAt[id] = nextReadyAt;
      return { count, woolAdded, harvestedIds, save: save(data) };
    }
    function collectWool(id, amount, nextReadyAt) {
      const data = load();
      const allSlots = [...data.pastureSlots, ...data.orchardSlots, ...data.forestSlots, ...data.starlightSlots];
      if (!allSlots.includes(id) || data.sheepInventory[id]?.status !== 'owned' ||
          data.woolReadyAt[id] > now() || !amount || !natural(amount) || !natural(data.wool + amount) ||
          !natural(nextReadyAt)) return data;
      data.wool += amount;
      data.dailyQuests.progress.harvest++;
      data.woolReadyAt[id] = nextReadyAt;
      return save(data);
    }
    function markAllWoolReady() {
      const data = load(), time = now();
      for (const id of [...data.pastureSlots, ...data.orchardSlots, ...data.forestSlots, ...data.starlightSlots]) if (id) data.woolReadyAt[id] = time;
      return save(data);
    }
    function buyDecoration(id, opts = {}) {
      const data = load(), def = game.DATA.DECORATIONS.find(d => d.id === id);
      const fail = reason => ({ ok: false, reason, save: data });
      if (!def) return fail('没有这种装饰');
      if (def.hidden && opts.allowHidden !== true) return fail('隐藏装饰仅限神秘牧羊人换购');
      if (data.decorOwned.includes(id)) return fail('已拥有');
      if (data.coins < def.cost.coins || data.wool < def.cost.wool) return fail('金币或羊毛不足');
      data.coins -= def.cost.coins;
      data.wool -= def.cost.wool;
      data.decorOwned.push(id);
      return { ok: true, save: save(data) };
    }
    function placeDecoration(id, x, y, pastureId = 'meadow') {
      const data = load();
      const key = ['orchard', 'forest', 'starlight'].includes(pastureId) ? pastureId : 'meadow';
      if (!data.decorOwned.includes(id) || !Number.isFinite(x) || !Number.isFinite(y)) return data;
      const list = data.decorPlacedByPasture[key];
      const point = list.find(p => p.id === id);
      if (point) Object.assign(point, { x, y });
      else list.push({ id, x, y });
      if (key === 'meadow') data.decorPlaced = list.map(p => ({ ...p }));
      return save(data);
    }
    function removeDecoration(id, pastureId = 'meadow') {
      const data = load();
      const key = ['orchard', 'forest', 'starlight'].includes(pastureId) ? pastureId : 'meadow';
      data.decorPlacedByPasture[key] = data.decorPlacedByPasture[key].filter(p => p.id !== id);
      if (key === 'meadow') data.decorPlaced = data.decorPlacedByPasture.meadow.map(p => ({ ...p }));
      return save(data);
    }
    function setActivePasture(pastureId) {
      const data = load();
      const def = game.DATA.PASTURES.find(p => p.id === pastureId);
      if (!def || data.unlockedLevel < def.unlockLevel) return data;
      data.activePasture = pastureId;
      return save(data);
    }
    function setPastureWeather(weatherId) {
      return save({ ...load(), pastureWeather: weatherId });
    }
    function setPastureTime(timeId) {
      const data = load();
      if (!game.DATA.PASTURE_TIMES.some(t => t.id === timeId)) return data;
      data.pastureTime = timeId;
      return save(data);
    }
    function exchangeSheep(sheepId, opts = {}) {
      const data = load();
      const fail = reason => ({ ok: false, reason, save: data });
      const sheep = game.DATA.SHEEP_CATALOG.find(s => s.id === sheepId);
      if (!sheep) return fail('没有这只小羊');
      if (sheep.rarity === 'hidden' && opts.allowHidden !== true) return fail('隐藏小羊请通过三星礼盒或神秘牧羊人获取');
      if (Object.hasOwn(data.sheepInventory, sheepId)) return fail('已拥有这只小羊');
      const cost = game.DATA.SHEEP_EXCHANGE_COST[sheep.rarity];
      if (!cost || data.coins < cost.coins || data.wool < cost.wool) return fail('金币或羊毛不足');
      data.coins -= cost.coins;
      data.wool -= cost.wool;
      data.sheepInventory[sheepId] = { status: 'owned', unlockedAt: now(), capturedAt: null, rescueBadges: 0 };
      return { ok: true, sheep, save: save(data) };
    }
    function claimMilestone(starsThreshold) {
      const data = load();
      const def = game.DATA.STAR_MILESTONES.find(m => m.stars === starsThreshold);
      const totalStars = Object.values(data.levelStars).reduce((a, b) => a + b, 0);
      if (!def || data.claimedMilestones.includes(starsThreshold) || totalStars < starsThreshold) {
        return { ok: false, milestone: def || null, save: data };
      }
      data.claimedMilestones.push(starsThreshold);
      data.coins += def.coins || 0;
      data.wool += def.wool || 0;
      return { ok: true, milestone: def, save: save(data) };
    }
    function placeOnPasture(sheepId, slotIndex, pastureId = 'meadow') {
      const data = load();
      const def = game.DATA.PASTURES.find(p => p.id === pastureId);
      const unlocked = def && data.unlockedLevel >= def.unlockLevel;
      const targetKey = unlocked && pastureId === 'orchard' ? 'orchardSlots' :
        unlocked && pastureId === 'forest' ? 'forestSlots' :
        unlocked && pastureId === 'starlight' ? 'starlightSlots' : 'pastureSlots';
      if (typeof sheepId !== 'string' || data.sheepInventory[sheepId]?.status !== 'owned' ||
          !natural(slotIndex) || slotIndex >= data[targetKey].length) return data;
      data.pastureSlots = data.pastureSlots.map(id => id === sheepId ? null : id);
      data.orchardSlots = data.orchardSlots.map(id => id === sheepId ? null : id);
      data.forestSlots = data.forestSlots.map(id => id === sheepId ? null : id);
      data.starlightSlots = data.starlightSlots.map(id => id === sheepId ? null : id);
      data[targetKey][slotIndex] = sheepId;
      data.woolReadyAt[sheepId] ??= now() + game.DATA.ECONOMY.woolCooldownMs;
      return save(data);
    }
    function recallToWarehouse(sheepId) {
      const data = load();
      data.pastureSlots = data.pastureSlots.map(id => id === sheepId ? null : id);
      data.orchardSlots = data.orchardSlots.map(id => id === sheepId ? null : id);
      data.forestSlots = data.forestSlots.map(id => id === sheepId ? null : id);
      data.starlightSlots = data.starlightSlots.map(id => id === sheepId ? null : id);
      data.activeBattle = null;
      return save(data);
    }
    function setActiveSheep(sheepId) {
      const data = load();
      const allSlots = [...data.pastureSlots, ...data.orchardSlots, ...data.forestSlots, ...data.starlightSlots];
      if (typeof sheepId !== 'string' || !allSlots.includes(sheepId)) return data;
      data.activeSheepId = sheepId;
      return save(data);
    }
    function claimLevelFirstThreeStar(levelId) {
      const data = load();
      if (!game.DATA.LEVELS.some(l => l.id === levelId) || data.levelFirstThreeStarClaimed[levelId])
        return { claimedNow: false, save: data };
      data.levelFirstThreeStarClaimed[levelId] = true;
      return { claimedNow: true, save: save(data) };
    }
    function saveActiveBattle(snapshot) {
      const data = load();
      data.activeBattle = snapshot;
      return save(data);
    }
    function clearActiveBattle() {
      return saveActiveBattle(null);
    }
    function settleBattle(after) {
      after.activeBattle = null;
      return save(after);
    }
    function applyDefenseOutcome(capturedSheepId, won, wolfConfig = game.DATA.WOLF_CONFIG) {
      const data = load();
      const after = game.Wolf.resolveDefenseState(data, capturedSheepId, won, wolfConfig, now());
      if (won === true) after.stats.wolfDefends++;
      return settleBattle(after);
    }
    function applyRescueOutcome(sheepId, won, wolfConfig = game.DATA.WOLF_CONFIG) {
      const data = load();
      data.activeBattle = null;
      if (!data.wolfState.rescueChances || data.sheepInventory[sheepId]?.status !== 'captured') return data;
      const after = game.Wolf.resolveRescueState(data, sheepId, won, wolfConfig);
      if (won === true) after.stats.wolfRescues++;
      return settleBattle(after);
    }
    function unlockAllLevels(totalLevels = game.DATA.LEVELS.length) {
      const data = load();
      data.unlockedLevel = totalLevels;
      return save(data);
    }
    function advanceWolfTrack(wolfConfig = game.DATA.WOLF_CONFIG) {
      const res = game.Wolf.advanceTrackState(load(), wolfConfig);
      return { ...res, save: save(res.save) };
    }
    function setRescueChances(count) {
      const data = load();
      const captured = Object.values(data.sheepInventory).some(item => item.status === 'captured');
      data.wolfState.rescueChances = captured && natural(count) ? count : 0;
      if (!captured || data.wolfState.rescueChances) data.wolfState.trackProgress = 0;
      return save(data);
    }
    function rotate(data, rng) {
      const d = game.DATA;
      data.shopRotation = game.Shop.generateRegularRotation(d.SHEEP_CATALOG, d.DECORATIONS, data,
        d.SHOP_CONFIG, now(), rng, data.shopRotation);
      return save(data);
    }
    function ensureShopRotation(rng) {
      // Only the rotation picker needs the expired IDs to avoid repeating the last shelf.
      const data = readSave(true);
      return !game.Shop.isRotationExpired(data.shopRotation, now()) ? { rotated: false, save: data } : { rotated: true, save: rotate(data,rng) };
    }
    function refreshShopManual(tab = 'all', rng) {
      if (typeof tab === 'function') { rng = tab; tab = 'all'; }
      const data = load(), { SHOP_CONFIG, SHEEP_CATALOG, DECORATIONS } = game.DATA;
      const allSheep = SHEEP_CATALOG.filter(s => s.rarity !== 'hidden').every(s => Object.hasOwn(data.sheepInventory, s.id));
      const allDecor = DECORATIONS.filter(d => !d.hidden).every(d => data.decorOwned.includes(d.id));
      if (tab === 'sheep' ? allSheep : tab === 'decor' ? allDecor : allSheep && allDecor) {
        return { ok: false, reason: '该页常驻商品已全部集齐，无需刷新啦', save: data };
      }
      const cost = SHOP_CONFIG.manualRefreshCoins;
      if (data.coins < cost) return { ok: false, reason: '金币不足', save: data };
      data.coins -= cost;
      return { ok: true, save: rotate(data,rng) };
    }
    function forceRefreshShop(rng) { return rotate(load(),rng); }
    function spawnShepherdVisit(rng) {
      const data = load(), d = game.DATA;
      data.shepherdVisit = game.Shop.generateShepherdVisit(d.SHEEP_CATALOG,d.DECORATIONS,data,
        d.SHEEP_EXCHANGE_COST,d.SHEPHERD_CONFIG,now(),rng);
      data.shepherdCooldown = d.SHEPHERD_CONFIG.cooldownGames;
      return save(data);
    }
    function clearShepherdVisit() { return save({ ...load(), shepherdVisit: null }); }
    function tickShepherdCooldown() {
      const data = load();
      data.shepherdCooldown = Math.max(0,data.shepherdCooldown - 1);
      return save(data);
    }
    function buyShepherdOffer(offerId) {
      const data = load(), visit = data.shepherdVisit, time = now();
      const fail = reason => ({ ok: false, reason, save: data });
      if (!game.Shop.isShepherdActive(visit,time)) return fail('牧羊人已离开');
      const offer = visit.offers.find(o => o.offerId === offerId);
      if (!offer || visit.purchasedIds.includes(offerId)) return fail('商品已售罄');
      const { kind, itemId, coins, wool } = offer;
      if ((kind === 'sheep' && data.sheepInventory[itemId]) ||
          (kind === 'decor' && data.decorOwned.includes(itemId))) return fail('已拥有');
      if (data.coins < coins || data.wool < wool) return fail('金币或羊毛不足');
      data.coins -= coins;
      data.wool -= wool;
      if (kind === 'sheep') {
        data.sheepInventory[itemId] = { status: 'owned', unlockedAt: time, capturedAt: null, rescueBadges: 0 };
      } else if (kind === 'decor') data.decorOwned.push(itemId);
      else {
        if (!natural(data.coins + offer.grantCoins) || !natural(data.wool + offer.grantWool)) {
          return { ok: false, reason: '资源已达上限', save: load() };
        }
        data.coins += offer.grantCoins;
        data.wool += offer.grantWool;
      }
      visit.purchasedIds.push(offerId);
      return { ok: true, offer, save: save(data) };
    }
    function tickWolfCooldown() {
      const data = load();
      data.wolfState.cooldownGames = Math.max(0, data.wolfState.cooldownGames - 1);
      return save(data);
    }
    function grantDailyChallengeReward(data, reward) {
      data.coins += reward?.coins || 0;
      data.wool += reward?.wool || 0;
      for (const [bId, cnt] of Object.entries(reward?.boosters || {})) {
        if (Object.hasOwn(data.boosters, bId) && natural(cnt)) data.boosters[bId] += cnt;
      }
    }
    function recordDailyChallengeResult(finalScore, stars, reward = game.DATA.DAILY_CHALLENGE_REWARD, challengeDate = null) {
      const data = load();
      const today = localDayKey(now());
      const settledDate = validDayKey(challengeDate) ? challengeDate : today;
      const isCrossDay = settledDate !== today;
      if (data.dailyChallenge.date !== today) {
        data.dailyChallenge = { date: today, cleared: false, bestScore: 0, bestStars: 0, rewardClaimed: false };
      }
      let firstClearNow = false;
      if (isCrossDay) {
        if (stars > 0 && !data.dailyChallengeClaimedDates.includes(settledDate)) {
          firstClearNow = true;
          data.dailyChallengeClaimedDates.push(settledDate);
          grantDailyChallengeReward(data, reward);
        }
        return { save: save(data), firstClearNow, isNewBest: false, reward, settledDate, today, isCrossDay: true };
      }
      const dc = data.dailyChallenge;
      const isNewBest = natural(finalScore) && finalScore > dc.bestScore;
      if (isNewBest) dc.bestScore = finalScore;
      if (natural(stars) && stars > dc.bestStars) dc.bestStars = Math.min(3, stars);
      if (stars > 0) {
        dc.cleared = true;
        if (!dc.rewardClaimed && !data.dailyChallengeClaimedDates.includes(today)) {
          dc.rewardClaimed = true;
          firstClearNow = true;
          data.dailyChallengeClaimedDates.push(today);
          grantDailyChallengeReward(data, reward);
          data.dailyQuests.progress.clear++;
        }
      }
      return { save: save(data), firstClearNow, isNewBest, reward, settledDate: today, today, isCrossDay: false };
    }
    function getTodayKey() { return localDayKey(now()); }
    return { claimStarterSheep, updateOnboarding, claimOnboardingReward,
      setSheepNickname, recordSheepBattle, recordMaxCombo, recordDailyChallengeResult, getTodayKey,
      consumeBooster, getDailyStatus, claimDailyQuest, claimDailyBonus, exportSaveCode, importSaveCode,
      load, save, setSoundMuted, setBgmEnabled, reset: () => save(fresh(now())), recordLevelResult, unlockSheep, addBonusPoints,
      addCoins, addWool, petSheep, addAffection, feedSheepSnack, collectAllWool, collectWool, markAllWoolReady, buyDecoration, placeDecoration, removeDecoration,
      ensureShopRotation, refreshShopManual, forceRefreshShop, spawnShepherdVisit, clearShepherdVisit,
      tickShepherdCooldown, buyShepherdOffer,
      setActivePasture, setPastureTime, setPastureWeather, exchangeSheep, claimMilestone,
      placeOnPasture, recallToWarehouse, applyDefenseOutcome, applyRescueOutcome, tickWolfCooldown,
      unlockAllLevels, setRescueChances, advanceWolfTrack, setActiveSheep, claimLevelFirstThreeStar, saveActiveBattle, clearActiveBattle };
  }
  game.Storage = { createStore, encodeSaveCode, decodeSaveCode };
})();
