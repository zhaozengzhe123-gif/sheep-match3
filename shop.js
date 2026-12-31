(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  const pick = (items, rng) => items[Math.floor(rng() * items.length)];
  const isRotationExpired = (rotation, nowMs) => !(rotation?.expiresAt > nowMs);
  const isShepherdActive = (visit, nowMs) => visit?.expiresAt > nowMs;

  function generateRegularRotation(catalog, decorations, save, config, nowMs, rng = Math.random, prevRotation = null) {
    function select(items, slots, owned, previous = []) {
      return items.map(({ id }) => ({ id, rank: (owned(id) ? 2 : 0) + Number(previous.includes(id)), roll: rng() }))
        .sort((a,b) => a.rank - b.rank || a.roll - b.roll).slice(0, slots).map(o => o.id);
    }
    return { refreshedAt: nowMs, expiresAt: nowMs + config.refreshIntervalMs,
      decorIds: select(decorations.filter(d => !d.hidden), config.decorSlots,
        id => save.decorOwned.includes(id), prevRotation?.decorIds),
      sheepIds: select(catalog.filter(s => s.rarity !== 'hidden'), config.sheepSlots,
        id => Object.hasOwn(save.sheepInventory,id), prevRotation?.sheepIds) };
  }

  function shouldTriggerShepherd(save, config, nowMs, rng = Math.random) {
    return !isShepherdActive(save.shepherdVisit, nowMs) && !(save.shepherdCooldown > 0) && rng() < config.visitChance;
  }

  function bundle(offerId, label, desc, coins, wool, grantCoins, grantWool, tag = '限时换购') {
    return { offerId, kind: 'bundle', label, desc, coins, wool, grantCoins, grantWool, discount: 1, tag };
  }
  function item(kind, itemId, cost, discount, tag) {
    return { offerId: kind + '-' + itemId, kind, itemId, discount, tag,
      origCoins: cost.coins, origWool: cost.wool,
      coins: Math.round(cost.coins * discount), wool: Math.round(cost.wool * discount) };
  }
  function generateShepherdVisit(catalog, decorations, save, exchangeCosts, config, nowMs, rng = Math.random) {
    const offers = [];
    const sheep = catalog.filter(s => s.rarity === 'hidden' && !Object.hasOwn(save.sheepInventory,s.id));
    if (sheep.length) {
      const s = pick(sheep,rng), rate = pick(config.discounts,rng);
      const tag = rate === 1 ? '✨ 隐藏伙伴' : '有缘 ' + String(Math.round(rate*100)).replace(/0$/, '') + '折';
      offers.push(item('sheep', s.id, exchangeCosts[s.rarity], rate, tag));
    } else offers.push(bundle('bundle-starlight','星光毛绒谢礼','旅人赠予老朋友的限定羊毛补给',180,0,0,15,'老友特惠'));

    const available = decorations.filter(d => !save.decorOwned.includes(d.id));
    const pool = available.filter(d => d.hidden);
    const count = Math.min(pool.length, pool.length >= 2 && rng() < 0.7 ? 2 : 1);
    for (let i = 0; i < count; i++) {
      const [d] = pool.splice(Math.floor(rng()*pool.length),1);
      const rate = rng() < 0.45 ? 0.9 : 1;
      offers.push(item('decor',d.id,d.cost,rate,rate === 1 ? '✨ 隐藏限定' : '限定 9折'));
    }
    if (!count) offers.push(bundle('bundle-decor-gift','月光纪念包','集齐限定装饰的纪念补给',90,0,0,7,'收藏谢礼'));
    const curios = [
      bundle('curio-wool','优惠毛线包','金币换购 10 团软乎乎的羊毛',140,0,0,10),
      bundle('curio-coins','旅人钱袋','羊毛换购 220 枚闪亮金币',0,10,220,0)
    ];
    const regular = available.filter(d => !d.hidden);
    if (regular.length) {
      const d = pick(regular,rng);
      curios.push(item('decor',d.id,d.cost,0.75,'旅人 75折'));
    }
    offers.push(pick(curios,rng));
    return { id: 'visit-' + nowMs, arrivedAt: nowMs, expiresAt: nowMs + config.stayDurationMs,
      greeting: pick(config.greetings,rng), offers, purchasedIds: [] };
  }

  function formatCountdown(remainingMs) {
    const seconds = Math.max(0, Math.ceil(remainingMs/1000));
    return [Math.floor(seconds/60), seconds%60].map(n => String(n).padStart(2,'0')).join(':');
  }
  game.Shop = { isRotationExpired, generateRegularRotation, isShepherdActive, shouldTriggerShepherd,
    generateShepherdVisit, formatCountdown };
})();
