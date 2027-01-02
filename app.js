(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  if (!document.getElementById('homeView')) return; // The test page loads the same scripts without the game UI.
  const { DATA, Audio: audio, Engine: engine, Wolf: wolf, Sheep, Shop } = game;
  const { LEVELS, TILES, SHEEP_CATALOG, WOLF_CONFIG: config } = DATA;
  const store = game.Storage.createStore();
  const $ = id => document.getElementById(id);
  const svgNS = 'http://www.w3.org/2000/svg';
  function ico(name, cls = '') {
    const svg = $('uiIconTemplate').content.firstElementChild.cloneNode(true);
    if (cls) svg.classList.add(cls);
    svg.firstElementChild.setAttribute('href', '#' + name);
    return svg;
  }
  const modal = $('modal'), effects = $('effects');
  const labels = ['绿叶', '苹果', '铃铛', '毛线', '星星', '草莓'];
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = window.matchMedia('(max-width: 740px)');
  const enterView = el => { if (motion.matches) return; el.classList.remove('view-enter'); void el.offsetWidth; el.classList.add('view-enter'); };
  const percentText = ratio => Math.round(100 * ratio) + '%';

  let save = store.load();
  let pastureBonus = null, harvestGreeting = false, pendingRaid = false, interruptedResult = null;
  let selectedChapter = 1, selectedLevelId = 1, hitTimer = null, toastTimer = null;

  const soundButtons = [$('soundHome'), $('soundPlay')];
  const bgmButtons = [$('bgmHome'), $('bgmPlay')];
  const bgmSceneLabels = { pasture: '牧场八音盒', pasture_night: '星夜摇篮曲', play: '闯关木琴', wolf: '狼战节拍' };
  let gameCtrl = null;
  function syncBgmScene(forced = null) {
    const level = gameCtrl?.level;
    const isNight = save.pastureTime === DATA.PASTURE_TIMES[DATA.PASTURE_TIMES.length - 1]?.id;
    const scene = forced || (level
      ? (['defense', 'rescue'].includes(level.kind) ? 'wolf' : 'play')
      : (isNight ? 'pasture_night' : 'pasture'));
    audio.setBgmScene?.(scene);
    const bgmOn = save.bgmEnabled !== false;
    for (const btn of bgmButtons) {
      btn.dataset.scene = scene;
      btn.title = bgmOn ? '关闭背景音乐（当前：' + (bgmSceneLabels[scene] || '牧场八音盒') + '）' : '开启背景音乐';
    }
  }
  function syncSound() {
    audio.setMuted(save.soundMuted);
    const bgmOn = save.bgmEnabled !== false;
    audio.setBgmEnabled(bgmOn);
    for (const btn of soundButtons) {
      btn.replaceChildren(ico(save.soundMuted ? 'ico_sound_off' : 'ico_sound_on'));
      btn.title = save.soundMuted ? '开启音效' : '关闭音效';
      btn.setAttribute('aria-pressed', String(save.soundMuted));
    }
    for (const btn of bgmButtons) {
      btn.setAttribute('aria-pressed', String(bgmOn));
      btn.classList.toggle('muted-bgm', !bgmOn || save.soundMuted);
    }
    syncBgmScene();
  }
  for (const btn of soundButtons) btn.onclick = () => {
    save = store.setSoundMuted(!audio.isMuted());
    syncSound();
    audio.select();
  };
  for (const btn of bgmButtons) btn.onclick = () => {
    save = store.setBgmEnabled(!(save.bgmEnabled !== false));
    syncSound();
    audio.select();
  };

  const owned = () => wolf.getOwnedSheep(SHEEP_CATALOG, save.sheepInventory);
  const captured = () => wolf.getCapturedSheep(SHEEP_CATALOG, save.sheepInventory);
  const allPastureSlots = () => [...save.pastureSlots, ...(save.orchardSlots || []), ...(save.forestSlots || []), ...(save.starlightSlots || [])];
  const currentPasture = () => ['orchard', 'forest', 'starlight'].includes(save.activePasture) ? save.activePasture : 'meadow';
  const currentPastureSlots = () => currentPasture() === 'orchard' ? save.orchardSlots :
    currentPasture() === 'forest' ? save.forestSlots :
    currentPasture() === 'starlight' ? save.starlightSlots : save.pastureSlots;
  const grazing = sheep => allPastureSlots().includes(sheep.id);
  const warehouseSheep = () => owned().filter(s => !grazing(s));
  const pastureLabel = source => source === 'meadow' ? '晴晴草地' : source === 'orchard' ? '蜜果果园' :
    source === 'forest' ? '雪绒林地' : source === 'starlight' ? '星光山坡' : '小羊仓库';
  const backHome = () => button('返回牧场', home);
  const tileIcon = id => TILES.find(t => t.id === id).icon;

  function node(tag, text, cls = '') {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = cls;
    return el;
  }
  function button(text, action, cls) {
    const el = node('button', text, cls);
    el.onclick = action;
    return el;
  }
  function decoration(img, url) {
    if (!url) return;
    img.onload = () => { img.hidden = false; };
    img.onerror = () => { img.hidden = true; };
    img.src = url;
  }
  decoration($('brandSheep'), DATA.ART.brandSheep);
  decoration($('pastureBg'), DATA.ART.pastureBg);

  const failedImages = new Set();
  function illustrated(url, fallback, cls) {
    const el = node('span', fallback, cls);
    if (!url || failedImages.has(url)) return el;
    const img = new Image();
    img.alt = '';
    img.draggable = false;
    img.onerror = () => {
      failedImages.add(url);
      el.textContent = fallback;
    };
    el.replaceChildren(img);
    img.src = url;
    return el;
  }
  const avatar = sheep => illustrated(sheep.avatarUrl, sheep.icon, 'avatar');
  function tileVisual(tile) {
    const visual = illustrated(tile.iconUrl, tile.icon, 'tile-visual');
    visual.setAttribute('role', 'img');
    visual.setAttribute('aria-label', labels[TILES.indexOf(tile)]);
    return visual;
  }
  const crateVisual = () => illustrated(DATA.ART.tileCrate, '🍯', 'tile-visual crate-art');
  const mudVisual = () => illustrated(DATA.ART.tileMud, '🟫', 'tile-visual mud-art');
  const iceVisual = () => illustrated(DATA.ART.tileIce, '❄️', 'ice-art');
  const fenceVisual = () => illustrated(DATA.ART.tileFence, '🪵', 'tile-visual fence-art');
  function wolfAvatar(hurt = false) {
    return illustrated(hurt ? DATA.ART.wolfHurt : DATA.ART.wolfNormal, '🐺',
      hurt ? 'wolf-portrait wolf-hurt' : 'wolf-portrait');
  }
  function wolfHit(isCrit) {
    audio.wolfHit(isCrit);
    clearTimeout(hitTimer);
    const hud = $('combatHud');
    hud.classList.remove('boss-hit', 'boss-crit');
    const face = wolfAvatar(true);
    if (!motion.matches) face.classList.add('wobble');
    $('wolfFace').replaceChildren(face);
    void hud.offsetWidth;
    hud.classList.add('boss-hit');
    hud.classList.toggle('boss-crit', isCrit);
    hitTimer = setTimeout(() => {
      hud.classList.remove('boss-hit', 'boss-crit');
      $('wolfFace').replaceChildren(wolfAvatar());
    }, 420);
  }
  const badge = s => node('small', s.rarityLabel, 'rarity ' + s.rarity);
  function sheepRow(s, detail, action, displayName = s.name) {
    const el = action ? button('', action, 'entry') : node('div', '', 'entry');
    el.append(avatar(s), node('b', displayName), badge(s), node('small', detail));
    return el;
  }
  function stars(n) {
    const el = node('span', '', 'stars');
    el.append(node('b', '★'.repeat(n)), '★'.repeat(3 - n));
    el.setAttribute('aria-label', n + ' 星');
    return el;
  }
  function goalSummary(item) {
    const parts = [];
    if (item.mud?.length) {
      const layers = item.mud.reduce((sum, [,, n = 1]) => sum + n, 0);
      parts.push(item.goals.length > 1 ? '清泥' : '清除 ' + layers + (layers > item.mud.length ? ' 层厚泥' : ' 层泥潭'));
    }
    if (item.crate?.length) {
      const layers = item.crate.reduce((sum, [,, n = 1]) => sum + n, 0);
      parts.push(item.goals.length > 1 ? '🍯果筐' : '打破 ' + layers + ' 层果筐');
    }
    if (item.ice?.length) {
      const layers = item.ice.reduce((sum, [,, n = 1]) => sum + n, 0);
      parts.push(item.goals.length > 1 ? '🧊冰块' : '解冻 ' + layers + ' 层冰封');
    }
    const collect = item.goals.filter(g => g.type === 'collect');
    const summary = node('small', parts.join(' + '), 'summary');
    collect.forEach((goal, i) => {
      summary.append(i ? ' + ' : parts.length ? ' + 收集 ' : '收集 ',
        tileVisual(TILES.find(t => t.id === goal.tile)), '×' + goal.count);
    });
    return summary;
  }
  function makeHeadshot(sheep) {
    const crop = node('span', '', 'portrait-crop');
    if (sheep) {
      const [fx = 50, fy = 38, scale = 1.45] = sheep.portraitFocus || [];
      crop.style.setProperty('--pf-x', (50 - fx) + '%');
      crop.style.setProperty('--pf-y', (50 - fy) + '%');
      crop.style.setProperty('--pf-s', String(scale));
      if (sheep.avatarUrl) {
        const img = document.createElement('img');
        img.src = sheep.avatarUrl;
        img.alt = '';
        img.draggable = false;
        img.onerror = () => { crop.textContent = sheep.icon || '🐑'; };
        crop.append(img);
      } else {
        crop.textContent = sheep.icon || '🐑';
      }
    } else {
      crop.textContent = '🐑';
    }
    return crop;
  }

  function closeBonusPopover() {
    $('pastureBonusPopover').hidden = true;
    $('pastureBonus').setAttribute('aria-expanded', 'false');
  }

  const session = {
    get save() { return save; }, set save(value) { save = value; },
    get pastureBonus() { return pastureBonus; }, set pastureBonus(value) { pastureBonus = value; },
    get harvestGreeting() { return harvestGreeting; }, set harvestGreeting(value) { harvestGreeting = value; },
    get pendingRaid() { return pendingRaid; }, set pendingRaid(value) { pendingRaid = value; },
    get interruptedResult() { return interruptedResult; }, set interruptedResult(value) { interruptedResult = value; }
  };
  const ui = { $, modal, motion, node, button, illustrated, avatar, badge, sheepRow, stars, ico, enterView };
  let pasture, modals, battleCtrl, rewardView;
  const ctx = {
    store, session, ui, audio, mobile,
    getPasture: () => pasture,
    home, show, syncBgmScene, closeBonusPopover,
    stopTicker: () => modals.stopTicker(),
    makeHeadshot, tileVisual, crateVisual, mudVisual, iceVisual, fenceVisual,
    wolfAvatar, wolfHit, clearWolfHitTimer: () => clearTimeout(hitTimer),
    buildCompanionSwitcher: (...a) => buildCompanionSwitcher(...a),
    start: (...a) => gameCtrl.start(...a),
    placeGrazingSheep: (...a) => modals.placeGrazingSheep(...a),
    resumeBattle: snapshot => gameCtrl.resumeBattle(snapshot),
    battleResult: (...a) => battleCtrl.battleResult(...a),
    levelResult: () => rewardView.levelResult(),
    updateDevStatus: () => updateDevStatus(),
    getPlayState: () => gameCtrl.getPlayState(),
    helpers: { currentPasture, currentPastureSlots, allPastureSlots, owned, captured, grazing, warehouseSheep, pastureLabel, tileIcon, labels }
  };
  modals = game.ModalsView.createModalsView(ctx);
  const { syncDailyBadge, openDailyQuests, album, openWarehouse, openShepherdShop, picker, visit, startTicker, updateTimers } = modals;
  battleCtrl = game.BattleController.createBattleController(ctx);
  const { wolfChapter, raid, rescue, battleResult } = battleCtrl;
  rewardView = game.Reward.createRewardView(ctx);
  const { renderMilestones, renderDailyChallengeBtn } = rewardView;
  gameCtrl = game.GameController.createGameController(ctx);
  const { startLevel, resumeBattle } = gameCtrl;
  pasture = game.PastureView.createPastureView({
    store, home, show, picker, visit, openWarehouse, startTicker,
    onOnboardingChange: renderOnboarding, onDailyChange: syncDailyBadge,
    openShepherd: openShepherdShop, openRescue: rescue, session, ui
  });

  function mobileTab(tab, animate = true) {
    const changed = $('dashboard').dataset.mobileTab !== tab;
    if (tab !== 'pasture') pasture.exitFullscreen?.();
    $('homeView').dataset.mobileTab = $('dashboard').dataset.mobileTab = tab;
    $('tabPasture').setAttribute('aria-current', tab === 'pasture' ? 'page' : 'false');
    $('tabLevels').setAttribute('aria-current', tab === 'levels' ? 'page' : 'false');
    if (tab === 'pasture') pasture.resume();
    else pasture.pause();
    if (mobile.matches && animate && changed) enterView(tab === 'pasture' ? $('meadowPanel') : $('dashboard').querySelector('.selector'));
    if (mobile.matches) window.scrollTo(0, 0);
  }
  $('tabPasture').onclick = () => mobileTab('pasture');
  $('tabLevels').onclick = () => mobileTab('levels');
  $('tabSheep').onclick = album;
  $('tabShop').onclick = () => pasture.shop();
  $('quickPlay').onclick = () => startLevel(LEVELS[save.unlockedLevel - 1]);

  function show(title, content, actions, celebrate = false, opts = {}) {
    pasture.pause();
    modal.classList.remove('raid-alert', 'raid-fullscreen', 'raid-skip', 'capture-fullscreen',
      'victory-fullscreen', 'rally-fullscreen', 'reunion-fullscreen', 'farewell-fullscreen');
    const canDismiss = opts.dismissible ?? (!gameCtrl.level && actions.length > 0 && !content.some(el => el?.classList?.contains?.('gift-area')));
    modal.classList.toggle('is-dismissible', canDismiss);
    $('modalClose').hidden = !canDismiss;
    modal.onclick = e => {
      if (e.target === modal && modal.classList.contains('is-dismissible')) modal.close();
    };
    modal.classList.toggle('celebrate', celebrate);
    gameCtrl.clearHint();
    gameCtrl.deselect();
    gameCtrl.state = 'modal';
    gameCtrl.renderBoosters();
    $('useSkill').disabled = true;
    updateDevStatus();
    $('title').textContent = title;
    $('content').replaceChildren(...content);
    $('actions').replaceChildren(...actions);
    if (!modal.open) modal.showModal();
    $('content').scrollTop = 0;
  }

  function home(opts = {}) {
    const returning = $('homeView').hidden;
    if (harvestGreeting) {
      if (save.pastureSlots.some(Boolean)) store.markAllWoolReady();
      harvestGreeting = false;
    }
    gameCtrl.clearHint();
    gameCtrl.clearCompanionSpeech();
    closeBonusPopover();
    modal.close();
    gameCtrl.deselect();
    effects.replaceChildren();
    gameCtrl.clearPlayFX();
    gameCtrl.state = 'idle';
    gameCtrl.level = null;
    gameCtrl.renderBoosters();
    $('homeView').hidden = false;
    $('playView').hidden = true;
    save = store.load();
    syncSound();
    pastureBonus = Sheep.computePastureBonus(SHEEP_CATALOG, save, DATA.PASTURE_CONFIG);
    const { grazingCount, scoreRatio, battlePointsRatio, wolfExtraMoves, activeSynergies } = pastureBonus;
    $('pastureBonus').replaceChildren(ico('ico_spark'), grazingCount
      ? ' +' + percentText(scoreRatio) + (activeSynergies.length ? ' · ' + activeSynergies.length + '羁绊' : '') + ' ▾'
      : ' 放牧加成 ▾');
    const popTitle = node('div', '', 'bonus-pop-head');
    popTitle.append(node('b', '放牧加成详情'), node('small', grazingCount ? grazingCount + ' 只小羊生效' : '暂未放牧'));
    const statList = node('div', '', 'bonus-pop-stats');
    statList.append(
      node('span', '🎯 闯关得分 +' + percentText(scoreRatio)),
      node('span', '⚔️ 狼战积分 +' + percentText(battlePointsRatio))
    );
    if (wolfExtraMoves > 0) statList.append(node('span', '🐾 狼战步数 +' + wolfExtraMoves + ' 步'));
    const synBox = node('div', '', 'bonus-pop-synergies');
    if (activeSynergies.length) {
      for (const s of activeSynergies) {
        const line = node('div', '', 'bonus-syn-row');
        line.append(node('b', s.name), node('small', s.desc));
        synBox.append(line);
      }
    } else {
      synBox.append(node('small', grazingCount ? '同系小羊满 2 只即可激活羁绊' : '放牧小羊后自动生效技能与得分加成'));
    }
    $('pastureBonusPopover').replaceChildren(popTitle, statList, synBox);
    updateDevStatus();
    $('count').textContent = owned().length + '/' + SHEEP_CATALOG.length;
    pasture.wallet();
    syncDailyBadge();
    const curSlots = currentPastureSlots();
    $('grazing').textContent = curSlots.filter(Boolean).length + ' / ' + curSlots.length + ' 放牧中';
    const restCount = warehouseSheep().length;
    $('openWarehouse').replaceChildren(ico('ico_crate'), restCount ? ' 仓库 (' + restCount + ')' : ' 仓库');
    pasture.render(opts);
    mobileTab('pasture', !returning);
    const lost = captured(), left = save.wolfState.rescueChances;
    $('hint').hidden = false;
    const track = save.wolfState.trackProgress || 0, goal = config.trackGoal || 3;
    $('hint').textContent = lost.length
      ? (left ? '大灰狼押着小羊蹲在牧场里啦！点击大灰狼发起营救' :
        '🐾 追踪大灰狼足迹：' + track + ' / ' + goal + '（再通关 ' + Math.max(1, goal - track) + ' 关直接开启 5 次营救，或击退下次来袭）')
      : !owned().length ? '摘满三颗星开礼盒，或攒资源邀请第一只小羊！' :
        owned().some(s => !grazing(s)) ? '点击「📦 仓库」，让休息的小羊来晒太阳' : '点点小羊，听听它想说什么';
    updateTimers();
    const totalStars = Object.values(save.levelStars).reduce((a, b) => a + b, 0);
    $('starCount').textContent = '★ ' + totalStars + ' / ' + (LEVELS.length * 3);
    renderMilestones(totalStars);
    renderDailyChallengeBtn();
    const currentItem = LEVELS.find(l => l.id === save.unlockedLevel) || LEVELS[0];
    selectedChapter = currentItem.chapter || 1;
    selectedLevelId = currentItem.id;
    renderAdventureMap();
    $('quickPlay').textContent = '继续挑战第 ' + save.unlockedLevel + ' 关 ›';
    renderOnboarding();
    if (returning) enterView($('dashboard'));
    if (pendingRaid && !modal.open) {
      pendingRaid = false;
      raid();
    }
  }

  function renderOnboarding() {
    const step = Sheep.getOnboardingStep(save);
    const card = $('onboardingCard');
    for (const id of ['openWarehouse', 'managePasture', 'continue']) $(id).classList.remove('guide-pulse');
    card.hidden = true;
    card.replaceChildren();
    $('hint').hidden = false;
    if (!step) return;
    if (step === 'complete') {
      const reward = store.claimOnboardingReward();
      save = reward.save;
      pasture.wallet();
      if (!reward.claimedNow) return;
      audio.giftOpen(false);
      show('牧场启程礼！', [
        node('p', '你已经学会照顾小羊并带它一起闯关啦！', 'breakdown'),
        node('p', '获得 🪙 +' + reward.coins + ' · 羊毛 +' + reward.wool, 'reward'),
        node('small', '小提示：点小羊的档案可以看故事和好感度，攒资源就能在商店装饰牧场或邀请新伙伴～')
      ], [button('逛逛牧场商店', () => pasture.shop(), 'primary'), backHome()], true);
      return;
    }
    card.className = 'onboarding-card step-' + step;
    card.hidden = false;
    $('hint').hidden = true;
    if (step === 'clear_l1') {
      card.append(illustrated(DATA.ART.brandSheep, '🐑', 'onboarding-sheep'),
        node('b', '欢迎来到晴晴牧场！'), node('span', '先通关第 1 关（任意星级），把第一只小羊带回家吧'),
        button('开始第 1 关 ›', () => startLevel(LEVELS[0]), 'primary'));
    } else if (step === 'place_sheep') {
      card.append(node('span', '引导 2/4 · 把仓库里的小羊放到牧场，自动设为出战伙伴'),
        button('去放牧 ›', () => openWarehouse('sheep'), 'primary'));
      $('openWarehouse').classList.add('guide-pulse');
      $('managePasture').classList.add('guide-pulse');
    } else if (step === 'interact') {
      card.append(node('span', '引导 3/4 · ' + (save.onboarding.petted ? '✓ 摸摸小羊' : '○ 点小羊摸摸头') +
        ' · ' + (save.onboarding.harvested ? '✓ 收取羊毛' : '○ 点毛线泡泡收羊毛')));
    } else {
      card.append(node('span', '引导 4/4 · ★ 出战伙伴已就绪（开局 +1 步），带它挑战第 2 关吧！'),
        button('挑战第 2 关 ›', () => startLevel(LEVELS[Math.min(1, save.unlockedLevel - 1)]), 'primary'));
      $('continue').classList.add('guide-pulse');
    }
    card.append(button('跳过', () => { store.updateOnboarding({ dismissed: true }); home(); }, 'guide-skip'));
  }

  function buildCompanionSwitcher(context, opts = {}) {
    const grazingList = Sheep.getGrazingSheep(SHEEP_CATALOG, save);
    const wrap = node('div', '', 'pre-companion-box' + (opts.compact ? ' is-compact' : ''));
    if (!grazingList.length) {
      const empty = node('div', '', 'pre-companion-empty');
      empty.append(node('small', '还没有放牧小羊出战，放一只上来就能带技能闯关啦～'));
      if (opts.allowPastureLink) empty.append(button('去放牧 ›', () => openWarehouse('sheep'), 'pre-link'));
      wrap.append(empty);
      return wrap;
    }
    const active = Sheep.getActiveCompanion(SHEEP_CATALOG, save);
    const rec = Sheep.recommendCompanion(grazingList, context);
    const head = node('div', '', 'pre-companion-head');
    head.append(node('small', '出战伙伴'), node('b', active ? Sheep.formatSheepShortName(active, save) : '未选'));
    if (active) head.append(node('span', active.skill.name + ' · ' + Sheep.formatSkillBadge(active, context.mode), 'pre-active-skill'));
    const strip = node('div', '', 'pre-companion-strip');
    for (const s of grazingList) {
      const isSelected = active?.id === s.id;
      const isRec = Boolean(rec && rec.id === s.id && grazingList.length > 1);
      const chip = button('', () => {
        if (isSelected) return;
        save = store.setActiveSheep(s.id);
        pastureBonus = Sheep.computePastureBonus(SHEEP_CATALOG, save, DATA.PASTURE_CONFIG);
        audio.sheepTap();
        opts.onSelect?.(s);
      }, 'pre-sheep-chip' + (isSelected ? ' active' : ''));
      chip.type = 'button';
      chip.setAttribute('aria-pressed', String(isSelected));
      chip.setAttribute('aria-label', '选择 ' + s.name + ' 出战：' + s.skill.desc);
      chip.title = s.name + ' · ' + s.skill.name + '：' + s.skill.desc;
      chip.append(makeHeadshot(s), node('span', Sheep.formatSheepShortName(s, save), 'chip-name'),
        node('small', Sheep.formatSkillBadge(s, context.mode), 'chip-skill'));
      if (isRec) chip.append(node('i', '荐', 'chip-rec'));
      strip.append(chip);
    }
    wrap.append(head, strip);
    return wrap;
  }

  function renderAdventureMap() {
    const chapters = DATA.CHAPTERS || [{ id: 1, name: '一 · 晴晴牧场', theme: 'meadow', range: [1, LEVELS.length], desc: '' }];
    const activeChapter = chapters.find(c => c.id === selectedChapter) || chapters[0];
    $('chapterTabs').replaceChildren(...chapters.map(ch => {
      const locked = save.unlockedLevel < ch.range[0];
      const btn = button(ch.name, () => {
        selectedChapter = ch.id;
        const chLevels = LEVELS.filter(l => l.chapter === ch.id);
        const target = chLevels.find(l => l.id === save.unlockedLevel) ||
          chLevels.filter(l => l.id <= save.unlockedLevel).slice(-1)[0] || chLevels[0];
        selectedLevelId = target.id;
        renderAdventureMap();
      }, ch.id === activeChapter.id ? 'chapter-tab active' : locked ? 'chapter-tab locked' : 'chapter-tab');
      if (locked) btn.prepend(ico('ico_lock'), ' ');
      btn.setAttribute('aria-pressed', String(ch.id === activeChapter.id));
      return btn;
    }));
    const chLevels = LEVELS.filter(l => l.chapter === activeChapter.id);
    const map = $('levels');
    map.className = 'chapter-map theme-' + (activeChapter.theme || 'meadow');
    const background = new Image();
    background.className = 'map-bg';
    background.alt = '';
    background.onerror = () => { background.hidden = true; };
    if (activeChapter.bgUrl) background.src = activeChapter.bgUrl;
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('class', 'map-trail');
    svg.setAttribute('aria-hidden', 'true');
    const points = chLevels.map(item => item.mapPos);
    const tangents = points.map((point, i) => {
      const prev = points[i - 1] || point, next = points[i + 1] || point;
      const dx = next[0] - prev[0], dy = next[1] - prev[1], length = Math.hypot(dx, dy);
      return [dx / length, dy / length];
    });
    const segments = points.slice(1).map((end, i) => {
      const start = points[i], reach = Math.hypot(end[0] - start[0], end[1] - start[1]) / 4;
      const a = start.map((value, axis) => value + reach * tangents[i][axis]);
      const b = end.map((value, axis) => value - reach * tangents[i + 1][axis]);
      const mid = a.map((value, axis) => (value + b[axis]) / 2);
      return ' Q ' + a.join(' ') + ' ' + mid.join(' ') + ' Q ' + b.join(' ') + ' ' + end.join(' ');
    });
    function trail(count, cls) {
      if (count < 2) return;
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('class', cls);
      path.setAttribute('d', 'M ' + points[0].join(' ') + segments.slice(0, count - 1).join(''));
      svg.append(path);
    }
    trail(chLevels.length, 'trail-locked');
    trail(chLevels.filter(item => item.id <= save.unlockedLevel).length, 'trail-lit');
    const fog = [];
    const caption = node('small', activeChapter.desc || '', 'chapter-desc');
    const pins = chLevels.map(item => {
      const unlocked = item.id <= save.unlockedLevel;
      const isSelected = item.id === selectedLevelId;
      const isCurrent = item.id === save.unlockedLevel;
      const pin = button('', () => {
        if (!unlocked) return;
        if (selectedLevelId === item.id) return startLevel(item);
        selectedLevelId = item.id;
        renderAdventureMap();
      }, 'map-pin' + (isSelected ? ' selected' : '') + (isCurrent ? ' current' : '') +
        (item.tier === 'boss' ? ' is-boss' : item.tier === 'hard' ? ' is-hard' : ''));
      pin.disabled = !unlocked;
      pin.style.left = item.mapPos[0] + '%';
      pin.style.top = item.mapPos[1] + '%';
      if (!unlocked) {
        const mist = node('span', '', 'map-fog');
        mist.setAttribute('aria-hidden', 'true');
        mist.style.left = pin.style.left;
        mist.style.top = pin.style.top;
        fog.push(mist);
      }
      pin.setAttribute('aria-label', '第 ' + item.id + ' 关 ' + item.name + (unlocked ? '' : '（未解锁）'));
      pin.setAttribute('aria-current', String(isSelected));
      pin.append(unlocked ? node('span', String(item.id), 'pin-num') : ico('ico_lock', 'pin-num'));
      if (unlocked && (item.tier === 'boss' || item.tier === 'hard')) {
        const tierIcon = DATA.DIFFICULTY_TIERS[item.tier]?.icon;
        if (tierIcon) pin.append(node('span', tierIcon, 'pin-tier'));
      }
      if (unlocked && !save.levelFirstThreeStarClaimed[item.id]) {
        const prize = node('span', '🐑', 'pin-prize');
        prize.title = '首三星奖励待领取';
        pin.append(prize);
      }
      const sCount = save.levelStars[item.id] || 0;
      pin.classList.toggle('cleared', sCount > 0);
      if (unlocked) pin.append(node('small', '★'.repeat(sCount) + '☆'.repeat(3 - sCount), 'pin-stars'));
      return pin;
    });
    map.replaceChildren(background, svg, ...fog, caption, ...pins);
    const currentItem = chLevels.find(item => item.id === save.unlockedLevel);
    if (currentItem) {
      const activeCompanion = Sheep.getActiveCompanion(SHEEP_CATALOG, save);
      const marker = node('span', '', 'map-companion');
      const [x, y] = currentItem.mapPos;
      const neighbors = chLevels.filter(item => item !== currentItem);
      const offsets = [[1, 0], [-1, 0], [0, 1], [0, -1], [.71, .71], [-.71, .71], [.71, -.71], [-.71, -.71]];
      const clearance = ([dx, dy]) => {
        const mx = x + 14 * dx, my = y + 19 * dy;
        return Math.min(mx, 100 - mx, (my - 8) * .75, (100 - my) * .75,
          ...neighbors.map(({ mapPos: [nx, ny] }) => Math.hypot(mx - nx, (my - ny) * .75) - 8));
      };
      const [dx, dy] = offsets.reduce((best, offset) => clearance(offset) > clearance(best) ? offset : best);
      marker.style.left = 'clamp(20px, calc(' + x + '% + var(--companion-gap) * ' + dx + '), 100% - 20px)';
      marker.style.top = 'clamp(20px, calc(' + y + '% + var(--companion-gap) * ' + dy + '), 100% - 20px)';
      marker.setAttribute('aria-hidden', 'true');
      marker.append(illustrated(activeCompanion?.avatarUrl || DATA.ART.brandSheep,
        activeCompanion?.icon || '🐑', 'map-companion-img'));
      map.append(marker);
    }
    const item = LEVELS.find(l => l.id === selectedLevelId) || chLevels[0];
    const unlocked = item.id <= save.unlockedLevel;
    const head = node('div', '', 'card-head');
    head.append(node('b', '第 ' + item.id + ' 关 · ' + item.name), stars(save.levelStars[item.id] || 0));
    const meta = node('div', '', 'card-meta');
    const tierDef = DATA.DIFFICULTY_TIERS[item.tier];
    if (tierDef) meta.append(node('span', tierDef.icon + ' ' + tierDef.label, 'tier-badge tier-' + item.tier));
    meta.append(node('small', item.difficultyLabel), goalSummary(item));
    if (!save.levelFirstThreeStarClaimed[item.id]) {
      meta.append(node('span', '🎁 首三星可开礼盒', 'first-prize'));
    }
    const streakTier = save.winStreak >= 1 ? engine.getWinStreakTier(save.winStreak, DATA.WIN_STREAK_CONFIG) : null;
    if (streakTier) {
      meta.append(node('span', '🔥 ' + save.winStreak + '连胜 · ' + streakTier.label, 'streak-badge'));
    }
    $('levelInfo').replaceChildren(head, meta);
    const levelCompanionEl = $('levelCompanion');
    const levelCtx = {
      mode: 'level',
      hasCollect: item.goals.some(g => g.type === 'collect'),
      hasObstacles: Boolean(item.mud?.length || item.crate?.length || item.ice?.length)
    };
    const renderLevelSwitcher = () => {
      const sw = buildCompanionSwitcher(levelCtx, {
        allowPastureLink: true,
        onSelect: s => {
          renderLevelSwitcher();
          const marker = $('levels').querySelector('.map-companion');
          if (marker) {
            marker.replaceChildren(illustrated(s.avatarUrl || DATA.ART.brandSheep, s.icon || '🐑', 'map-companion-img'));
          }
          pasture.render();
        }
      });
      levelCompanionEl.hidden = false;
      levelCompanionEl.replaceChildren(...sw.childNodes);
    };
    renderLevelSwitcher();
    $('continue').textContent = unlocked ? '开始挑战第 ' + item.id + ' 关' : '第 ' + item.id + ' 关未解锁';
    $('continue').disabled = !unlocked;
    $('continue').onclick = () => startLevel(item);
  }

  $('modalClose').onclick = () => modal.close();
  modal.oncancel = e => { if (!modal.classList.contains('is-dismissible')) e.preventDefault(); };
  modal.addEventListener('close', () => {
    if (modal.open) return;
    modals.stopTicker();
    if (!gameCtrl.level && gameCtrl.state === 'modal') {
      gameCtrl.state = 'idle';
      pasture.resume();
    }
    if (!$('homeView').hidden) updateTimers();
  });
  $('pastureBonus').onclick = e => {
    e.stopPropagation();
    const pop = $('pastureBonusPopover');
    const open = pop.hidden;
    pop.hidden = !open;
    $('pastureBonus').setAttribute('aria-expanded', String(open));
    audio.select();
  };
  document.addEventListener('pointerdown', e => {
    if (!$('pastureBonusPopover').hidden && !e.target.closest('#pastureBonus, #pastureBonusPopover')) {
      closeBonusPopover();
    }
  });
  $('dailyBtn').onclick = openDailyQuests;
  $('album').onclick = album;
  $('openWarehouse').onclick = () => openWarehouse();
  $('openShop').onclick = () => pasture.shop();
  $('continue').onclick = () => startLevel(LEVELS[save.unlockedLevel - 1]);

  function updateDevStatus() {
    if (!DATA.DEV_MODE) return;
    const { rescueChances, cooldownGames } = save.wolfState;
    $('devStatus').textContent = '拥有: ' + owned().length + ' | 被抓: ' + captured().length +
      ' | 连胜: ' + (save.winStreak || 0) +
      ' | 营救机会: ' + rescueChances + ' | 来袭冷却: ' + cooldownGames +
      ' | 追踪: ' + (save.wolfState.trackProgress || 0) + '/' + (config.trackGoal || 3) +
      ' | 牧羊人: ' + (Shop.isShepherdActive(save.shepherdVisit, Date.now()) ? '来访中' : '未到访') + ' · 冷却 ' + save.shepherdCooldown;
  }
  function devToast(message) {
    clearTimeout(toastTimer);
    $('devToast').textContent = message;
    $('devToast').hidden = false;
    toastTimer = setTimeout(() => { $('devToast').hidden = true; }, 3000);
  }
  function devButton(id, action) {
    const el = $(id);
    el.onclick = () => {
      const state = gameCtrl.state;
      if (!DATA.DEV_MODE || state !== 'idle') return;
      if (el.closest('[hidden]')) return;
      action();
    };
  }
  function quickDefense(won) {
    battleResult(won, wolf.buildDefenseBattle(owned(), config, wolfChapter()));
  }
  function quickRescue(won) {
    const sheep = captured()[0];
    if (!sheep) return devToast('没有被抓的小羊，请先触发防守失败。');
    if (!save.wolfState.rescueChances) return devToast('营救已锁定，请先触发防守胜利。');
    battleResult(won, wolf.buildRescueBattle(sheep, config, wolfChapter()));
  }
  if (DATA.DEV_MODE) {
    $('giftAll').textContent = '赠送全部 ' + SHEEP_CATALOG.length + ' 只羊';
    $('unlockAll').textContent = '解锁全部 ' + LEVELS.length + ' 关';
    $('devHome').hidden = $('devPlay').hidden = false;
    devButton('gift', () => {
      const sheep = SHEEP_CATALOG.find(s => !save.sheepInventory[s.id]);
      if (!sheep) return devToast('图鉴已集齐，被抓的小羊需要营救。');
      store.unlockSheep(sheep.id);
      home();
      devToast(sheep.name + '已送到仓库。');
    });
    devButton('giftAll', () => {
      SHEEP_CATALOG.forEach(s => store.unlockSheep(s.id));
      home();
      devToast('图鉴已集齐，被抓的小羊仍需营救。');
    });
    devButton('unlockAll', () => { store.unlockAllLevels(); home(); });
    devButton('devRefreshShop', () => { save = store.forceRefreshShop(); devToast('常驻商店已刷新'); });
    devButton('devSpawnShepherd', () => { store.spawnShepherdVisit(); home(); });
    devButton('devExpireShepherd', () => { store.clearShepherdVisit(); home(); });
    devButton('devResources', () => {
      store.addCoins(500);
      save = store.addWool(30);
      pasture.wallet();
    });
    devButton('devWoolReady', () => {
      save = store.markAllWoolReady();
      pasture.resume();
    });
    devButton('raid', raid);
    devButton('defenseLoss', () => quickDefense(false));
    devButton('defenseWin', () => quickDefense(true));
    devButton('clearChances', () => {
      store.setRescueChances(0);
      home();
      devToast('营救机会已归零。追踪足迹或击退下次来袭可解锁 5 次营救。');
    });
    devButton('rescueWin', () => quickRescue(true));
    devButton('rescueLoss', () => quickRescue(false));
    devButton('reset', () => {
      if (confirm('确定清空关卡、图鉴、积分和营救进度吗？')) { store.reset(); home(); }
    });
    devButton('levelWin', () => gameCtrl.quickLevel(true));
    devButton('levelLoss', () => gameCtrl.quickLevel(false));
    devButton('battleWin', () => gameCtrl.quickBattle(true));
    devButton('battleLoss', () => gameCtrl.quickBattle(false));
    devButton('chargeSkill', () => gameCtrl.chargeSkillNow());
  }

  game.App = { get state() { return gameCtrl.state; } };
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
  home();
  if (save.activeBattle) resumeBattle(save.activeBattle);
})();
