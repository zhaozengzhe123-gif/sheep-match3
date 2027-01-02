(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  if (!document.getElementById('homeView')) return; // The test page loads the same scripts without the game UI.
  const { DATA, Audio: audio } = game;
  const { LEVELS, TILES, SCORING, SHEEP_CATALOG, WOLF_CONFIG: config } = game.DATA;
  const { Engine: engine, Wolf: wolf, Sheep } = game;
  const store = game.Storage.createStore();
  const $ = id => document.getElementById(id);
  const grid = $('grid'), modal = $('modal');
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const labels = ['绿叶', '苹果', '铃铛', '毛线', '星星', '草莓'];
  const specialNames = { row:'横消', col:'竖消', bomb:'炸弹', bigBomb:'大炸弹', rainbow:'彩虹球' };
  const specialTips = {
    row:'消除后清整行', col:'消除后清整列', bomb:'消除后炸开 3×3 区域',
    bigBomb:'消除后炸开 5×5 区域', rainbow:'和相邻图块交换，清除该颜色'
  };
  const comboNames = {
    color:'同色消除', doubleRainbow:'全盘清除', rainbowLine:'彩虹直线', rainbowBomb:'彩虹轰炸',
    cross:'十字冲击', lineBomb:'宽十字冲击', doubleBomb:'双弹爆破'
  };
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const effects = $('effects');
  let state = 'idle', level, types, board, score, moves, hp, selected, pointer;
  let goalProgress = [], currentSpawnBias = null;
  let battleRuntime = null;
  let refill, defaultTip;
  let companion, pastureBonus, skillRuntime, initialMoves, baseScore;
  let boosterUses = { hammer: 0, shuffle: 0, extraMoves: 0 }, hammerArmed = false;
  let hintTimer, shakeTimer, resumeTimer;
  let speechTimer, reactTimer, recentCheers = [], lowMovesCheered = false, portraitKey = '';
  let idleCheerCooldownUntil = 0, hintShownForTurn = false, criticalMovesNudged = false;
  const playArea = grid.parentElement;
  const percentText = ratio => Math.round(100 * ratio) + '%';
  let selectedChapter = 1, selectedLevelId = 1;
  let save = store.load();
  const soundButtons = [$('soundHome'), $('soundPlay')];
  const bgmButtons = [$('bgmHome'), $('bgmPlay')];
  const burstPalette = {
    leaf: '#74c655', apple: '#ff7066', bell: '#f4b93b', yarn: '#b584f6',
    star: '#59b8ff', berry: '#ff7aa8', rainbow: '#ffcf56'
  };
  const bgmSceneLabels = { pasture: '牧场八音盒', pasture_night: '星夜摇篮曲', play: '闯关木琴', wolf: '狼战节拍' };
  function syncBgmScene(forced = null) {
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
      btn.textContent = save.soundMuted ? '🔇' : '🔊';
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
  const cell = p => grid.children[p.row * level.cols + p.col];
  const piece = p => cell(p).firstElementChild;
  const tileIcon = id => TILES.find(t => t.id === id).icon;
  function goalSummary(item) {
    const parts = [];
    if (item.mud?.length) {
      const layers = item.mud.reduce((sum, [,,n = 1]) => sum + n, 0);
      parts.push(item.goals.length > 1 ? '清泥' : '清除 ' + layers + (layers > item.mud.length ? ' 层厚泥' : ' 层泥潭'));
    }
    if (item.crate?.length) {
      const layers = item.crate.reduce((sum, [,,n = 1]) => sum + n, 0);
      parts.push(item.goals.length > 1 ? '🍯果筐' : '打破 ' + layers + ' 层果筐');
    }
    if (item.ice?.length) {
      const layers = item.ice.reduce((sum, [,,n = 1]) => sum + n, 0);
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
  const iceVisual = () => illustrated(DATA.ART.tileIce, '❄️', 'ice-art');
  const fenceVisual = () => illustrated(DATA.ART.tileFence, '🪵', 'tile-visual fence-art');
  function wolfAvatar(hurt = false) {
    return illustrated(hurt ? DATA.ART.wolfHurt : DATA.ART.wolfNormal, '🐺',
      hurt ? 'wolf-portrait wolf-hurt' : 'wolf-portrait');
  }
  let hitTimer;
  function wolfHit(isCrit) {
    audio.wolfHit(isCrit);
    clearTimeout(hitTimer);
    const face = wolfAvatar(true);
    if (!motion.matches) face.classList.add('wobble');
    $('wolfFace').replaceChildren(face);
    hitTimer = setTimeout(() => $('wolfFace').replaceChildren(wolfAvatar()), 420);
  }
  const badge = s => node('small', s.rarityLabel, 'rarity ' + s.rarity);
  function sheepRow(s, detail, action, displayName = s.name) {
    const el = action ? button('', action, 'entry') : node('div', '', 'entry');
    el.append(avatar(s), node('b', displayName), badge(s), node('small', detail));
    return el;
  }
  function stars(n) {
    const el = node('span', '', 'stars');
    el.append(node('b', '★'.repeat(n)), '★'.repeat(3-n));
    el.setAttribute('aria-label', n + ' 星');
    return el;
  }
  const { ECONOMY, AFFECTION_CONFIG } = DATA;
  let harvestGreeting = false, invalidStreak = 0, pendingRaid = false;
  const pasture = game.PastureView.createPastureView({
    store, home, show, picker, visit, openWarehouse, startTicker, onOnboardingChange: renderOnboarding, onDailyChange: syncDailyBadge,
    openShepherd: openShepherdShop, openRescue: rescue,
    session: { get save() { return save; }, set save(value) { save = value; } },
    ui: { $, modal, motion, node, button, illustrated, avatar, sheepRow }
  });
  const mobile = window.matchMedia('(max-width: 740px)');
  function mobileTab(tab) {
    if (tab !== 'pasture') pasture.exitFullscreen?.();
    $('homeView').dataset.mobileTab = $('dashboard').dataset.mobileTab = tab;
    $('tabPasture').setAttribute('aria-current', tab === 'pasture' ? 'page' : 'false');
    $('tabLevels').setAttribute('aria-current', tab === 'levels' ? 'page' : 'false');
    if (tab === 'pasture') pasture.resume();
    else pasture.pause();
    if (mobile.matches) window.scrollTo(0, 0);
  }
  $('tabPasture').onclick = () => mobileTab('pasture');
  $('tabLevels').onclick = () => mobileTab('levels');
  $('tabSheep').onclick = album;
  $('tabShop').onclick = () => pasture.shop();
  $('quickPlay').onclick = () => startLevel(LEVELS[save.unlockedLevel-1]);

  function show(title, content, actions, celebrate = false) {
    pasture.pause();
    modal.classList.remove('raid-alert', 'raid-fullscreen', 'raid-skip', 'capture-fullscreen',
      'victory-fullscreen', 'rally-fullscreen', 'reunion-fullscreen', 'farewell-fullscreen');
    modal.onclick = null;
    modal.classList.toggle('celebrate', celebrate);
    clearHint();
    deselect();
    state = 'modal';
    renderBoosters();
    $('useSkill').disabled = true;
    updateDevStatus();
    $('title').textContent = title;
    $('content').replaceChildren(...content);
    $('actions').replaceChildren(...actions);
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
  }
  function home(opts = {}) {
    if (harvestGreeting) {
      if (save.pastureSlots.some(Boolean)) store.markAllWoolReady();
      harvestGreeting = false;
    }
    clearHint();
    clearCompanionSpeech();
    closeBonusPopover();
    modal.close();
    deselect();
    effects.replaceChildren();
    clearPlayFX();
    state = 'idle';
    level = null;
    renderBoosters();
    $('homeView').hidden = false;
    $('playView').hidden = true;
    save = store.load();
    syncSound();
    pastureBonus = Sheep.computePastureBonus(SHEEP_CATALOG, save, DATA.PASTURE_CONFIG);
    const { grazingCount, scoreRatio, battlePointsRatio, wolfExtraMoves, activeSynergies } = pastureBonus;
    $('pastureBonus').textContent = grazingCount
      ? '✨ +' + percentText(scoreRatio) + (activeSynergies.length ? ' · ' + activeSynergies.length + '羁绊' : '') + ' ▾'
      : '✨ 放牧加成 ▾';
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
    $('grazing').textContent = grazingCount + ' / ' + (save.pastureSlots.length + save.orchardSlots.length + save.forestSlots.length + (save.starlightSlots?.length || 0)) + ' 放牧中';
    const restCount = warehouseSheep().length;
    $('openWarehouse').textContent = restCount ? '📦 仓库 (' + restCount + ')' : '📦 仓库';
    pasture.render(opts);
    mobileTab('pasture');
    const lost = captured(), left = save.wolfState.rescueChances;
    $('hint').hidden = false;
    const track = save.wolfState.trackProgress || 0, goal = config.trackGoal || 3;
    $('hint').textContent = lost.length
      ? (left ? '大灰狼押着小羊蹲在牧场里啦！点击大灰狼发起营救' :
        '🐾 追踪大灰狼足迹：' + track + ' / ' + goal + '（再通关 ' + Math.max(1, goal - track) + ' 关直接开启 5 次营救，或击退下次来袭）')
      : !owned().length ? '摘满三颗星开礼盒，或攒资源邀请第一只小羊！' :
        owned().some(s => !grazing(s)) ? '点击「📦 仓库」，让休息的小羊来晒太阳' : '点点小羊，听听它想说什么';
    updateTimers();
    const totalStars = Object.values(save.levelStars).reduce((a,b) => a+b, 0);
    $('starCount').textContent = '★ ' + totalStars + ' / ' + (LEVELS.length * 3);
    renderMilestones(totalStars);
    renderDailyChallengeBtn();
    const currentItem = LEVELS.find(l => l.id === save.unlockedLevel) || LEVELS[0];
    selectedChapter = currentItem.chapter || 1;
    selectedLevelId = currentItem.id;
    renderAdventureMap();
    $('quickPlay').textContent = '继续挑战第 ' + save.unlockedLevel + ' 关 ›';
    renderOnboarding();
    // Let the guide reward finish before opening a raid warning.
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
      const res = store.claimOnboardingReward();
      save = res.save;
      pasture.wallet();
      if (res.claimedNow) show('🎉 新手牧场启程礼！',
        [node('p', '已完成全部牧场引导！获赠 🪙 +' + res.coins + ' · 羊毛 +' + res.wool + '，快去商店挑选第一件牧场装饰吧！', 'reward')],
        [button('逛逛牧场商店', () => pasture.shop(), 'primary'), backHome()], true);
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
  function openGiftModal(title, reward, onDone, starter = null) {
    const boxWrap = node('div', '', 'gift-area');
    const isHidden = reward.kind === 'sheep' && reward.sheep.rarity === 'hidden';
    const giftBtn = button('', () => {
      audio.giftOpen(isHidden);
      const reveal = node('div', '', 'gift-reveal' + (isHidden ? ' hidden-reveal' : ''));
      if (reward.kind === 'sheep') {
        const s = reward.sheep;
        reveal.append(
          node('small', isHidden ? '✨ 传说隐藏伙伴 ✨' : '🎉 欢迎新伙伴！', 'gift-banner'),
          avatar(s), node('b', s.name), badge(s),
          node('p', s.skill.name + ' · ' + s.skill.desc)
        );
        const freeSlot = currentPastureSlots().indexOf(null);
        const openActions = [button('留在仓库', () => onDone(null, false))];
        if (freeSlot !== -1) openActions.unshift(
          button(starter ? '放上牧场（自动出战）' : '立即放到牧场放牧', () => onDone(s, true), 'primary'));
        $('actions').replaceChildren(...openActions);
      } else {
        reveal.append(node('small', '🎁 礼盒惊喜！', 'gift-banner'));
        if (reward.coins) reveal.append(node('p', '🪙 +' + reward.coins, 'gift-reward-big'));
        if (reward.wool) {
          const wRow = node('p', '', 'gift-reward-big');
          wRow.append(pasture.woolVisual(), '+' + reward.wool);
          reveal.append(wRow);
        }
        reveal.append(node('small', '已放入背包，可前往商店装饰或邀请小羊'));
        if (starter && currentPastureSlots().includes(null)) {
          $('actions').replaceChildren(
            button('收下并让' + starter.name + '出战', () => onDone(null, true), 'primary'),
            button('先留在仓库', () => onDone(null, false)));
        } else $('actions').replaceChildren(button('收下奖励', () => onDone(null, false), 'primary'));
      }
      boxWrap.replaceChildren(reveal);
    }, 'gift-box');
    giftBtn.id = 'giftBox';
    giftBtn.append(node('span', '🎁', 'gift-icon'), node('b', title), node('small', '点击拆开看看里面有什么！'));
    boxWrap.append(giftBtn);
    return boxWrap;
  }
  function renderMilestones(totalStars) {
    $('milestones').replaceChildren(...DATA.STAR_MILESTONES.map(ms => {
      const claimed = save.claimedMilestones.includes(ms.stars);
      const ready = !claimed && totalStars >= ms.stars;
      const cls = 'milestone-pill' + (claimed ? ' claimed' : ready ? ' ready' : '');
      const text = claimed ? '✓ ' + ms.stars + '★' : ms.guaranteedSheep ? '🎁 ' + ms.stars + '★' : ms.stars + '★';
      const btn = button(text, () => {
        if (claimed) return;
        if (!ready) return;
        const res = store.claimMilestone(ms.stars);
        if (!res.ok) return;
        save = res.save;
        pasture.wallet();
        if (ms.guaranteedSheep && owned().length < SHEEP_CATALOG.length) {
          const reward = engine.drawGiftBoxReward(SHEEP_CATALOG, save.sheepInventory, DATA.GIFT_BOX_CONFIG,
            Math.random, { guaranteedSheep: true });
          if (reward.kind === 'sheep') save = store.unlockSheep(reward.sheep.id);
          const wrap = openGiftModal(ms.label, reward, s => {
            if (s) {
              const pId = currentPasture();
              const free = currentPastureSlots().indexOf(null);
              if (free !== -1) placeGrazingSheep(s.id, free, pId);
            }
            home();
          });
          show(ms.label, [wrap], [], true);
        } else {
          audio.giftOpen(false);
          show(ms.label, [node('p', '获得 🪙 +' + ms.coins + ' · 羊毛 +' + ms.wool, 'reward')], [backHome()], true);
        }
      }, cls);
      btn.title = ms.label;
      btn.disabled = !ready;
      return btn;
    }));
  }
  function renderDailyChallengeBtn() {
    const btn = $('dailyChallengeBtn');
    if (!btn) return;
    const today = store.getTodayKey();
    const dc = save.dailyChallenge?.date === today ? save.dailyChallenge : { date: today, cleared: false, bestScore: 0, bestStars: 0 };
    const rw = DATA.DAILY_CHALLENGE_REWARD;
    btn.classList.toggle('is-cleared', Boolean(dc.cleared));
    const left = node('span', '', 'dc-left');
    left.append(node('b', '🌟 每日挑战（' + today.slice(5) + '）'),
      node('small', dc.cleared
        ? '✅ 已通关 · 最高 ' + dc.bestScore + ' 分 ' + '★'.repeat(dc.bestStars)
        : '首通奖 🪙' + rw.coins + ' · 🧶' + rw.wool + ' · 🔨' + (rw.boosters?.hammer || 1)));
    btn.replaceChildren(left, node('span', dc.cleared ? '刷高分 ›' : '挑战 ›', 'dc-cta'));
    btn.onclick = () => {
      if (state !== 'idle') return;
      const daily = engine.buildDailyChallenge(store.getTodayKey(), TILES);
      start({ ...daily, kind: 'level', isDaily: true });
    };
  }
  function chapterOf(levelId) {
    return LEVELS.find(l => l.id === levelId)?.chapter || 1;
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
        img.onerror = () => { crop.textContent = sheep.icon; };
        crop.append(img);
      } else {
        crop.textContent = sheep.icon;
      }
    } else {
      crop.textContent = '🐑';
    }
    return crop;
  }
  function buildCompanionSwitcher(context, opts = {}) {
    const wrap = node('div', '', opts.compact ? 'pre-companion compact' : 'pre-companion');
    const herd = Sheep.getGrazingSheep(SHEEP_CATALOG, save);
    const active = Sheep.getActiveCompanion(SHEEP_CATALOG, save);
    if (!herd.length) {
      const empty = node('div', '', 'pre-empty');
      empty.append(node('span', '🐑 暂未放牧伙伴'));
      if (opts.allowPastureLink) empty.append(button('去放牧 ›', () => openWarehouse('sheep'), 'pre-link'));
      else empty.append(node('small', '放牧小羊即可携伴参战'));
      wrap.append(empty);
      return wrap;
    }
    const recId = Sheep.recommendCompanion(herd, context);
    const head = node('div', '', 'pre-companion-head');
    const leftHead = node('div', '', 'pre-head-left');
    leftHead.append(node('span', '出战伙伴', 'pre-label'),
      node('b', active ? Sheep.formatSheepShortName(active, save) : '点击选择'));
    const pillText = active ? active.skill.name + ' · ' + Sheep.formatSkillBadge(active, context.mode) : '未选择';
    head.append(leftHead, node('span', pillText, 'pre-skill-pill'));
    const strip = node('div', '', 'pre-companion-strip');
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', '快捷切换出战伙伴');
    for (const s of herd) {
      const isSelected = s.id === active?.id;
      const chip = button('', () => {
        if (s.id === Sheep.getActiveCompanion(SHEEP_CATALOG, save)?.id) return;
        save = store.setActiveSheep(s.id);
        audio.sheepTap();
        opts.onSelect?.(s);
      }, 'pre-sheep-chip' + (isSelected ? ' is-selected' : ''));
      chip.type = 'button';
      chip.setAttribute('aria-pressed', String(isSelected));
      chip.title = s.name + ' · ' + s.skill.name + '：' + s.skill.desc;
      const avatarWrap = node('span', '', 'pre-chip-avatar');
      avatarWrap.append(makeHeadshot(s));
      if (s.id === recId) avatarWrap.append(node('i', '荐', 'chip-rec'));
      const textWrap = node('span', '', 'pre-chip-text');
      textWrap.append(node('span', Sheep.formatSheepShortName(s, save), 'pre-chip-name'),
        node('small', Sheep.formatSkillBadge(s, context.mode), 'pre-chip-tag'));
      chip.append(avatarWrap, textWrap);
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
      const label = (locked ? '🔒 ' : '') + ch.name;
      const btn = button(label, () => {
        selectedChapter = ch.id;
        const chLevels = LEVELS.filter(l => l.chapter === ch.id);
        const target = chLevels.find(l => l.id === save.unlockedLevel) ||
          chLevels.filter(l => l.id <= save.unlockedLevel).slice(-1)[0] || chLevels[0];
        selectedLevelId = target.id;
        renderAdventureMap();
      }, ch.id === activeChapter.id ? 'chapter-tab active' : locked ? 'chapter-tab locked' : 'chapter-tab');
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
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('class', 'map-trail');
    svg.setAttribute('aria-hidden', 'true');
    function trail(items, cls) {
      if (items.length < 2) return;
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('class', cls);
      path.setAttribute('d', 'M' + items.map(item => item.mapPos.join(' ')).join(' L'));
      svg.append(path);
    }
    trail(chLevels, 'trail-locked');
    trail(chLevels.filter(item => item.id <= save.unlockedLevel), 'trail-lit');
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
      pin.append(node('span', unlocked ? String(item.id) : '🔒', 'pin-num'));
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
      marker.style.left = 'calc(' + x + '% ' + (x < 50 ? '+' : '-') + ' var(--companion-gap))';
      marker.style.top = y + '%';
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
      const badgeEl = node('span', '🎁 首三星可开礼盒', 'first-prize');
      meta.append(badgeEl);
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
  const backHome = () => button('返回牧场', home);
  function sheepLocation(s) {
    if (save.sheepInventory[s.id]?.status === 'captured') return { text: '被抓走', pastureId: null, index: -1 };
    let idx = save.pastureSlots.indexOf(s.id);
    if (idx !== -1) return { text: '晴晴草地', pastureId: 'meadow', index: idx };
    idx = (save.orchardSlots || []).indexOf(s.id);
    if (idx !== -1) return { text: '蜜果果园', pastureId: 'orchard', index: idx };
    idx = (save.forestSlots || []).indexOf(s.id);
    if (idx !== -1) return { text: '雪绒林地', pastureId: 'forest', index: idx };
    idx = (save.starlightSlots || []).indexOf(s.id);
    if (idx !== -1) return { text: '星光山坡', pastureId: 'starlight', index: idx };
    return { text: '仓库', pastureId: null, index: -1 };
  }
  function syncDailyBadge() {
    const status = store.getDailyStatus();
    $('dailyBtn').classList.toggle('has-dot', status.claimableCount > 0);
    return status;
  }
  function openDailyQuests() {
    const status = syncDailyBadge();
    const rows = [node('small', status.date + ' · 每日零点刷新')];
    function claim(id) {
      const result = id ? store.claimDailyQuest(id) : store.claimDailyBonus();
      save = result.save;
      if (result.ok) audio.giftOpen(false);
      pasture.wallet();
      openDailyQuests();
      if (!result.ok) $('content').prepend(node('p', result.reason, 'missing'));
    }
    function rewardRow(item, bonus = false) {
      const row = node('div', '', bonus ? 'daily-row daily-bonus-card' : 'daily-row');
      const info = node('div', '');
      const progress = node('progress', '');
      progress.max = item.target;
      progress.value = Math.min(item.progress, item.target);
      progress.setAttribute('aria-label', item.name);
      const prizes = ['🪙 +' + item.coins];
      if (item.wool) prizes.push('🧶 +' + item.wool);
      for (const [id, n] of Object.entries(item.boosters)) {
        const def = DATA.BOOSTERS[id];
        prizes.push(def.icon + def.name + ' ×' + n);
      }
      info.append(node('b', item.name + ' · ' + progress.value + '/' + progress.max),
        node('small', item.desc), progress, node('small', prizes.join(' · '), 'daily-rewards'));
      const btn = button(item.claimed ? '已领取' : item.ready ? '领取' : '进行中',
        () => claim(item.id), item.ready ? 'primary' : '');
      btn.disabled = !item.ready;
      row.append(info, btn);
      return row;
    }
    for (const item of status.items) rows.push(rewardRow(item));
    rows.push(rewardRow({ ...DATA.DAILY_BONUS, name: '🎁 全勤礼袋', desc: '完成今天的全部任务',
      target: status.items.length, progress: status.items.filter(q => q.done).length,
      claimed: status.bonusClaimed, ready: status.bonusReady }, true));
    show('每日牧场任务', rows, [backHome()]);
  }

  function openBackupModal() {
    const box = node('div', '', 'backup-box');
    const out = node('textarea', ''), input = node('textarea', '');
    out.id = 'saveCodeOut';
    out.readOnly = true;
    out.value = store.exportSaveCode();
    out.setAttribute('aria-label', '当前存档码');
    input.id = 'saveCodeIn';
    input.placeholder = '粘贴 SHEEP1:... 存档码';
    input.setAttribute('aria-label', '要导入的存档码');
    out.spellcheck = input.spellcheck = false;
    const feedback = node('small', '');
    feedback.setAttribute('role', 'status');
    const copy = button('📋 复制存档码', async () => {
      feedback.className = '';
      try {
        if (!navigator.clipboard?.writeText) throw new Error();
        await navigator.clipboard.writeText(out.value);
        feedback.textContent = '已复制，请将存档码保存在安全的地方。';
      } catch {
        out.focus();
        out.select();
        feedback.textContent = '已选中存档码，请长按或按 Ctrl+C 复制。';
      }
    });
    const restore = button('📥 导入存档码', () => {
      if (!confirm('导入存档码将覆盖当前进度，确定导入吗？')) return;
      const result = store.importSaveCode(input.value);
      if (!result.ok) {
        feedback.className = 'missing';
        feedback.textContent = result.reason;
        return;
      }
      save = result.save;
      home();
      pasture.toast('💾 存档导入成功！');
      if (save.activeBattle) resumeBattle(save.activeBattle);
    }, 'primary');
    box.append(node('b', '备份当前进度'), out, copy, node('b', '恢复已有进度'), input, restore, feedback);
    show('💾 存档备份', [box], [button('返回图鉴', album), backHome()]);
  }

  function album() {
    const stats = Sheep.computePastureStats(SHEEP_CATALOG, DATA.DECORATIONS, LEVELS, save);
    const dossier = node('section', '', 'pasture-dossier');
    const tiles = node('div', '', 'dossier-grid');
    for (const [label, value] of [
      ['击退大灰狼', stats.wolfDefends + ' 次'], ['成功营救', stats.wolfRescues + ' 次'],
      ['最高连消', stats.maxCombo + ' 连'], ['累计通关', stats.levelsCleared + ' 次']
    ]) {
      const tile = node('div', '', 'dossier-tile');
      tile.append(node('small', label), node('b', value));
      tiles.append(tile);
    }
    dossier.append(node('h3', '🏡 牧场小档案'), tiles, node('div',
      '🐑 小羊 ' + stats.sheepOwned + '/' + stats.sheepTotal + ' · 🎨 装饰 ' + stats.decorOwned + '/' + stats.decorTotal +
      ' · ★ 星星 ' + stats.totalStars + '/' + stats.maxStars, 'dossier-collect'));
    const entries = SHEEP_CATALOG.map(s => {
      const item = save.sheepInventory[s.id];
      if (!item) return node('div', '🔒　未获得 · ' + s.rarityLabel, 'entry locked');
      const loc = sheepLocation(s);
      const tier = game.Pasture.getAffectionTier(save.sheepAffection[s.id]);
      const crown = tier.level >= DATA.PROFILE_CONFIG.bestFriendBadgeLevel ? ' ' + DATA.PROFILE_CONFIG.bestFriendBadgeIcon : '';
      return sheepRow(s, loc.text + ' · 🏅' + item.rescueBadges,
        item.status === 'owned' ? (loc.pastureId ? () => visit(s, loc.index, loc.pastureId) : () => visitWarehouse(s)) : null,
        Sheep.formatSheepDisplayName(s, save) + crown);
    });
    entries.push(node('p', '每关首次三星可拆🎁惊喜礼盒（金币、羊毛或小羊）。重复三星奖 ' + SCORING.repeatThreeStarBonus +
      ' 积分与 ' + ECONOMY.repeatThreeStarCoins + ' 金币，也可在商店「邀请小羊」直接兑换！'));
    show('小羊图鉴', [dossier, ...entries], [button('查看仓库', openWarehouse), button('邀请小羊', () => pasture.shop('', 'sheep')),
      button('💾 存档备份', openBackupModal), backHome()]);
  }
  function placeGrazingSheep(id, index, pastureId) {
    save = store.placeOnPasture(id, index, pastureId);
    if (!save.onboarding?.dismissed && !save.onboarding?.harvested) save = store.markAllWoolReady();
  }
  function swapIntoPasture(sheep, pastureId = currentPasture()) {
    const slots = pastureId === 'orchard' ? save.orchardSlots : pastureId === 'forest' ? save.forestSlots :
      pastureId === 'starlight' ? save.starlightSlots : save.pastureSlots;
    const pName = DATA.PASTURES.find(p => p.id === pastureId)?.name || '牧场';
    const rows = slots.map((id, i) => {
      const cur = SHEEP_CATALOG.find(s => s.id === id);
      if (!cur) return button('空位 ' + (i + 1) + ' · 放入' + sheep.name, () => {
        placeGrazingSheep(sheep.id, i, pastureId);
        home();
      }, 'entry empty-slot');
      return sheepRow(cur, '替换它 ›', () => {
        placeGrazingSheep(sheep.id, i, pastureId);
        home();
      });
    });
    show('替换「' + pName + '」哪只小羊？', [node('p', '将「' + sheep.name + '」放到' + pName + '：'), ...rows],
      [button('返回仓库', openWarehouse), backHome()]);
  }
  function renderSheepProfile(sheep, ctx) {
    const grazingHere = ctx.location === 'pasture';
    const tier = game.Pasture.getAffectionTier(save.sheepAffection[sheep.id]);
    const mood = grazingHere ? DATA.SHEEP_MOODS[pasture.getActorMood(sheep.id)] : null;
    const profile = Sheep.buildSheepProfile(sheep, SHEEP_CATALOG, save, tier, mood);
    const cfg = DATA.PROFILE_CONFIG;
    const head = node('div', '', 'sheep-profile-head');
    head.append(badge(sheep));
    if (profile.hasBestFriendBadge) {
      head.append(node('small', cfg.bestFriendBadgeIcon + ' ' + cfg.bestFriendBadgeLabel, 'best-friend-badge'));
    }
    const editor = node('form', '', 'nickname-editor');
    editor.hidden = true;
    const input = node('input', '');
    input.id = 'sheepNicknameInput';
    input.type = 'text';
    input.maxLength = cfg.maxNicknameLength;
    input.placeholder = '起个小名（最多' + cfg.maxNicknameLength + '字）';
    input.setAttribute('aria-label', '小羊的小名');
    const edit = button('✏️ 改小名', () => toggleEditor(editor.hidden));
    edit.setAttribute('aria-expanded', 'false');
    head.append(edit);
    function toggleEditor(open) {
      editor.hidden = !open;
      edit.setAttribute('aria-expanded', String(open));
      if (open) {
        input.value = profile.nickname;
        input.focus();
        input.select();
      } else edit.focus();
    }
    function rename(value) {
      const result = store.setSheepNickname(sheep.id, value);
      save = result.save;
      if (!result.ok) return home();
      renderSheepProfile(sheep, ctx);
    }
    editor.onsubmit = e => { e.preventDefault(); rename(input.value); };
    const submit = node('button', '保存', 'primary');
    const clear = button('清空', () => rename(''));
    const cancel = button('取消', () => toggleEditor(false));
    clear.type = cancel.type = 'button';
    editor.append(input, submit, clear, cancel);

    const portrait = node('div', '', 'profile-portrait' + (tier.aura ? ' aura-' + tier.aura : ''));
    portrait.append(avatar(sheep));
    const intro = node('div', '', 'profile-intro');
    const skill = node('div', '');
    skill.append(node('b', sheep.skill.name), node('small', sheep.skill.desc));
    intro.append(portrait, skill);
    const grid = node('div', '', 'sheep-archive-grid');
    const friend = profile.bestFriend;
    for (const [label, value] of [
      ['性格', profile.personalityName],
      ['当前心情', grazingHere ? profile.moodIcon + ' ' + profile.moodLabel : '😴 仓库休息'],
      ['好感度', tier.current + ' / ' + (tier.nextMin ?? '已满级')],
      ['陪伴天数', profile.companionDays + ' 天'],
      ['最好的朋友', friend ? friend.name + (friend.owned ? ' ✓' : '（未相遇）') : '待相遇'],
      ['喜欢的食物', profile.favoriteFood],
      ['出战次数', profile.battles + ' 次'],
      ['摸头 / 营救', '💕 ' + profile.pets + ' 次 · 🏅×' + profile.rescueBadges]
    ]) {
      const cell = node('div', '', 'archive-cell');
      cell.append(node('small', label), node('b', value));
      grid.append(cell);
    }
    const diary = node('section', '', 'sheep-diary');
    diary.append(node('h3', '📖 好感成长日记'));
    for (const entry of profile.stories) {
      const item = node('div', '', 'diary-item');
      if (entry.unlocked) {
        item.append(node('b', 'Lv.' + entry.level + ' · ' + entry.title), node('div', entry.text));
      } else {
        const tierName = DATA.AFFECTION_LEVELS.find(t => t.level === entry.level)?.name;
        item.classList.add('locked');
        item.textContent = '🔒 好感 Lv.' + entry.level + ' 解锁 · ' + tierName;
      }
      diary.append(item);
    }
    const info = [head, editor, intro, pasture.profile(sheep), grid, diary,
      node('div', '「' + profile.signatureLine + '」', 'profile-signature')];
    const actions = [];
    if (grazingHere) {
      if (save.activeSheepId === sheep.id) head.append(node('small', '★ 当前出战中', 'deployed'));
      else actions.push(button('设为出战伙伴', () => { store.setActiveSheep(sheep.id); home(); }, 'primary'));
      actions.push(button('移回仓库', () => { store.recallToWarehouse(sheep.id); home(); }),
        button('换一只羊', () => picker(ctx.index, ctx.pastureId)));
    } else {
      const freeSlot = currentPastureSlots().indexOf(null);
      const pName = pastureLabel(ctx.pastureId);
      actions.push(freeSlot !== -1
        ? button('放到' + pName, () => { placeGrazingSheep(sheep.id, freeSlot, ctx.pastureId); home(); }, 'primary')
        : button('替换' + pName + '中的羊', () => swapIntoPasture(sheep, ctx.pastureId), 'primary'),
        button('返回仓库', () => openWarehouse()));
    }
    show(profile.displayName, info, [...actions, backHome()], true);
  }
  function visitWarehouse(sheep) {
    renderSheepProfile(sheep, { location: 'warehouse', pastureId: currentPasture() });
  }
  const { Shop } = game;
  const portrait = () => illustrated(DATA.ART.shepherd, '🧑‍🌾', 'shepherd-portrait');
  let ticker;
  function stopTicker() {
    clearInterval(ticker);
    ticker = null;
  }
  function startTicker() {
    if (!ticker && !document.hidden && !$('homeView').hidden) ticker = setInterval(updateTimers, 1000);
  }
  function updateTimers() {
    if (document.hidden || $('homeView').hidden) return stopTicker();
    const now = Date.now(), visit = save.shepherdVisit;
    const special = modal.open && modal.querySelector('#shepherdCountdown');
    const regular = modal.open && modal.querySelector('#shopCountdown');
    const active = Shop.isShepherdActive(visit, now);
    if (!active && visit) {
      save = store.clearShepherdVisit();
      updateDevStatus();
    }
    const departed = pasture.syncShepherdTimer();
    if (active && special) special.textContent = Shop.formatCountdown(visit.expiresAt - now);
    if (!active && special) home();
    if (departed || (!active && visit)) pasture.toast('神秘牧羊人背起行囊继续远行啦！');
    if (regular) {
      if (Shop.isRotationExpired(save.shopRotation, now)) return pasture.shop('新一批商品已到', regular.dataset.tab);
      regular.textContent = Shop.formatCountdown(save.shopRotation.expiresAt - now);
    }
    if (active || regular) startTicker();
    else stopTicker();
  }
  document.addEventListener('visibilitychange', updateTimers);
  function placeOwned(id) {
    const pId = currentPasture();
    const point = game.Pasture.findOpenDecorSpot(id, save.decorPlacedByPasture[pId]);
    save = store.placeDecoration(id, point.x, point.y, pId);
    home();
    pasture.placed({ id, ...point });
  }
  function openShepherdShop(message = '') {
    const visit = save.shepherdVisit;
    if (!Shop.isShepherdActive(visit, Date.now())) {
      store.clearShepherdVisit();
      return home();
    }
    const welcome = node('div', '', 'shepherd-welcome');
    welcome.append(portrait(), node('span', visit.greeting));
    const timer = node('div', '⏳ 停留剩余 ', 'shop-timer-bar');
    const clock = node('span', Shop.formatCountdown(visit.expiresAt - Date.now()));
    clock.id = 'shepherdCountdown';
    timer.append(clock);
    const balance = node('p', '🪙 ' + save.coins + '　', 'balance');
    balance.append(pasture.woolVisual(), ' ' + save.wool + '　' + message);
    const rows = visit.offers.map(o => {
      const row = node('div', '', 'shop-row');
      const sheep = o.kind === 'sheep' ? SHEEP_CATALOG.find(s => s.id === o.itemId) : null;
      const decor = o.kind === 'decor' ? DATA.DECORATIONS.find(d => d.id === o.itemId) : null;
      const visual = sheep ? avatar(sheep) : decor ? illustrated(decor.imageUrl, decor.icon, 'decor-visual') :
        node('span', o.grantCoins ? '🪙' : '🎁', 'decor-visual');
      const info = node('div', '');
      info.append(node('span', o.tag, 'offer-tag'), node('b', sheep?.name || decor?.name || o.label),
        node('small', sheep?.skill.desc || decor?.desc || o.desc));
      function price(coins, wool, original) {
        const line = node(original ? 'del' : 'strong', '🪙 ' + coins + ' ', original ? 'price-orig' : '');
        line.append(pasture.woolVisual(), ' ' + wool);
        info.append(line);
      }
      if (o.discount < 1) price(o.origCoins, o.origWool, true);
      price(o.coins, o.wool, false);
      const actions = node('div', '', 'shop-actions');
      const purchased = visit.purchasedIds.includes(o.offerId);
      const owned = sheep ? save.sheepInventory[o.itemId] : decor && save.decorOwned.includes(o.itemId);
      if (purchased || owned) {
        actions.append(node('span', purchased ? '已购' : '已拥有', 'exchange-badge'));
        if (decor && purchased) {
          if (!save.decorPlacedByPasture[currentPasture()].some(p => p.id === decor.id))
            actions.append(button('立即摆放', () => placeOwned(decor.id), 'primary'));
          actions.append(button('去仓库摆放', () => openWarehouse('decor')));
        }
      } else actions.append(button('立即换购', () => {
        const result = store.buyShepherdOffer(o.offerId);
        save = result.save;
        if (result.ok && sheep) audio.giftOpen(true);
        pasture.wallet();
        openShepherdShop(result.ok ? '换购成功' : result.reason);
      }, 'primary'));
      row.append(visual, info, actions);
      return row;
    });
    show('神秘牧羊人', [welcome, timer, balance, ...rows], [backHome()]);
    startTicker();
  }
  function openWarehouse(tab = 'sheep') {
    const resting = warehouseSheep();
    const pId = currentPasture();
    const slots = currentPastureSlots();
    const pName = DATA.PASTURES.find(p => p.id === pId)?.name || '牧场';
    const tabs = node('div', '', 'shop-tabs');
    const decorations = tab === 'decor';
    const sheepTab = button('🐑 休息小羊 (' + resting.length + ')', () => openWarehouse());
    const decorTab = button('🎨 已得装饰 (' + save.decorOwned.length + ')', () => openWarehouse('decor'));
    sheepTab.setAttribute('aria-pressed', String(!decorations));
    decorTab.setAttribute('aria-pressed', String(decorations));
    tabs.append(sheepTab, decorTab);
    if (decorations) {
      const rows = DATA.DECORATIONS.filter(d => save.decorOwned.includes(d.id)).map(d => {
        const row = node('div', '', 'shop-row');
        const info = node('div', '');
        info.append(node('b', d.name));
        if (d.hidden) info.append(node('small', '✨ 隐藏限定', 'hidden-badge'));
        const onStage = save.decorPlacedByPasture[pId].some(p => p.id === d.id);
        info.append(node('small', pName + (onStage ? ' · 已摆放' : ' · 未摆放')));
        row.append(illustrated(d.imageUrl,d.icon,'decor-visual'), info,
          onStage ? button('收起', () => { store.removeDecoration(d.id,pId); home(); }) :
            button('摆放', () => placeOwned(d.id), 'primary'));
        return row;
      });
      if (!rows.length) rows.push(button('前往牧场商店 ›', () => pasture.shop()));
      return show('牧场仓库', [tabs, ...rows], [backHome()]);
    }
    const grazingCount = slots.filter(Boolean).length;
    const freeSlot = slots.indexOf(null);
    const content = [node('p', resting.length
      ? '当前共有 ' + resting.length + ' 只小羊在仓库休息（' + pName + ' ' + grazingCount + ' / ' + slots.length + '）'
      : owned().length ? '仓库里现在没有休息的小羊，大家都在牧场晒太阳啦！'
        : '还没有小羊，去闯关开礼盒或攒资源邀请第一只小羊吧！', 'warehouse-summary')];
    if (resting.length) {
      resting.forEach(s => {
        const row = node('div', '', 'warehouse-row');
        const mainBtn = button('', () => visitWarehouse(s), 'warehouse-main');
        const info = node('div', '');
        const title = node('div', '', 'warehouse-title');
        title.append(node('b', s.name), badge(s));
        info.append(title, node('small', s.skill.name + ' · ' + s.skill.desc));
        mainBtn.append(avatar(s), info);
        const quick = freeSlot !== -1
          ? button('放到' + pName + ' ›', () => { placeGrazingSheep(s.id, freeSlot, pId); home(); }, 'primary')
          : button('替换上场 ›', () => swapIntoPasture(s, pId), 'primary');
        row.append(mainBtn, quick);
        content.push(row);
      });
    }
    show('小羊仓库', [tabs, ...content], [button('查看图鉴', album), backHome()]);
  }
  function picker(index, pastureId = currentPasture()) {
    const rows = owned().filter(s => !grazing(s)).map(s => sheepRow(s, '放牧 ›', () => {
      placeGrazingSheep(s.id, index, pastureId);
      home();
    }));
    if (!rows.length) rows.push(node('p', '仓库里暂时没有可放牧的小羊。挑战关卡开惊喜礼盒、在商店邀请小羊，或把放牧中的小羊移回仓库。'));
    show('选择一只小羊', rows, [backHome()]);
  }
  function visit(sheep, index, pastureId = currentPasture()) {
    renderSheepProfile(sheep, { location: 'pasture', index, pastureId });
  }

  function pastureLabel(source) {
    return source === 'meadow' ? '晴晴草地' : source === 'orchard' ? '蜜果果园' :
      source === 'forest' ? '雪绒林地' : source === 'starlight' ? '星光山坡' : '小羊仓库';
  }
  const pickTarget = () => wolf.pickWolfTarget(SHEEP_CATALOG, save.sheepInventory,
    { pastureSlots: save.pastureSlots, orchardSlots: save.orchardSlots, forestSlots: save.forestSlots, starlightSlots: save.starlightSlots }, config);
  function openTheater(title, content, actions, themeClass = '') {
    for (const layer of content) {
      if (!layer.classList.contains('raid-panel')) layer.setAttribute('aria-hidden', 'true');
    }
    show(title, content, actions);
    modal.classList.add('raid-alert', 'raid-fullscreen');
    if (themeClass) modal.classList.add(themeClass);
    modal.onclick = e => {
      if (!e.target.closest('button')) modal.classList.add('raid-skip');
    };
  }
  function makeConfetti(count = 12) {
    const colors = ['#ff8197', '#89dece', '#ffdc57', '#c3a6ff', '#fff9ca'];
    return Array.from({ length: count }, (_, i) => {
      const piece = node('span', '', 'confetti');
      piece.style.left = (i + 0.5) * 100 / count + '%';
      piece.style.animationDelay = -(i * 1.37) + 's';
      piece.style.backgroundColor = colors[i % colors.length];
      return piece;
    });
  }
  function briefPanel(ribbonText, ribbonCls, statPairs, riskText) {
    const panel = node('div', '', 'raid-panel');
    panel.append(node('div', ribbonText, ('raid-ribbon ' + ribbonCls).trim()));
    if (statPairs.length) {
      const stats = node('div', '', 'raid-stats');
      for (const [label, value] of statPairs) {
        const chip = node('div', '');
        chip.append(node('small', label), node('b', value));
        stats.append(chip);
      }
      panel.append(stats);
    }
    panel.append(node('p', riskText, 'raid-risk'), node('small', '轻触屏幕可跳过动画', 'raid-skip-hint'));
    return panel;
  }
  function scenePart(cls, ...children) {
    const el = node('div', '', cls);
    el.append(...children);
    return el;
  }
  function wolfChapter() {
    const picked = Number($('devWolfChapter')?.value || 0);
    return picked >= 1 && picked <= 4 ? picked : wolf.chapterForUnlockedLevel(save.unlockedLevel);
  }
  function raid() {
    const battle = wolf.buildDefenseBattle(owned(), config, wolfChapter());
    syncBgmScene('wolf');
    audio.wolfRaid();
    const vignette = node('div', '', 'raid-vignette');
    const scratch = node('div', '', 'raid-scratch');
    scratch.append(node('i', ''), node('i', ''), node('i', ''));
    const paws = node('div', '', 'raid-paws');
    paws.append(illustrated(DATA.ART.wolfPaw, '🐾', 'raid-paw left'),
      illustrated(DATA.ART.wolfPaw, '🐾', 'raid-paw right'));
    const stage = node('div', '', 'raid-stage');
    const herd = node('div', '', 'raid-herd');
    const flock = owned();
    if (battle.hasOwnedSheep) {
      flock.sort((a,b) => Number(grazing(b)) - Number(grazing(a)));
      for (const s of flock.slice(0, 4)) {
        const sheep = node('span', '', 'raid-sheep');
        sheep.append(avatar(s), node('span', '💦', 'raid-sweat'));
        herd.append(sheep);
      }
    } else herd.append(node('span', '🪵 空牧场', 'raid-fence'));
    const intruder = node('div', '', 'raid-wolf');
    intruder.append(illustrated(DATA.ART.wolfLoom, '🐺', 'wolf-loom'), node('span', '❗', 'raid-bang'));
    stage.append(intruder, herd);
    const lost = captured().length;
    const goal = battle.hasOwnedSheep ? '守护 ' + flock.length + ' 只羊' : lost ? '赢取 5 次营救' : '空场练习';
    const warning = battle.hasOwnedSheep ? '驱赶失败将随机抓走 1 只小羊（放牧与稀有小羊概率更高）' :
      lost ? '守住空牧场即可重新解锁 5 次营救机会！' : '空场防守练习，击退大灰狼赢取奖励！';
    const movesText = () => {
      const active = Sheep.getActiveCompanion(SHEEP_CATALOG, save);
      const extra = Sheep.getOpeningExtraMoves(active, pastureBonus, 'defense');
      return extra > 0 ? battle.moves + '+' + extra + ' 步' : battle.moves + ' 步';
    };
    const panel = briefPanel('⚠️ 牧场警报 · ' + (battle.wolfIcon || '🐺') + ' ' + (battle.wolfTitle || '大灰狼') + '闯入！', '',
      [['❤️ 狼血量', battle.hp], ['🐾 步数限制', movesText()], ['📐 棋盘', battle.rows + '×' + battle.cols], ['🐑 防守目标', goal]], warning);
    const movesEl = panel.querySelectorAll('.raid-stats b')[1];
    const switcherSlot = node('div', '', 'raid-switcher-slot');
    const raidCtx = { mode: 'wolf', hasShield: battle.hasShield, hasCage: battle.hasCage };
    const refreshRaidSwitcher = () => {
      switcherSlot.replaceChildren(buildCompanionSwitcher(raidCtx, {
        compact: true,
        allowPastureLink: false,
        onSelect: () => {
          if (movesEl) movesEl.textContent = movesText();
          refreshRaidSwitcher();
        }
      }));
    };
    refreshRaidSwitcher();
    const riskEl = panel.querySelector('.raid-risk');
    if (riskEl) panel.insertBefore(switcherSlot, riskEl);
    openTheater('大灰狼来袭！', [vignette, scratch, paws, stage, panel],
      [button('⚔️ 立即迎战', () => start(battle), 'primary')]);
  }
  function rescue() {
    const lost = captured();
    if (!lost.length) return home();
    if (!save.wolfState.rescueChances) {
      show('营救机会已用完', [node('p', '通关 ' + config.trackGoal + ' 关追踪大灰狼，或击退下次来袭，即可解锁 5 次营救机会。')], [backHome()]);
      return;
    }
    if (lost.length === 1) return showRescueRally(lost[0]);
    show('先营救哪一只？', lost.map(s => sheepRow(s, '营救 ›', () => showRescueRally(s))), [backHome()]);
  }
  function showRescueRally(sheep) {
    const battle = wolf.buildRescueBattle(sheep, config, wolfChapter());
    syncBgmScene('wolf');
    audio.rescueRally();
    const renderTeam = () => {
      const active = Sheep.getActiveCompanion(SHEEP_CATALOG, save);
      const team = owned().filter(s => s.id !== active?.id).slice(0, 2);
      if (active) team.unshift(active);
      left.replaceChildren(...team.map(avatar));
      if (team.length) left.append(node('span', '🔥', 'scene-emote'));
      else left.append(node('span', '🪵 牧场小队', 'raid-fence'));
    };
    const left = scenePart('rally-left');
    renderTeam();
    const right = scenePart('rally-right', illustrated(DATA.ART.wolfLoom, '🐺', 'rally-wolf'),
      scenePart('rally-hostage', avatar(sheep), node('span', '💦', 'raid-sweat')));
    const arena = scenePart('rally-arena', scenePart('rally-slash'), node('b', '⚔️ 营救宣言！', 'rally-badge'), left, right);
    const movesText = () => {
      const active = Sheep.getActiveCompanion(SHEEP_CATALOG, save);
      const extra = Sheep.getOpeningExtraMoves(active, pastureBonus, 'rescue');
      return extra > 0 ? battle.moves + '+' + extra + ' 步' : battle.moves + ' 步';
    };
    const panel = briefPanel('🐾 带上伙伴 · 营救' + sheep.name, 'gold',
      [['❤️ 狼血量', battle.hp], ['🐾 步数限制', movesText()], ['📐 棋盘', battle.rows + '×' + battle.cols], ['🔑 剩余机会', save.wolfState.rescueChances + ' 次']],
      battle.hasCage ? '打破全部牢笼并击退' + battle.wolfTitle + '，把' + sheep.name + '平安带回牧场！' :
        '击败拦路的大灰狼，把' + sheep.name + '平安带回牧场！');
    const movesEl = panel.querySelectorAll('.raid-stats b')[1];
    const switcherSlot = node('div', '', 'raid-switcher-slot');
    const rallyCtx = { mode: 'wolf', hasShield: battle.hasShield, hasCage: battle.hasCage };
    const refreshRallySwitcher = () => {
      switcherSlot.replaceChildren(buildCompanionSwitcher(rallyCtx, {
        compact: true,
        allowPastureLink: false,
        onSelect: () => {
          if (movesEl) movesEl.textContent = movesText();
          renderTeam();
          refreshRallySwitcher();
        }
      }));
    };
    refreshRallySwitcher();
    const riskEl = panel.querySelector('.raid-risk');
    if (riskEl) panel.insertBefore(switcherSlot, riskEl);
    openTheater('发起营救！', [arena, panel],
      [button('⚔️ 发起营救！', () => start(battle), 'primary'), backHome()], 'rally-fullscreen');
  }
  function finishLevel(slotSheep, opts = {}) {
    const sheep = Array.isArray(slotSheep) ? slotSheep : [slotSheep];
    for (const s of sheep) {
      if (!s || grazing(s)) continue;
      const free = currentPastureSlots().indexOf(null);
      if (free === -1) break;
      save = store.placeOnPasture(s.id, free, currentPasture());
    }
    if (opts.immediateWool || (!save.onboarding?.dismissed && !save.onboarding?.harvested && allPastureSlots().some(Boolean))) {
      save = store.markAllWoolReady();
      harvestGreeting = false;
    }
    if (opts.skipEvents) return home();
    let found = false;
    if (opts.levelCleared) {
      const tracked = store.advanceWolfTrack(config);
      save = tracked.save;
      found = tracked.found;
    }
    // The game just completed counts toward the existing cooldown.
    const trigger = !found && wolf.shouldTriggerRaid(save, SHEEP_CATALOG, config);
    save = store.tickWolfCooldown();
    const arrives = !found && !trigger && Shop.shouldTriggerShepherd(save, DATA.SHEPHERD_CONFIG, Date.now());
    if (!trigger) save = arrives ? store.spawnShepherdVisit() : store.tickShepherdCooldown();
    pendingRaid = trigger;
    home();
    if (found) pasture.toast('🐾 顺着脚印找到大灰狼啦！已刷新 5 次营救机会，点击大灰狼发起营救！');
    else if (arrives) pasture.toast('神秘牧羊人走进牧场啦！点点他看看带了什么好东西～');
  }
  function levelResult() {
    const complete = engine.areGoalsComplete(goalProgress);
    const moveBonusTotal = complete ? moves * SCORING.moveBonus : 0;
    const finalScore = score + moveBonusTotal;
    const n = engine.computeLevelStars(finalScore, level, complete);
    if (n) audio.win(); else audio.lose();
    const prevStreak = save.winStreak || 0;
    const dailyRes = level.isDaily ? store.recordDailyChallengeResult(finalScore, n, DATA.DAILY_CHALLENGE_REWARD, level.dateKey) : null;
    if (dailyRes) save = dailyRes.save;
    else save = store.recordLevelResult(level.id, n, LEVELS.length);
    harvestGreeting = true;
    const starRow = stars(n);
    starRow.classList.add('star-pop');
    const content = [];
    if (complete) {
      const stageWrap = node('div', '', 'victory-stage');
      const hero = node('div', '', 'victory-sheep-hop');
      hero.append(companion ? avatar(companion) : illustrated(DATA.ART.brandSheep, '🐑', 'avatar'),
        node('span', '✨', 'victory-spark left'), node('span', '🎉', 'victory-spark right'));
      const staged = node('div', '', 'stars staged-stars');
      staged.setAttribute('aria-label', n + ' 星');
      for (let i = 0; i < 3; i++) {
        const sEl = node('span', '★', 'star-slot' + (i < n ? ' earned' : ''));
        sEl.style.setProperty('--i', String(i));
        staged.append(sEl);
      }
      const tally = node('div', '', 'score-tally');
      const finalEl = node('strong', String(score), 'tally-final');
      finalEl.dataset.finalScore = String(finalScore);
      const line = node('small', '基础与加成 ' + score + ' · 剩余 ' + moves + ' 步 × ' + SCORING.moveBonus + ' = +' + moveBonusTotal);
      const totalLine = node('div', '最终得分 ');
      totalLine.append(finalEl);
      tally.append(line, totalLine);
      stageWrap.append(hero, staged, tally);
      content.push(stageWrap);
      if (motion.matches || moveBonusTotal === 0) {
        finalEl.textContent = String(finalScore);
      } else {
        const started = Date.now(), dur = 520;
        const tallyTimer = setInterval(() => {
          const t = Math.min(1, (Date.now() - started) / dur);
          finalEl.textContent = String(Math.round(score + (finalScore - score) * (1 - Math.pow(1 - t, 3))));
          if (t >= 1 || !modal.open) {
            clearInterval(tallyTimer);
            finalEl.textContent = String(finalScore);
          }
        }, 28);
      }
      const bossBonus = DATA.DIFFICULTY_TIERS[level.tier]?.bonusCoins || 0;
      const coins = ECONOMY.levelWinCoins[n] + bossBonus;
      save = store.addCoins(coins);
      content.push(node('p', '获得 🪙 +' + coins + (bossBonus ? '（含章末 +' + bossBonus + '）' : ''), 'reward'));
      if (companion) {
        save = store.addAffection(companion.id, AFFECTION_CONFIG.levelWinPoints);
        content.push(node('small', companion.name + ' · 好感 +' + AFFECTION_CONFIG.levelWinPoints));
      }
      const bonus = score - baseScore;
      content.push(node('p', '任务达成！基础分 ' + baseScore + (bonus ? ' + 牧场与伙伴加成 ' + bonus : '') + ' + 剩余 ' + moves +
        ' 步奖励 +' + moveBonusTotal + ' = 总分 ' + finalScore, 'breakdown'));
    } else {
      content.push(starRow);
      for (const g of goalProgress) {
        const missing = g.target - g.current;
        if (missing > 0) content.push(node('p', '还差 ' + missing +
          (g.type === 'mud' ? ' 层泥潭' : g.type === 'crate' ? ' 层果筐' : g.type === 'ice' ? ' 层冰封' : ' 颗 ' + tileIcon(g.tile)), 'missing'));
      }
    }
    let actions = [button('返回牧场', () => finishLevel(null, { levelCleared: complete }), 'primary')];
    if (level.isDaily) {
      if (complete) {
        const rw = dailyRes.reward || DATA.DAILY_CHALLENGE_REWARD;
        const msg = dailyRes.isCrossDay
          ? (dailyRes.firstClearNow
            ? '🌙 已按昨日（' + dailyRes.settledDate.slice(5) + '）挑战结算并补发首通奖：🪙 +' + rw.coins + ' · 🧶 +' + rw.wool + ' · 🔨 +' + (rw.boosters?.hammer || 1) + '；今日（' + dailyRes.today.slice(5) + '）新挑战首通资格已保留！'
            : '🌙 已按昨日（' + dailyRes.settledDate.slice(5) + '）挑战结算（昨日首通奖已领过）；今日（' + dailyRes.today.slice(5) + '）新挑战首通资格已保留！')
          : dailyRes.firstClearNow
            ? '🎉 每日挑战首通！获赠 🪙 +' + rw.coins + ' · 🧶 +' + rw.wool + ' · 🔨 +' + (rw.boosters?.hammer || 1)
            : (dailyRes.isNewBest ? '🏆 刷新今日最高分：' + finalScore + ' 分！' : '今日最高分：' + save.dailyChallenge.bestScore + ' 分');
        content.push(node('p', msg, 'reward'));
        if (companion) {
          save = store.addAffection(companion.id, AFFECTION_CONFIG.levelWinPoints);
          content.push(node('small', companion.name + ' · 好感 +' + AFFECTION_CONFIG.levelWinPoints));
        }
      } else if (dailyRes.isCrossDay) {
        content.push(node('p', '🌙 已跨过午夜，今日（' + dailyRes.today.slice(5) + '）已有全新每日挑战！', 'reward'));
      }
      if (dailyRes.isCrossDay) {
        actions.unshift(button('🌟 挑战今日新关', () => start({ ...engine.buildDailyChallenge(store.getTodayKey(), TILES), kind: 'level', isDaily: true }), ''));
      } else {
        actions.unshift(button(complete ? '再刷高分' : '再试一次', () => start(level), ''));
      }
      show(!n ? '每日挑战 · 还差一点' : '🌟 每日挑战通关！', content, actions, n > 0);
      return;
    }
    if (complete) {
      const nextTier = engine.getWinStreakTier(save.winStreak, DATA.WIN_STREAK_CONFIG);
      content.push(node('p', '🔥 连胜星火 ×' + save.winStreak + (nextTier ? ' · 下局' + nextTier.label : ''), 'streak-result'));
    } else if (prevStreak >= 1) {
      content.push(node('small', '原 ' + prevStreak + ' 连胜星火已熄灭，下一局重新点亮！', 'streak-lost'));
    }
    let claimedStarter = null;
    if (complete && level.id === DATA.ONBOARDING_CONFIG.starterLevelId && !save.starterSheepClaimed) {
      const starter = Sheep.pickStarterSheep(SHEEP_CATALOG, DATA.ONBOARDING_CONFIG);
      const starterClaim = starter ? store.claimStarterSheep(starter.id) : { claimedNow: false, save };
      save = starterClaim.save;
      if (starterClaim.claimedNow) {
        claimedStarter = starter;
        const card = node('div', '', 'starter-card');
        card.append(node('small', '🎉 首通伙伴加入！', 'gift-banner'), avatar(starter),
          node('b', starter.name), badge(starter), node('p', starter.skill.name + ' · ' + starter.skill.desc));
        content.push(card);
        actions = [
          button('立即放到牧场（自动出战）', () => finishLevel(starter, { levelCleared: complete, skipEvents: true, immediateWool: true }), 'primary'),
          button('留在仓库', () => finishLevel(null, { levelCleared: complete, skipEvents: true }))
        ];
      }
    }
    if (n === 3) {
      const claim = store.claimLevelFirstThreeStar(level.id);
      save = claim.save;
      if (claim.claimedNow) {
        const reward = engine.drawGiftBoxReward(SHEEP_CATALOG, save.sheepInventory, DATA.GIFT_BOX_CONFIG, Math.random);
        if (reward.kind === 'sheep') {
          save = store.unlockSheep(reward.sheep.id);
        } else {
          if (reward.coins) save = store.addCoins(reward.coins);
          if (reward.wool) save = store.addWool(reward.wool);
        }
        if (claimedStarter) {
          content.push(openGiftModal('额外三星惊喜礼盒', reward, (boxSheep, putOnPasture) => {
            if (putOnPasture) finishLevel([claimedStarter, boxSheep].filter(Boolean), { levelCleared: complete, skipEvents: true, immediateWool: true });
            else finishLevel(null, { levelCleared: complete, skipEvents: true });
          }, claimedStarter));
        } else content.push(openGiftModal('惊喜三星礼盒', reward, s => finishLevel(s, { levelCleared: complete })));
        actions = [];
      } else {
        store.addBonusPoints(SCORING.repeatThreeStarBonus);
        save = store.addCoins(ECONOMY.repeatThreeStarCoins);
        content.push(node('p', '本关首三星礼盒已领过 · 重复三星奖励 +' + SCORING.repeatThreeStarBonus +
          ' 积分 · 🪙 +' + ECONOMY.repeatThreeStarCoins, 'reward'));
      }
    }
    show(!n ? '还差一点，再试试吧' : level.id === LEVELS.length ? '全部通关！' : '第 ' + level.id + ' 关通过！', content, actions, n > 0);
  }
  function captureStage(sheep) {
    const smug = scenePart('smug-wrap', illustrated(DATA.ART.wolfSmug, '🐺', 'smug-img'),
      node('span', '😈', 'scene-emote'), node('span', '♪', 'scene-emote'));
    const captive = scenePart('captive-sheep', node('span', '呜呜…快救救我…', 'cry-bubble'), avatar(sheep));
    for (let i = 0; i < 3; i++) captive.append(node('span', '💧', 'tear'));
    const cradle = scenePart('cradle-wrap', scenePart('palms-glow'),
      illustrated(DATA.ART.wolfPalms, '🐾', 'palms-img'), captive);
    return scenePart('capture-stage', smug, cradle);
  }
  function fleeLane(hasOwnedSheep) {
    const runner = scenePart('flee-runner', illustrated(DATA.ART.wolfFlee, '🐺', 'flee-img'),
      node('span', '💨', 'dust-puff'), node('span', '💨', 'dust-puff'));
    const herd = scenePart('victory-herd');
    if (hasOwnedSheep) {
      owned().slice(0, 3).forEach((s, i) => herd.append(scenePart('cheering-sheep', avatar(s),
        node('span', ['🎉','💕','✨'][i], 'scene-emote'))));
    } else herd.append(node('b', '✨ 守住空牧场！', 'raid-fence'));
    return scenePart('flee-lane', runner, herd);
  }
  function reunionStage(sheep) {
    const friends = owned().filter(s => s.id !== sheep.id).slice(0, 2);
    const runner = scenePart('reunion-wolf', illustrated(DATA.ART.wolfFlee, '🐺', 'flee-img'),
      node('span', '💨', 'dust-puff'));
    const hero = scenePart('reunion-hero', avatar(sheep), node('span', '💕', 'scene-emote'), node('span', '✨', 'scene-emote'));
    return scenePart('reunion-stage', node('b', '🏅 ' + sheep.name + ' · 营救徽章 +1', 'medal-pop'),
      runner, scenePart('reunion-herd', ...friends.map(avatar)), hero);
  }
  function farewellStage(sheep) {
    const ns = 'http://www.w3.org/2000/svg';
    const road = document.createElementNS(ns, 'svg');
    road.setAttribute('class', 'winding-road');
    road.setAttribute('viewBox', '0 0 100 100');
    road.setAttribute('preserveAspectRatio', 'none');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M57 0 C25 22 96 34 14 100 H93 C98 43 38 24 58 0 Z');
    road.append(path);
    const captive = scenePart('departing-sheep', node('span', '我会等你来救我的…', 'farewell-bubble'),
      avatar(sheep), node('span', '💧', 'tear'));
    const duo = scenePart('departing-duo', captive,
      scenePart('departing-wolf', illustrated(DATA.ART.wolfWalkaway, '🐺', 'walkaway-img')));
    const herd = scenePart('watching-herd', ...owned().slice(0, 2).map(avatar), node('span', '💔', 'scene-emote'));
    return scenePart('farewell-stage', scenePart('dusk-sun'), road, duo, herd);
  }
  function battleResult(won, battle = level) {
    interruptedResult = null;
    const points = amount => amount + Math.round(amount * pastureBonus.battlePointsRatio);
    const rewards = { ...config, defenseRewardPoints: points(config.defenseRewardPoints),
      rescueRewardPoints: points(config.rescueRewardPoints) };
    const defense = battle.kind === 'defense';
    const sheep = battle.targetSheep;
    // Only herd defense battles carry hasOwnedSheep. Draw after defeat, before changing the save.
    const snatched = !won && battle.hasOwnedSheep ? pickTarget() : null;
    const beforeSave = save;
    if (defense) save = store.applyDefenseOutcome(snatched?.sheep.id ?? null, won, rewards);
    else save = store.applyRescueOutcome(sheep.id, won, rewards);
    const baseCoins = defense ? points(ECONOMY.defenseWinCoins) : points(ECONOMY.rescueWinCoins);
    const coins = Math.round(baseCoins * (battle.rewardCoinMult || 1));
    const bonusWool = won ? (battle.rewardWool || 0) : 0;
    const affectionGain = AFFECTION_CONFIG.rescueWinPoints + (battle.rewardAffectionBonus || 0);
    if (won) {
      save = store.addCoins(coins);
      if (bonusWool > 0) save = store.addWool(bonusWool);
      if (!defense) save = store.addAffection(sheep.id, affectionGain);
    }
    harvestGreeting = true;
    if (!level) home();
    const left = save.wolfState.rescueChances;
    const lost = captured().length;
    if (defense && snatched) {
      audio.wolfCapture();
      const locName = pastureLabel(snatched.source);
      const panel = briefPanel('😭 ' + snatched.sheep.name + '被抓走了！', '',
        [['📍 被抓位置', locName],
          ['🔑 营救机会', left + ' 次'], ['🏅 营救奖励', '好感 +' + affectionGain]],
        snatched.sheep.name + '从' + locName + '被抓走了！快去把它救回来吧！');
      return openTheater('大灰狼突破了防线', [captureStage(snatched.sheep), panel],
        [button('⚔️ 立刻去营救', () => start(wolf.buildRescueBattle(snatched.sheep, config, wolfChapter())), 'primary'),
          button('先回牧场', home)], 'capture-fullscreen');
    }
    if (defense && won) {
      audio.wolfFlee();
      const status = lost ? '解锁 +5 次营救' : battle.hasOwnedSheep ? '全员安全' : '空场大捷';
      const stats = [['⭐ 防守积分', '+' + rewards.defenseRewardPoints], ['🪙 金币奖励', '+' + coins]];
      if (bonusWool > 0) stats.push(['🧶 羊毛奖励', '+' + bonusWool]);
      else stats.push(['🐑 牧场状态', status]);
      const panel = briefPanel('🎉 成功击退' + (battle.wolfTitle || '大灰狼') + '！', 'gold', stats,
        lost ? '大灰狼溜走了！+5 次营救机会已解锁，当前剩余 ' + left + ' 次。' : '大灰狼顶着大包、夹着尾巴落荒而逃啦！');
      const actions = lost ? [button('⚔️ 立刻去营救', rescue, 'primary'), backHome()] : [button('回到晴晴牧场', home, 'primary')];
      return openTheater('成功击退大灰狼！', [...makeConfetti(), fleeLane(battle.hasOwnedSheep), panel], actions, 'victory-fullscreen');
    }
    if (defense) {
      audio.lose();
      const message = lost ? '空场防守失败 · 已刷新 5 次营救机会，点击牧场里的大灰狼开始营救！' : '空场练习结束，牧场没有损失。';
      return show('大灰狼突破了防线', [wolfAvatar(), node('p', message)], [backHome()]);
    }
    if (won) {
      audio.wolfFlee();
      const ret = wolf.describeRescueReturn(beforeSave, save, sheep.id);
      let message;
      if (ret.placed) {
        const pName = pastureLabel(ret.pastureId);
        message = sheep.name + '开心地飞奔回' + pName + (ret.exactSlot ? '原位置' : '') + '，大灰狼灰溜溜跑远啦！';
      } else if (ret.reason === 'full') {
        message = pastureLabel(ret.originalPastureId) + '已满，' + sheep.name + '已先平安回到小羊仓库休息！';
      } else message = sheep.name + '已平安回到小羊仓库！';
      const stats = [['⭐ 营救积分', '+' + rewards.rescueRewardPoints], ['🪙 金币奖励', '+' + coins], ['❤️ 伙伴好感', '+' + affectionGain]];
      if (bonusWool > 0) stats.push(['🧶 羊毛奖励', '+' + bonusWool]);
      const panel = briefPanel('💕 营救成功！欢迎回家', 'gold', stats,
        message + (left ? ' 剩余 ' + left + ' 次营救机会。' : ''));
      const canContinue = left && lost;
      const returnAction = button(ret.placed ? '带它回' + pastureLabel(ret.pastureId) : '回牧场看看', () => {
        if (!ret.placed) return home();
        save = store.setActivePasture(ret.pastureId);
        home({ returningSheepId: sheep.id });
      }, canContinue ? '' : 'primary');
      const actions = canContinue ? [button('⚔️ 继续营救下一只', rescue, 'primary'), returnAction] : [returnAction];
      return openTheater('营救成功！', [...makeConfetti(), reunionStage(sheep), panel], actions, 'reunion-fullscreen');
    }
    if (!left) {
      audio.rescueFarewell();
      const panel = briefPanel('🌙 营救机会已用完', 'dusk', [], '我们只能看着大灰狼把' + sheep.name +
        '一步步带远……通关 ' + config.trackGoal + ' 关追踪足迹，或击退下次来袭，即可重新解锁 5 次营救机会！');
      return openTheater('营救失败', [farewellStage(sheep), panel], [backHome()], 'farewell-fullscreen');
    }
    audio.lose();
    show('营救失败', [wolfAvatar(), sheepRow(sheep, '等待营救'), node('p', '剩余 ' + left + ' 次营救机会')],
      [button('再试一次', () => start(battle), 'primary'), backHome()]);
  }

  function clearCompanionSpeech() {
    clearTimeout(speechTimer);
    clearTimeout(reactTimer);
    const bubble = $('companionSpeech'), btn = $('companionPortrait');
    bubble.hidden = true;
    bubble.classList.remove('speech-skill', 'speech-warm');
    $('playView').classList.remove('has-speech');
    btn.classList.remove('react-pat', 'react-cheer', 'react-skill');
    btn.querySelectorAll('.portrait-emote').forEach(el => el.remove());
  }
  function speakCompanion(event, reaction = 'cheer', override = null) {
    if (!level || level.kind === 'practice') return;
    const msg = override || Sheep.pickCompanionCheer(companion, event, { skillRuntime, recentLines: recentCheers });
    if (!msg) return;
    recentCheers = [...recentCheers.slice(-2), msg.text];
    const bubble = $('companionSpeech'), btn = $('companionPortrait');
    clearTimeout(speechTimer);
    bubble.textContent = msg.text;
    bubble.classList.toggle('speech-skill', ['skillReady', 'skillCast', 'interrupt'].includes(event));
    bubble.classList.toggle('speech-warm', ['tap', 'lowMoves', 'invalid'].includes(event));
    bubble.hidden = false;
    $('playView').classList.add('has-speech');
    if (!motion.matches && msg.emote) {
      btn.querySelectorAll('.portrait-emote').forEach(el => el.remove());
      const emote = node('span', msg.emote, 'portrait-emote');
      btn.append(emote);
      setTimeout(() => emote.remove(), 900);
    }
    if (!motion.matches) {
      clearTimeout(reactTimer);
      btn.classList.remove('react-pat', 'react-cheer', 'react-skill');
      void btn.offsetWidth;
      btn.classList.add('react-' + reaction);
      reactTimer = setTimeout(() => btn.classList.remove('react-pat', 'react-cheer', 'react-skill'), 520);
    }
    speechTimer = setTimeout(() => {
      bubble.hidden = true;
      $('playView').classList.remove('has-speech');
    }, event === 'skillReady' ? 4200 : 3200);
  }
  function triggerCompanionSkill() {
    if (state !== 'idle' || !skillRuntime?.ready || !level || level.kind === 'practice') return;
    const effect = Sheep.pickSkillTarget(board, companion.skill, goalProgress);
    if (!effect) return;
    speakCompanion('skillCast', 'skill');
    attempt(null, null, effect);
  }
  function syncCompanionDesc() {
    const collapsed = $('companionToggle').getAttribute('aria-expanded') !== 'true';
    $('companionDesc').hidden = !companion || collapsed;
  }
  mobile.addEventListener?.('change', syncCompanionDesc);
  $('companionToggle').onclick = () => {
    const toggle = $('companionToggle');
    toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
    syncCompanionDesc();
  };
  $('companionPortrait').onclick = () => {
    if (!level || level.kind === 'practice') return;
    if (!companion) {
      audio.select();
      speakCompanion('tap', 'pat', { text: '回牧场选一只放牧小羊出战，它就会来给你加油哦～', emote: '🐑' });
      return;
    }
    if (skillRuntime?.isActive && skillRuntime.ready) {
      if (state === 'idle') return triggerCompanionSkill();
      audio.sheepTap();
      speakCompanion('skillReady', 'cheer');
      return;
    }
    audio.sheepTap();
    speakCompanion('tap', 'pat');
  };
  function renderCompanion() {
    const demo = level.kind === 'practice';
    const active = Boolean(skillRuntime?.isActive);
    const ready = Boolean(active && skillRuntime?.ready);
    $('companionBar').hidden = demo;
    $('useSkill').hidden = !active || !ready;
    $('useSkill').disabled = state !== 'idle' || !ready;
    $('useSkill').textContent = '释放';
    $('chargeSkill').hidden = !DATA.DEV_MODE || !active || skillRuntime.uses >= skillRuntime.maxUses;
    if (demo) return;
    $('companionToggle').hidden = !companion;
    syncCompanionDesc();
    const btn = $('companionPortrait');
    const nextKey = companion?.id || 'empty';
    if (portraitKey !== nextKey) {
      portraitKey = nextKey;
      const crop = makeHeadshot(companion);
      const badge = node('span', '点我✦', 'portrait-badge');
      badge.hidden = true;
      btn.replaceChildren(crop, badge);
    }
    const badge = btn.querySelector('.portrait-badge');
    if (badge) badge.hidden = !ready;
    const deg = active
      ? (skillRuntime.uses >= skillRuntime.maxUses ? 0 : Math.round((skillRuntime.charge / Math.max(1, skillRuntime.maxCharge)) * 360))
      : (companion ? 360 : 0);
    btn.style.setProperty('--charge-deg', deg + 'deg');
    btn.classList.toggle('is-active', active);
    btn.classList.toggle('is-ready', ready);
    btn.classList.toggle('is-passive', Boolean(companion && !active));
    btn.classList.toggle('is-empty', !companion);
    if (!companion) {
      btn.setAttribute('aria-label', '未选择出战伙伴，点按查看提示');
      btn.title = '点按查看如何选择出战伙伴';
      $('companionInfo').replaceChildren(node('b', '未选伙伴'), node('small', '点头像查看提示', 'portrait-hint'));
      return;
    }
    const shortName = Sheep.formatSheepShortName(companion, save);
    btn.setAttribute('aria-label', ready ? '点击释放 ' + skillRuntime.name : '点一点 ' + shortName + ' 互动加油');
    btn.title = ready ? '点击释放 ' + skillRuntime.name + '（不耗步）' : '点一点 ' + shortName + ' 互动加油';
    $('companionDesc').textContent = skillRuntime.name + ' · ' + skillRuntime.desc;
    const nameEl = node('b', shortName);
    const meta = node('div', '', 'companion-meta');
    if (active) {
      const { charge, maxCharge, uses, maxUses } = skillRuntime;
      const bar = node('progress', '', 'charge-meter');
      bar.max = maxCharge;
      bar.value = charge;
      bar.setAttribute('aria-label', '伙伴能量');
      meta.append(bar, node('small', ready ? '已就绪 · 剩' + (maxUses - uses) : charge + '/' + maxCharge + ' · 剩' + (maxUses - uses), 'energy'));
    } else {
      const p = companion.skill.params || {};
      const shortTag = skillRuntime.type === 'extra_moves' ? '+' + (p.moves || 1) + '步' :
        skillRuntime.type === 'score_boost' ? '+' + Math.round((p.ratio || 0) * 100) + '%分' : '目标↑';
      meta.append(node('span', shortTag, 'passive-badge'), node('small', '点头像加油', 'portrait-hint'));
    }
    $('companionInfo').replaceChildren(nameEl, meta);
  }
  function hud() {
    renderCompanion();
    if (level.kind === 'practice') return;
    $('moves').textContent = moves;
    const movesPill = $('moves').parentElement;
    movesPill?.classList.toggle('moves-low', moves > 3 && moves <= 5);
    movesPill?.classList.toggle('moves-critical', moves > 0 && moves <= 3);
    if (moves > 0 && moves <= 3 && !criticalMovesNudged && moves < initialMoves) {
      criticalMovesNudged = true;
      audio.haptic('tap');
    }
    if (level.kind !== 'level') {
      const icon = level.wolfIcon || '🐺', title = level.wolfTitle || '大灰狼';
      $('hpText').textContent = icon + ' ' + title + ' HP ' + hp + ' / ' + level.hp;
      $('hpFill').style.width = hp / level.hp * 100 + '%';
      const traits = [];
      if (level.hasWeakness && battleRuntime?.weakTile) {
        const weakDef = TILES.find(t => t.id === battleRuntime.weakTile);
        const pill = node('span', '', 'wolf-trait trait-weak');
        pill.append('🎯 弱点 ', weakDef ? tileVisual(weakDef) : battleRuntime.weakTile,
          ' ×1.5 · 剩' + battleRuntime.weakMovesLeft + '步');
        traits.push(pill);
      }
      if (level.hasShield) {
        const leftCrates = wolf.countShieldCrates(board);
        traits.push(leftCrates > 0
          ? node('span', '🛡️ 护盾 ' + leftCrates + '层 (-25%)', 'wolf-trait trait-shield')
          : node('span', '💥 已破甲 (+35%)', 'wolf-trait trait-broken'));
      }
      if (level.hasCage) {
        const leftCage = wolf.countCageLayers(board);
        traits.push(leftCage > 0
          ? node('span', '🔒 牢笼 ' + leftCage + '层 (破笼重击)', 'wolf-trait trait-cage')
          : node('span', '🔓 牢笼已破', 'wolf-trait trait-broken'));
      }
      if (level.counterInterval > 0) {
        const ct = battleRuntime?.counterTurns ?? level.counterInterval;
        const urgent = ct <= 1;
        traits.push(node('span',
          urgent ? '⚠️ 下步反击！特效可打断' : '⚡ 狼爪蓄力 ' + ct + '步',
          urgent ? 'wolf-trait trait-counter urgent' : 'wolf-trait trait-counter'));
      }
      $('wolfTraits').hidden = !traits.length;
      $('wolfTraits').replaceChildren(...traits);
      return;
    }
    $('wolfTraits').hidden = true;
    $('score').textContent = score;
    const pity = engine.getSpawnBias(goalProgress, save.levelFailStreak[level.id] || 0, DATA.PITY_CONFIG);
    currentSpawnBias = Sheep.mergeSpawnBias(pity, companion, goalProgress);
    $('pityBadge').hidden = !pity;
    $('goalBar').replaceChildren(...goalProgress.map(g => {
      const left = Math.max(0, g.target - g.current);
      const done = left === 0;
      const chip = node('span', '', done ? 'goal done' : 'goal');
      chip.dataset.goalKey = g.type === 'collect' ? 'collect:' + g.tile : g.type;
      const goalName = g.type === 'mud' ? '泥潭' : g.type === 'crate' ? '蜜果筐' : g.type === 'ice' ? '霜雪冰封' : labels[TILES.findIndex(t => t.id === g.tile)];
      chip.setAttribute('aria-label', goalName + ' ' + g.current + '/' + g.target);
      chip.title = goalName + ' ' + g.current + '/' + g.target;
      const icon = g.type === 'mud' ? node('i', '', 'mud-dot') :
        g.type === 'crate' ? crateVisual() :
        g.type === 'ice' ? iceVisual() : tileVisual(TILES.find(t => t.id === g.tile));
      chip.append(icon, node('b', done ? '✓' : String(left)));
      return chip;
    }));
    const complete = engine.areGoalsComplete(goalProgress);
    const starScore = score + (complete ? moves * SCORING.moveBonus : 0);
    const percent = n => Math.min(100, n / level.stars[2] * 100) + '%';
    $('fill').style.width = percent(starScore);
    $('marks').replaceChildren(...level.stars.map((n, i) => {
      const mark = node('span', '★', complete && (!i || starScore >= n) ? 'earned' : '');
      mark.style.left = percent(n);
      mark.setAttribute('aria-label', i ? (i+1) + '星 ' + n + '分' : '完成任务得一星');
      mark.append(node('small', i ? n : '任务'));
      return mark;
    }));
  }
  function render(data) {
    const colsLen = data[0]?.length || 7, rowsLen = data.length || 7;
    playArea.style.setProperty('--cols', String(colsLen));
    playArea.style.setProperty('--rows', String(rowsLen));
    grid.style.setProperty('--cols', String(colsLen));
    grid.style.setProperty('--rows', String(rowsLen));
    grid.classList.toggle('shaped', data.some(line => line.some(t => t.void)));
    grid.replaceChildren(...data.flat().map((tile, index) => {
      const el = node('button', '', 'tile');
      el.dataset.index = index;
      if (tile.void) {
        el.disabled = true;
        el.tabIndex = -1;
        el.classList.add('void');
        el.setAttribute('aria-hidden', 'true');
        return el;
      }
      if (tile.blocked) {
        el.disabled = true;
        el.classList.add('fence');
        el.append(fenceVisual());
        el.setAttribute('aria-label', '木栏');
        return el;
      }
      if (tile.crate > 0) {
        el.classList.add(tile.crate >= 2 ? 'crate2' : 'crate1');
        el.append(crateVisual(), node('i', String(tile.crate), 'layer-pip'));
        el.setAttribute('aria-label', tile.crate + '层蜜果筐，旁边消除或小木锤击碎');
        return el;
      }
      const i = TILES.findIndex(t => t.id === tile.type);
      const icon = node('span', '', 'piece');
      if (TILES[i] && tile.special !== 'rainbow') icon.append(tileVisual(TILES[i]));
      el.style.setProperty('--tint', TILES[i]?.tint || '#fff0c3');
      if (tile.mud) el.classList.add(tile.mud >= 2 ? 'mud2' : 'mud1');
      if (tile.ice > 0) {
        el.classList.add(tile.ice >= 2 ? 'ice2' : 'ice1');
        icon.append(iceVisual(), node('i', tile.ice >= 2 ? '2' : '❄', 'ice-pip'));
      }
      el.setAttribute('aria-label', [labels[i], specialNames[tile.special],
        tile.mud ? tile.mud + '层泥潭' : '', tile.ice ? tile.ice + '层冰封' : ''].filter(Boolean).join(' '));
      if (tile.special) icon.dataset.special = tile.special;
      if (tile.special === 'row' || tile.special === 'col') {
        icon.dataset.arrow = tile.special === 'row' ? '↔' : '↕';
      } else if (tile.special === 'rainbow') {
        icon.append(node('i', '', 'orb'));
      } else if (tile.special) {
        icon.append(node('i', tile.special === 'bomb' ? '3' : '5', 'fuse'));
      }
      el.append(icon);
      return el;
    }));
  }
  function renderBoosters() {
    $('boosterBar').hidden = !level || level.kind === 'practice';
    $('useHammer').classList.toggle('armed', hammerArmed);
    $('useHammer').setAttribute('aria-pressed', String(hammerArmed));
    grid.classList.toggle('hammer-targeting', hammerArmed);
    if ($('boosterBar').hidden) return;
    const canShuffle = board.flat().filter(t => t && !t.blocked && !(t.crate > 0) && !(t.ice > 0)).length >= 2;
    for (const [id, btn] of [['hammer', $('useHammer')], ['shuffle', $('useShuffle')], ['extraMoves', $('useExtraMoves')]]) {
      const def = DATA.BOOSTERS[id], stock = save.boosters[id], used = boosterUses[id];
      const prefix = def.icon + (id === 'extraMoves' ? '+3' : '');
      btn.textContent = prefix + (stock > 0 ? ' ×' + stock : ' ' + def.coins + '🪙');
      btn.setAttribute('aria-label', def.name + (stock > 0 ? ' 剩余 ' + stock + ' 个' : ' ' + def.coins + ' 金币 ' + def.wool + ' 羊毛'));
      btn.title = def.desc + (stock > 0 ? '' : '（消耗 ' + def.coins + '🪙 ' + def.wool + '🧶）') + ' · 本局已用 ' + used + '/' + def.maxPerGame;
      btn.disabled = state !== 'idle' || used >= def.maxPerGame ||
        (id === 'shuffle' && !canShuffle) ||
        (!stock && (save.coins < def.coins || save.wool < def.wool));
    }
  }
  function spendBooster(id) {
    if (state !== 'idle' || !level || level.kind === 'practice' || boosterUses[id] >= DATA.BOOSTERS[id].maxPerGame) return false;
    deselect();
    const res = store.consumeBooster(id);
    save = res.save;
    if (res.ok) boosterUses[id]++;
    pasture.wallet();
    renderBoosters();
    if (!res.ok) {
      $('turnReport').textContent = res.reason;
      clearTimeout(resumeTimer);
      $('toast').textContent = res.reason;
      $('toast').hidden = false;
      resumeTimer = setTimeout(() => { $('toast').hidden = true; }, 1800);
      scheduleHint();
    }
    return res.ok;
  }
  $('useHammer').onclick = () => {
    if (state !== 'idle' || $('useHammer').disabled || !level || level.kind === 'practice') return;
    clearHint();
    const arm = !hammerArmed;
    deselect();
    hammerArmed = arm;
    if (arm) $('tip').textContent = '🔨 点击棋盘任意可消图块敲掉（不耗步），再点按钮取消';
    else scheduleHint();
    renderBoosters();
  };
  $('useShuffle').onclick = () => {
    if (state !== 'idle' || $('useShuffle').disabled || !level || level.kind === 'practice') return;
    if (!spendBooster('shuffle')) return;
    clearHint();
    board = engine.reshuffle(board, types, Math.random, true);
    audio.shuffle();
    render(board);
    if (!motion.matches) {
      grid.animate([
        { transform: 'scale(.96) rotate(-1.5deg)', opacity: .45 },
        { transform: 'scale(1.02) rotate(1deg)', opacity: .92 },
        { transform: 'none', opacity: 1 }
      ], { duration: 340, easing: 'ease-out' });
    }
    if (['defense','rescue'].includes(level.kind)) checkpoint({ board, steps: [] });
    hud();
    scheduleHint();
    $('turnReport').textContent = '🌀 风车洗牌完成，棋盘已重新排列！';
    if (companion) speakCompanion('tap', 'cheer', { text: '呼啦啦～棋盘焕然一新，好机会来啦！', emote: '🌀' });
  };
  $('useExtraMoves').onclick = () => {
    if (!spendBooster('extraMoves')) return;
    moves += 3;
    initialMoves += 3;
    audio.skill();
    if (['defense','rescue'].includes(level.kind)) checkpoint({ board, steps: [] });
    hud();
    scheduleHint();
    $('turnReport').textContent = '🍬 使用道具成功，步数 +3！';
  };

  function deselect() {
    if (hammerArmed) {
      hammerArmed = false;
      $('tip').textContent = defaultTip;
      renderBoosters();
    }
    if (selected) {
      cell(selected).classList.remove('selected');
      $('tip').textContent = defaultTip;
    }
    selected = pointer = null;
  }
  function clearHint() {
    clearTimeout(hintTimer);
    if ($('useSkill').classList.contains('hint-skill') || $('companionPortrait').classList.contains('hint-skill')) {
      $('useSkill').classList.remove('hint-skill');
      $('companionPortrait').classList.remove('hint-skill');
      $('tip').textContent = defaultTip;
    }
    grid.querySelectorAll('.hint-move').forEach(el => el.classList.remove('hint-move'));
  }
  function scheduleHint(e) {
    if (e?.target?.closest?.('#companionBar, .play-tools, #devPlay')) return;
    clearHint();
    if (hammerArmed || state !== 'idle' || !level || level.kind === 'practice') return;
    hintTimer = setTimeout(() => {
      if (state !== 'idle' || pointer) return;
      const now = Date.now(), canIdleSpeak = !hintShownForTurn && now >= idleCheerCooldownUntil;
      hintShownForTurn = true;
      if (skillRuntime?.ready) {
        $('useSkill').classList.add('hint-skill');
        $('companionPortrait').classList.add('hint-skill');
        $('tip').textContent = '伙伴技能已就绪，点按小羊头像即可释放（不消耗步数）！';
        if (canIdleSpeak) {
          idleCheerCooldownUntil = now + 30000;
          speakCompanion('skillReady', 'cheer');
        }
      }
      const best = engine.pickHintMove(board, { kind: level.kind, movesLeft: moves, goalProgress,
        scoring: SCORING, wolfDamageFn: plan => {
          const base = combatStep(plan, 0).damage;
          const obstacleBonus = (level.hasShield || level.hasCage)
            ? ((plan.crateCleared?.length || 0) + (plan.iceCleared?.length || 0)) * 220 : 0;
          const interruptBonus = (level.counterInterval > 0 && (battleRuntime?.counterTurns || 0) <= 1 &&
            (plan.spawned.length > 0 || (plan.activated?.length || 0) > 0 || Boolean(plan.combo))) ? 180 : 0;
          return base + obstacleBonus + interruptBonus;
        } });
      if (best) {
        for (const p of [best.a,best.b]) cell(p).classList.add('hint-move');
        if (!skillRuntime?.ready && companion && canIdleSpeak) {
          idleCheerCooldownUntil = now + 30000;
          speakCompanion('idle', 'pat');
        }
      }
    }, invalidStreak >= 2 ? 4000 : 20000);
  }
  document.addEventListener('pointerdown', scheduleHint, true);
  document.addEventListener('keydown', scheduleHint, true);
  function setBusy(busy) {
    state = busy ? 'resolving' : 'idle';
    scheduleHint();
    renderCompanion();
    renderBoosters();
    $('back').disabled = busy;
    $('restart').disabled = busy || !['level','practice'].includes(level.kind);
    $('prevLesson').disabled = $('nextLesson').disabled = $('lesson').disabled = busy;
  }
  // Each exercise uses the regular engine but has no win/loss or save path.
  const lessons = [
    { name:'五连 · 彩虹球', text:'横竖连成五个，彩虹球可与任意图块交换', shape:[1,2,4,5] },
    { name:'T 形 · 炸弹', text:'T 形或十字生成炸弹，消除时炸开 3×3', shape:[2,4], stem:true },
    { name:'L 形 · 大炸弹', text:'两条直线在端点相交，生成 5×5 大炸弹', shape:[4,5], stem:true },
    { name:'四连 · 直线块', text:'横四连生成横消，竖四连生成竖消', shape:[1,2,4] },
    { name:'彩虹球 ＋ 普通块', text:'与毛线交换，清除棋盘上所有毛线', pair:['rainbow',null] },
    { name:'双直线 · 十字冲击', text:'以交换终点为中心，清除一整行和一整列', pair:['row','col'] },
    { name:'直线 ＋ 炸弹', text:'以交换终点为中心，横竖各清除三条线', pair:['col','bomb'] },
    { name:'双炸弹 · 范围爆破', text:'两颗炸弹清除 5×5，含大炸弹时扩大到 7×7', pair:['bomb','bomb'] },
    { name:'彩虹球 ＋ 直线', text:'每个同色图块都会发射一道同方向的直线', pair:['rainbow','row'] },
    { name:'彩虹球 ＋ 炸弹', text:'所有同色图块一起爆炸，重叠格只算一次', pair:['rainbow','bomb'] },
    { name:'双彩虹 · 全盘清除', text:'清除所有可动图块，木栏保留', pair:['rainbow','rainbow'] }
  ];
  function practiceBoard(lesson) {
    const layout = ['1034320','4321341','1233403','2423200','1404043','0023132','2320304'];
    const demo = layout.map((row,r) => [...row].map((i,c) =>
      ({ uid:r*7+c+1, type:TILES[i].id, special:null, mud:0 })));
    if (lesson.shape) {
      const shapeType = TILES[5].id; // The layout above uses only the first five colors.
      demo[2][3].type = shapeType;
      for (const c of lesson.shape) demo[3][c].type = shapeType;
      if (lesson.stem) demo[4][3].type = demo[5][3].type = shapeType;
    } else {
      lesson.pair.forEach((special,i) => {
        const tile = demo[3][2+i];
        tile.special = special;
        if (special === 'rainbow') tile.type = 'rainbow';
      });
    }
    return demo;
  }
  function practiceRefill() {
    // Reset on replay so the first four exercises keep their new special
    // and the last one also demonstrates a three-stage cascade.
    let seed = 5;
    return () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
  }
  function practice(index) {
    if (state !== 'idle') return;
    const id = (index + lessons.length) % lessons.length;
    start({ kind:'practice', id, rows:7, cols:7, tileCount:6 });
  }
  $('lesson').replaceChildren(...lessons.map((item,i) => new Option((i+1) + ' · ' + item.name, i)));
  $('practice').onclick = () => practice(0);
  $('lesson').onchange = e => practice(Number(e.target.value));
  $('prevLesson').onclick = () => practice(level.id - 1);
  $('nextLesson').onclick = () => practice(level.id + 1);
  function startLevel(item) {
    if (state !== 'idle' || item.id > save.unlockedLevel) return;
    const guide = save.onboarding;
    if (!guide.dismissed && !guide.battledWithCompanion && guide.petted && guide.harvested &&
        Sheep.getActiveCompanion(SHEEP_CATALOG, save)) {
      save = store.updateOnboarding({ battledWithCompanion: true });
    }
    start({ ...item, kind: 'level' });
  }
  function start(item, snapshot = null) {
    if (state === 'resolving') return;
    stopTicker();
    pasture.pause();
    modal.close();
    deselect();
    effects.replaceChildren();
    clearPlayFX();
    clearTimeout(resumeTimer);
    $('toast').hidden = true;
    level = item;
    boosterUses = { hammer: 0, shuffle: 0, extraMoves: 0, ...snapshot?.boosterUses };
    hammerArmed = false;
    invalidStreak = 0;
    recentCheers = [];
    lowMovesCheered = false;
    idleCheerCooldownUntil = 0;
    hintShownForTurn = false;
    criticalMovesNudged = false;
    clearCompanionSpeech();
    $('companionToggle').setAttribute('aria-expanded', 'false');
    const normal = level.kind === 'level';
    const demo = level.kind === 'practice';
    companion = demo ? null : Sheep.getActiveCompanion(SHEEP_CATALOG, save);
    if (!snapshot && !demo && companion) save = store.recordSheepBattle(companion.id);
    skillRuntime = Sheep.createSkillRuntime(companion);
    if (snapshot && skillRuntime) {
      skillRuntime.uses = snapshot.skillUses;
      skillRuntime = Sheep.chargeSkill(skillRuntime, snapshot.skillCharge);
    }
    initialMoves = snapshot?.initialMoves ?? (demo ? 0 :
      level.moves + Sheep.getOpeningExtraMoves(companion, pastureBonus, level.kind));
    moves = snapshot?.moves ?? initialMoves;
    score = baseScore = 0;
    hp = snapshot?.hp ?? level.hp;
    types = TILES.slice(0, level.tileCount);
    const lesson = demo ? lessons[level.id] : null;
    refill = demo ? practiceRefill() : Math.random;
    let openSeed = item.seed >>> 0;
    const openingRng = item.isDaily
      ? () => (openSeed = (Math.imul(openSeed, 1664525) + 1013904223) >>> 0) / 4294967296
      : Math.random;
    board = snapshot?.board ?? (demo ? practiceBoard(lesson) :
      engine.createBoard(level.rows, level.cols, types, openingRng, level));
    let streakBonus = null;
    if (normal && !item.isDaily && !snapshot && save.winStreak >= 1) {
      streakBonus = engine.applyWinStreakBoosters(board, save.winStreak, DATA.WIN_STREAK_CONFIG, Math.random);
      board = streakBonus.board;
    }
    battleRuntime = (!normal && !demo)
      ? wolf.createBattleRuntime(level, types.map(t => t.id), Math.random, snapshot) : null;
    goalProgress = normal ? engine.createGoalProgress(level, board) : [];
    currentSpawnBias = null;
    $('goalBar').hidden = !normal;
    $('pityBadge').hidden = true;
    $('devLevel').hidden = !normal;
    $('devBattle').hidden = normal || demo;
    $('devPlay').hidden = !DATA.DEV_MODE || demo;
    closeBonusPopover();
    pasture.exitFullscreen?.();
    $('homeView').hidden = true;
    const playEl = $('playView');
    playEl.hidden = false;
    playEl.classList.remove('theme-meadow', 'theme-orchard', 'theme-forest', 'theme-starlight', 'theme-wolf');
    if (normal) {
      const ch = DATA.CHAPTERS.find(c => c.id === item.chapter) || DATA.CHAPTERS[0];
      playEl.classList.add('theme-' + (ch?.theme || 'meadow'));
      playEl.style.setProperty('--play-bg', ch?.bgUrl ? 'url("' + ch.bgUrl + '")' : 'none');
    } else if (demo) {
      playEl.classList.add('theme-meadow');
      playEl.style.setProperty('--play-bg', 'url("' + DATA.ART.mapMeadow + '")');
    } else {
      playEl.classList.add('theme-wolf');
      const ch = DATA.CHAPTERS.find(c => c.id === item.chapter) || DATA.CHAPTERS[DATA.CHAPTERS.length - 1];
      playEl.style.setProperty('--play-bg', ch?.bgUrl ? 'url("' + ch.bgUrl + '")' : 'none');
    }
    $('lessons').hidden = !demo;
    playEl.classList.toggle('practice-mode', demo);
    $('restart').hidden = !normal && !demo;
    $('levelHud').hidden = $('track').hidden = !normal;
    clearTimeout(hitTimer);
    $('wolfFace').replaceChildren();
    if (!normal && !demo) $('wolfFace').append(wolfAvatar());
    $('combatHud').hidden = $('target').hidden = normal || demo;
    $('modeTitle').textContent = demo ? '特效练习' : normal ? (item.isDaily ? '🌟 ' + item.name : '第 ' + item.id + ' 关 · ' + item.name) :
      (item.wolfIcon || '🐺') + ' ' + (item.wolfTitle || '大灰狼') + ' · ' + (item.kind === 'defense' ? '防守战' : '营救战');
    const modeDesc = item.battleMode === 'shield_counter' ? '第' + item.chapter + '章 · 破盾反击 · ' + item.rows + '×' + item.cols :
      item.battleMode === 'cage_rescue' ? '第' + item.chapter + '章 · 破笼营救 · ' + item.rows + '×' + item.cols : '特效暴击 · 连消增伤';
    $('mechanic').textContent = demo ? '不限步 · 不计入存档' : normal ? item.difficultyLabel + ' · ' + item.rows + '×' + item.cols : modeDesc;
    if (initialMoves > level.moves) $('mechanic').textContent += ' · +' + (initialMoves - level.moves) + ' 步';
    if (streakBonus?.tier) $('mechanic').textContent += ' · 🔥' + save.winStreak + '连胜';
    $('target').replaceChildren();
    if (item.kind === 'defense') {
      $('target').textContent = item.hasOwnedSheep ? '守护 牧场羊群' : '守护 空牧场';
    } else if (item.kind === 'rescue') {
      const sheep = item.targetSheep;
      $('target').append('营救 ', avatar(sheep), sheep.name);
    }
    $('turnReport').textContent = demo ? '交换金框里的两个图块' : '点选或滑动交换 · 相邻特殊块可直接组合';
    defaultTip = demo ? '重玩可还原棋盘 · 左右切换练习' : !normal ?
      (item.hasCage ? '打破全部牢笼并压空血条即可获救，特效或连消可打断反击' :
        item.hasShield ? '击破果筐解除减伤，弱点色×1.5，特效或连消可打断反击' :
          '步数用完前把大灰狼的 HP 降到 0') :
      (item.mud.length ? '每次消除剥去一层泥潭' : '完成收集即通关') +
        ' · 每剩一步加 ' + SCORING.moveBonus + ' 分';
    $('tip').textContent = defaultTip;
    hud();
    render(board);
    if (streakBonus?.planted?.length) {
      for (const p of streakBonus.planted) cell(p)?.classList.add('new-special', 'streak-planted');
      $('toast').textContent = '🔥 ' + save.winStreak + ' 连胜星火！' + streakBonus.tier.label;
      $('toast').hidden = false;
      resumeTimer = setTimeout(() => { $('toast').hidden = true; }, 1900);
    }
    if (demo) {
      $('lesson').value = String(level.id);
      $('lessonTip').textContent = lesson.text;
      const first = lesson.shape ? {row:2,col:3} : {row:3,col:2};
      cell(first).classList.add('example');
      cell({row:3,col:3}).classList.add('example');
    }
    setBusy(false);
    syncBgmScene();
    if (!demo && companion) speakCompanion(normal ? 'start' : 'wolfStart', 'cheer');
    playEl.scrollTop = 0;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function animateSwap(a, b, valid) {
    if (motion.matches) return wait(40);
    for (const [from, to] of [[a,b], [b,a]]) {
      const el = piece(from);
      const dx = cell(to).offsetLeft - cell(from).offsetLeft;
      const dy = cell(to).offsetTop - cell(from).offsetTop;
      const frames = [{ transform: 'none' }, { transform: 'translate(' + dx + 'px,' + dy + 'px)' }];
      if (!valid) frames.push(frames[0]);
      el.style.zIndex = 2;
      el.animate(frames, { duration: valid ? 150 : 280, fill: 'forwards', easing: 'ease-in-out' });
    }
    return wait(valid ? 160 : 290);
  }
  function effectLabel(step) {
    if (step.combo) return comboNames[step.combo];
    if (step.spawned.length) return '生成' + specialNames[step.spawned[0].special];
    if (step.rainbows.length) return '彩虹消除';
    if (step.blasts.length) return '炸弹爆破';
    return step.lines.length ? '直线消除' : '';
  }
  function combatStep(step, index) {
    const isClassic = level.battleMode === 'classic' || (!level.hasWeakness && !level.hasShield && !level.hasCage && !level.counterInterval);
    const shieldActive = Boolean(level.hasShield && !battleRuntime?.shieldBroken && wolf.countShieldCrates(step.before || board) > 0);
    const hit = wolf.computeStepDamage(step, index, config.combat, isClassic ? null : {
      mechanics: config.combatMechanics, weakTile: battleRuntime?.weakTile,
      shieldActive, shieldBroken: battleRuntime?.shieldBroken, hasCage: level.hasCage
    });
    return { ...hit, damage: Math.round(hit.damage * Sheep.getWolfDamageMultiplier(companion, goalProgress)) };
  }
  // The overlay is separate from the tiles so a drop cannot move a blast or its score.
  function animateClear(step) {
    const first = grid.children[0];
    const pitch = grid.children[1].offsetLeft - first.offsetLeft;
    const dy = grid.children[level.cols].offsetTop - first.offsetTop;
    const x = first.offsetLeft + first.offsetWidth / 2, y = first.offsetTop + first.offsetHeight / 2;
    function place(p, cls) {
      const el = node('i', '', cls);
      el.style.left = x + p.col * pitch + 'px';
      el.style.top = y + p.row * dy + 'px';
      effects.append(el);
      return el;
    }
    const beams = new Set();
    for (const line of step.lines) {
      const vertical = line.special === 'col';
      const key = line.special + line[line.special];
      if (beams.has(key)) continue;
      beams.add(key);
      place(line, vertical ? 'beam vertical' : 'beam');
    }
    for (const p of step.blasts) {
      const ring = place(p, 'burst');
      ring.style.width = (2*p.radius + 1)*pitch + 'px';
    }
    for (const p of step.rainbows) place(p, 'burst spectrum');
    const perCell = (step.cleared.length + (step.crateCleared?.length || 0) + (step.iceCleared?.length || 0)) > 16 ? 2 : 4;
    for (const p of step.cleared) {
      if (step.rainbows.length) {
        const flare = place(p, 'spark');
        flare.style.setProperty('--angle', (p.row * 49 + p.col * 31) + 'deg');
      }
      const tile = step.before[p.row]?.[p.col];
      const color = burstPalette[tile?.type] || '#ffd966';
      for (let i = 0; i < perCell; i++) {
        const angle = ((p.row * 37 + p.col * 17 + i * (360 / perCell)) * Math.PI) / 180;
        const dist = (18 + ((p.row + p.col + i) % 3) * 8) * (pitch / 48 || 1);
        const dot = place(p, 'tile-particle');
        dot.style.setProperty('--dx', Math.round(Math.cos(angle) * dist) + 'px');
        dot.style.setProperty('--dy', Math.round(Math.sin(angle) * dist - 6) + 'px');
        dot.style.setProperty('--rot', ((i * 55) % 180) + 'deg');
        dot.style.setProperty('--p-color', color);
      }
      piece(p)?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' },
        { transform: 'scale(.3)', opacity: 0 }], { duration: 200, fill: 'forwards' });
    }
    for (const [list, color] of [[step.crateCleared || [], '#d9913b'], [step.iceCleared || [], '#79cfff']]) {
      for (const p of list) {
        for (let i = 0; i < perCell; i++) {
          const angle = ((p.row * 29 + p.col * 43 + i * (360 / perCell)) * Math.PI) / 180;
          const dist = 16 * (pitch / 48 || 1);
          const dot = place(p, 'tile-particle');
          dot.style.setProperty('--dx', Math.round(Math.cos(angle) * dist) + 'px');
          dot.style.setProperty('--dy', Math.round(Math.sin(angle) * dist - 8) + 'px');
          dot.style.setProperty('--rot', ((i * 65) % 180) + 'deg');
          dot.style.setProperty('--p-color', color);
        }
      }
    }
  }
  function reportStep(step, index, total, combat) {
    const label = effectLabel(step);
    const chain = index > 0 ? (index + 1) + ' 连消' : '';
    const factor = 1 + index * (combat ? config.combat.comboStep : SCORING.comboStep);
    const text = [label, chain && (chain + ' ×' + Number(factor.toFixed(2))),
      combat ? '本步伤害 ' + total : '本步 +' + total + ' 分'].filter(Boolean).join(' · ');
    $('turnReport').textContent = text;
    if (motion.matches || (!label && !chain)) return;
    const banner = node('div', '', 'combo-banner');
    if (chain) banner.append(node('b', chain));
    if (label) banner.append(node('span', label));
    if (!combat) banner.append(node('strong', '+' + step.score));
    effects.append(banner);
  }
  function clearPlayFX() {
    $('playView').querySelectorAll('.goal-flyer, .move-spark, .bonus-float, :scope > .tile-particle').forEach(el => el.remove());
  }
  function launchGoalFlyers(step, prevGoals, nextGoals) {
    if (motion.matches || level?.kind !== 'level') return;
    const { hits, completedKeys } = engine.extractGoalHits(step, prevGoals, nextGoals, 6);
    if (!hits.length && !completedKeys.length) return;
    const playEl = $('playView'), playRect = playEl.getBoundingClientRect();
    const bounceGoalChip = (key, completed) => {
      const chip = $('goalBar').querySelector('[data-goal-key="' + key + '"]');
      if (!chip) return;
      chip.classList.remove('goal-pop', 'goal-complete');
      void chip.offsetWidth;
      chip.classList.add('goal-pop');
      if (completed) chip.classList.add('goal-complete');
      setTimeout(() => chip.classList.remove('goal-pop', 'goal-complete'), 480);
    };
    hits.forEach((hit, i) => {
      const srcEl = cell({ row: hit.row, col: hit.col });
      const dstEl = $('goalBar').querySelector('[data-goal-key="' + hit.key + '"]');
      if (!srcEl || !dstEl) return;
      const sr = srcEl.getBoundingClientRect(), dr = dstEl.getBoundingClientRect();
      const sx = sr.left + sr.width / 2 - playRect.left;
      const sy = sr.top + sr.height / 2 - playRect.top;
      const ex = dr.left + dr.width / 2 - playRect.left;
      const ey = dr.top + dr.height / 2 - playRect.top;
      const dx = ex - sx, dy = ey - sy;
      const flyer = node('span', '', 'goal-flyer');
      const icon = hit.type === 'mud' ? node('i', '', 'mud-dot') :
        hit.type === 'crate' ? crateVisual() :
        hit.type === 'ice' ? iceVisual() : tileVisual(TILES.find(t => t.id === hit.tile));
      flyer.append(icon);
      flyer.style.left = sx + 'px';
      flyer.style.top = sy + 'px';
      playEl.append(flyer);
      const midX = dx * 0.45 + (i % 2 ? 22 : -22);
      const midY = dy * 0.55 - 26;
      const delay = i * 45;
      flyer.animate([
        { transform: 'translate(0, 0) scale(1.15)', opacity: 1 },
        { transform: 'translate(' + midX + 'px,' + midY + 'px) scale(1.0)', opacity: 1, offset: 0.52 },
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(0.55)', opacity: 0.85 }
      ], { duration: 420, delay, easing: 'cubic-bezier(.22, .85, .32, 1)', fill: 'forwards' });
      setTimeout(() => {
        flyer.remove();
        bounceGoalChip(hit.key, completedKeys.includes(hit.key));
      }, 420 + delay);
    });
    if (completedKeys.length) setTimeout(() => { if (level?.kind === 'level') audio.woolCollect(); }, 360);
  }
  async function playMoveBonusFireworks() {
    if (motion.matches || level?.kind !== 'level' || moves <= 0) return;
    const shots = engine.planMoveBonusShots(moves, SCORING.moveBonus, 8);
    if (!shots.length) return;
    const targets = [];
    board.forEach((line, row) => line.forEach((t, col) => {
      if (!t.void && !t.blocked) targets.push({ row, col });
    }));
    for (let i = targets.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [targets[i], targets[j]] = [targets[j], targets[i]];
    }
    if (!targets.length) return;
    const playEl = $('playView'), playRect = playEl.getBoundingClientRect();
    const pill = $('moves').parentElement, pillRect = pill.getBoundingClientRect();
    const ox = pillRect.left + pillRect.width / 2 - playRect.left;
    const oy = pillRect.top + pillRect.height / 2 - playRect.top;
    $('toast').textContent = '🎉 任务达成！余步奖励狂欢！';
    $('toast').hidden = false;
    if (companion) speakCompanion('combo', 'cheer', { text: '太棒啦！剩余步数变成加分烟花咯🎉', emote: '🎉' });
    let visMoves = moves, visScore = score;
    const sparkColors = ['#ffd966', '#ff8fb1', '#7fe5a8', '#7ac8ff', '#c9a3ff', '#fff6b0'];
    for (const [k, shot] of shots.entries()) {
      if (state !== 'resolving') { clearPlayFX(); return; }
      const p = targets[k % targets.length], tRect = cell(p).getBoundingClientRect();
      const tx = tRect.left + tRect.width / 2 - playRect.left;
      const ty = tRect.top + tRect.height / 2 - playRect.top;
      visMoves = Math.max(0, visMoves - shot.movesUsed);
      visScore += shot.bonus;
      $('moves').textContent = String(visMoves);
      $('score').textContent = String(visScore);
      $('fill').style.width = Math.min(100, visScore / level.stars[2] * 100) + '%';
      pill.animate([{ transform: 'scale(1.14)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
      const orb = node('i', '', 'move-spark');
      orb.style.left = ox + 'px';
      orb.style.top = oy + 'px';
      playEl.append(orb);
      orb.animate([
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        { transform: 'translate(' + (tx - ox) + 'px,' + (ty - oy) + 'px) scale(0.8)', opacity: 0.9 }
      ], { duration: 210, easing: 'ease-out', fill: 'forwards' });
      setTimeout(() => orb.remove(), 220);
      setTimeout(() => {
        if (!level || level.kind !== 'level') return;
        audio.clear(k % 8);
        for (let i = 0; i < 6; i++) {
          const ang = (i * 60 + k * 25) * Math.PI / 180;
          const dist = 20 + (i % 2) * 10;
          const dot = node('i', '', 'tile-particle');
          dot.style.left = tx + 'px';
          dot.style.top = ty + 'px';
          dot.style.setProperty('--dx', Math.round(Math.cos(ang) * dist) + 'px');
          dot.style.setProperty('--dy', Math.round(Math.sin(ang) * dist) + 'px');
          dot.style.setProperty('--rot', (i * 45) + 'deg');
          dot.style.setProperty('--p-color', sparkColors[(i + k) % sparkColors.length]);
          playEl.append(dot);
          setTimeout(() => dot.remove(), 420);
        }
        const tag = node('span', '+' + shot.bonus, 'bonus-float');
        tag.style.left = tx + 'px';
        tag.style.top = ty + 'px';
        playEl.append(tag);
        setTimeout(() => tag.remove(), 700);
      }, 120);
      await wait(115);
    }
    await wait(320);
    $('toast').hidden = true;
    clearPlayFX();
  }
  async function playStep(step, index, total, stepReport = null) {
    effects.replaceChildren();
    audio.clear(index);
    if (index >= 1) audio.haptic('combo');
    if (step.rainbows.length) audio.rainbow();
    else if (step.blasts.length) audio.blast();
    else if (step.lines.length || step.spawned.length) audio.special();
    render(step.before);
    if (!motion.matches && (step.blasts.length || step.rainbows.length || step.combo || index >= 2)) {
      clearTimeout(shakeTimer);
      playArea.classList.add('shake');
      shakeTimer = setTimeout(() => playArea.classList.remove('shake'), 240);
    }
    const battle = level.kind === 'defense' || level.kind === 'rescue';
    const combat = battle ? (stepReport || combatStep(step, index)) : null;
    if (level.kind === 'level') {
      baseScore += step.score;
      step = { ...step, score: Math.round(step.score * Sheep.getScoreMultiplier(companion, pastureBonus)) };
    }
    total += battle ? combat.damage : step.score;
    if (!motion.matches) animateClear(step);
    reportStep(step, index, total, battle);
    await wait(motion.matches ? 80 : step.activated.length ? 310 : 210);
    let prevGoals = null;
    if (!battle) {
      score += step.score;
      if (level.kind === 'level') {
        prevGoals = goalProgress.map(g => ({ ...g }));
        goalProgress = engine.applyStepToGoals(goalProgress, step, step.board);
      }
    } else {
      const { damage, isCrit, weakHit, cageBreaks } = combat;
      wolfHit(isCrit);
      hp = Math.max(0, hp - damage);
      const tag = cageBreaks > 0 ? '🔓 破笼 ' : weakHit ? '🎯 弱点 ' : isCrit ? '暴击 ' : '';
      const popup = node('span', tag + '-' + damage, 'damage' + (isCrit ? ' crit' : ''));
      $('combatHud').append(popup);
      setTimeout(() => popup.remove(), 800);
    }
    const wasReady = Boolean(skillRuntime?.ready);
    skillRuntime = Sheep.chargeSkill(skillRuntime, step.cleared.length);
    hud();
    if (prevGoals) launchGoalFlyers(step, prevGoals, goalProgress);
    if (!wasReady && skillRuntime?.ready) speakCompanion('skillReady', 'cheer');
    else if (companion && (index >= 1 || step.rainbows.length || step.blasts.length || step.combo)) speakCompanion('combo', 'cheer');
    render(step.board);
    if (motion.matches) return total;
    const pitchX = grid.children[1].offsetLeft - grid.children[0].offsetLeft;
    const pitchY = grid.children[level.cols].offsetTop - grid.children[0].offsetTop;
    const oldPos = new Map();
    step.before.forEach((line, r) => line.forEach((t, c) => {
      if (t && !t.blocked && t.uid > 0) oldPos.set(t.uid, { row: r, col: c });
    }));
    const created = new Set(step.spawned.map(p => step.before[p.row][p.col].uid));
    step.board.forEach((line, row) => line.forEach((tile, col) => {
      if (tile.blocked || tile.crate > 0 || tile.ice > 0) return;
      const old = oldPos.get(tile.uid);
      if (old) {
        const dx = (old.col - col) * pitchX, dy = (old.row - row) * pitchY;
        if (dx || dy) piece({ row, col })?.animate([
          { transform: 'translate(' + dx + 'px,' + dy + 'px)' },
          { transform: 'none' }
        ], { duration: 230, easing: 'ease-out' });
      } else {
        const drop = Math.max(1, Math.min(row + 1, 4));
        piece({ row, col })?.animate([
          { transform: 'translateY(-' + drop * pitchY + 'px)', opacity: 0 },
          { transform: 'none', opacity: 1 }
        ], { duration: 230, easing: 'ease-out' });
      }
      if (created.has(tile.uid)) cell({row,col}).classList.add('new-special');
    }));
    await wait(240);
    return total;
  }
  // The engine already settled this turn. Checkpoint before animation so a reload
  // cannot undo the move, or let a player reroll a board during a cascade.
  let interruptedResult = null;
  function checkpoint(outcome, turn = null) {
    const { kind, tier, targetSheep, tileCount, chapter = 1 } = level;
    const nextHp = turn ? turn.hp : hp - outcome.steps.reduce((sum,step,i) => sum + combatStep(step,i).damage, 0);
    const nextBoard = turn ? turn.board : outcome.board;
    const nextRt = turn ? turn.runtime : battleRuntime;
    const won = turn ? turn.won : nextHp <= 0;
    if (won || !moves) {
      interruptedResult = won;
      return;
    }
    const cleared = outcome.steps.reduce((sum,step) => sum + step.cleared.length, 0);
    const runtime = Sheep.chargeSkill(skillRuntime, cleared);
    save = store.saveActiveBattle({
      kind, tier, targetSheepId: targetSheep?.id, board: nextBoard, tileCount, chapter,
      hp: Math.max(1, nextHp), maxHp: level.hp, moves, initialMoves, activeSheepId: save.activeSheepId,
      weakTile: nextRt?.weakTile ?? null, weakMovesLeft: nextRt?.weakMovesLeft ?? 0,
      counterTurns: nextRt?.counterTurns ?? 0, shieldBroken: Boolean(nextRt?.shieldBroken),
      skillCharge: runtime?.charge ?? 0, skillUses: runtime?.uses ?? 0, boosterUses
    });
  }
  window.addEventListener('pagehide', () => {
    if (interruptedResult !== null) battleResult(interruptedResult);
  });
  function resumeBattle(snapshot) {
    const ch = snapshot.chapter || 1;
    const battle = snapshot.kind === 'defense' ? wolf.buildDefenseBattle(snapshot.tier, config, ch) :
      wolf.buildRescueBattle(captured().find(s => s.id === snapshot.targetSheepId), config, ch);
    start({ ...battle, hp: snapshot.maxHp, tileCount: snapshot.tileCount }, snapshot);
    $('toast').textContent = '已恢复未完成的狼战斗';
    $('toast').hidden = false;
    resumeTimer = setTimeout(() => { $('toast').hidden = true; }, 1800);
  }
  $('useSkill').onclick = triggerCompanionSkill;
  async function attempt(a, b, effect = null) {
    if (state !== 'idle' || (!effect && (!board[b.row]?.[b.col] || board[b.row][b.col].blocked))) return;
    setBusy(true);
    clearTimeout(resumeTimer);
    $('toast').hidden = true;
    effects.replaceChildren();
    deselect();
    const options = level.kind === 'level' ? { spawnBias: currentSpawnBias, goalProgress,
      mudBonusAddon: Sheep.getMudBonusAddon(companion, goalProgress),
      afterCollectMudBonus: Sheep.getMudBonusAddon(companion, []) } : {};
    const outcome = effect ? engine.resolveSkillEffect(board, effect, types, SCORING, refill, options) :
      engine.resolveSwap(board, a, b, types, SCORING, refill, options);
    if (!outcome.valid) {
      if (effect) return setBusy(false);
      invalidStreak++;
      audio.invalid();
      await animateSwap(a, b, false);
      $('turnReport').textContent = '这一步不能消除，再试试其他交换';
      if (invalidStreak >= 2 && companion) speakCompanion('invalid', 'pat');
      for (const p of [a,b]) {
        piece(p).getAnimations().forEach(anim => anim.cancel());
        piece(p).style.zIndex = '';
      }
      setBusy(false);
      return;
    }
    if (level.kind !== 'practice' && outcome.steps.length > (save.stats?.maxCombo || 0)) {
      save = store.recordMaxCombo(outcome.steps.length);
    }
    if (effect) {
      audio.skill();
      if (effect.type !== 'hammer') skillRuntime = Sheep.consumeSkillUse(skillRuntime);
    } else {
      invalidStreak = 0;
      audio.swap();
      if (level.kind !== 'practice') moves--;
    }
    const isWolfBattle = ['defense','rescue'].includes(level.kind);
    const turn = isWolfBattle ? wolf.resolveBattleTurn(level, battleRuntime, hp, outcome, config,
      types.map(t => t.id), Sheep.getWolfDamageMultiplier(companion, goalProgress), Math.random, Boolean(effect)) : null;
    if (isWolfBattle) checkpoint(outcome, turn);
    if (!effect) await animateSwap(a, b, true);
    if (state !== 'resolving') return;
    hud();
    let total = 0;
    for (const [index, step] of outcome.steps.entries()) {
      total = await playStep(step, index, total, turn?.stepReports[index] ?? null);
      if (state !== 'resolving') return;
      if (level.kind === 'level' && engine.areGoalsComplete(goalProgress)) {
        board = step.board;
        await playMoveBonusFireworks();
        if (state !== 'resolving') return;
        return levelResult();
      }
      if (isWolfBattle && wolf.isBattleWon(level, hp, step.board)) {
        board = step.board;
        return battleResult(true);
      }
    }
    if (turn) {
      board = turn.board;
      battleRuntime = turn.runtime;
      if (turn.shieldJustBroke) {
        $('turnReport').textContent = '💥 果筐护盾击破！后续伤害 +35%！';
        $('toast').textContent = '💥 护盾击破！伤害 +35%';
        $('toast').hidden = false;
        resumeTimer = setTimeout(() => { $('toast').hidden = true; }, 1300);
        if (companion) speakCompanion('interrupt', 'cheer');
      }
      if (turn.interrupted) {
        audio.skill();
        audio.haptic('crit');
        hp = turn.hp;
        const popup = node('span', '⚡ 打断 -' + turn.interruptDamage, 'damage crit');
        $('combatHud').append(popup);
        setTimeout(() => popup.remove(), 900);
        $('turnReport').textContent = '⚡ 特效/连消打断狼爪反击！额外造成 ' + turn.interruptDamage + ' 伤害';
        if (companion) speakCompanion('interrupt', 'cheer');
        hud();
        await wait(motion.matches ? 80 : 420);
      } else if (turn.countered) {
        audio.wolfRaid();
        audio.haptic('crit');
        hp = turn.hp;
        if (!motion.matches) {
          clearTimeout(shakeTimer);
          playArea.classList.add('shake');
          shakeTimer = setTimeout(() => playArea.classList.remove('shake'), 260);
        }
        render(board);
        hud();
        $('toast').textContent = (level.wolfIcon || '🐺') + ' ' + turn.countered.label;
        $('toast').hidden = false;
        $('turnReport').textContent = '反击触发：' + turn.countered.label;
        await wait(motion.matches ? 100 : 620);
        $('toast').hidden = true;
      } else {
        hp = turn.hp;
        hud();
      }
      if (turn.won || !moves) return battleResult(turn.won);
    } else {
      board = outcome.board;
      if (level.kind === 'level' && !moves) return levelResult();
    }
    if (outcome.reshuffled) {
      $('toast').textContent = '没有可走的步，已重新洗牌';
      $('toast').hidden = false;
      render(board);
      if (!motion.matches) grid.animate([{ opacity: .25 }, { opacity: 1 }], 350);
      await wait(1000);
      $('toast').hidden = true;
    }
    hintShownForTurn = false;
    if (level.kind !== 'practice' && companion && moves > 0 && moves <= 5 && !lowMovesCheered) {
      lowMovesCheered = true;
      speakCompanion('lowMoves', 'cheer');
    }
    setBusy(false);
  }

  function position(target) {
    const index = Number(target.dataset.index);
    return { row: Math.floor(index / level.cols), col: index % level.cols };
  }
  function tap(p) {
    if (state !== 'idle') return;
    if (hammerArmed) {
      const tile = board[p.row]?.[p.col];
      if (!tile || tile.blocked || !spendBooster('hammer')) return;
      return attempt(null, null, { type: 'hammer', row: p.row, col: p.col });
    }
    if (board[p.row]?.[p.col]?.crate > 0) {
      $('tip').textContent = '🍯 蜜果筐不能移动，在它旁边消除或用小木锤击碎！';
      audio.invalid();
      return;
    }
    if (board[p.row]?.[p.col]?.ice > 0) {
      $('tip').textContent = '🧊 冰封图块不能交换，用旁边同色匹配或特效破冰！';
      audio.invalid();
      return;
    }
    scheduleHint();
    if (selected && engine.areAdjacent(selected, p)) return attempt(selected, p);
    const repeated = selected && cell(selected) === cell(p);
    deselect();
    if (!repeated) {
      audio.select();
      selected = p;
      cell(p).classList.add('selected');
      const special = board[p.row][p.col].special;
      if (special) $('tip').textContent = specialNames[special] + ' · ' + specialTips[special];
    }
  }
  grid.onpointerdown = e => {
    if (state !== 'idle' || pointer || e.button !== 0 || !e.isPrimary || !e.target.matches('.tile:enabled')) return;
    pointer = { id: e.pointerId, p: position(e.target), x: e.clientX, y: e.clientY };
    grid.setPointerCapture(e.pointerId);
  };
  function gesture(e) {
    if (state !== 'idle' || pointer?.id !== e.pointerId) return;
    const { p, x, y } = pointer;
    const dx = e.clientX - x, dy = e.clientY - y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= 24) {
      pointer = null;
      if (hammerArmed) return;
      const b = { ...p };
      if (Math.abs(dx) > Math.abs(dy)) b.col += Math.sign(dx);
      else b.row += Math.sign(dy);
      attempt(p, b);
    } else if (e.type === 'pointerup') {
      pointer = null;
      tap(p);
    }
  }
  grid.onpointermove = grid.onpointerup = gesture;
  grid.onpointercancel = grid.onlostpointercapture = e => {
    if (pointer?.id === e.pointerId) pointer = null;
  };
  grid.onclick = e => {
    if (e.detail === 0 && e.target.matches('.tile:enabled') && !pointer) tap(position(e.target));
  };

  modal.oncancel = e => e.preventDefault();
  // A postcard can close directly, without rebuilding the home view.
  modal.addEventListener('close', () => {
    if (!modal.open && !level && state === 'modal') state = 'idle';
  });
  $('back').onclick = () => {
    if (state !== 'idle') return;
    clearHint();
    if (level.kind === 'level' || level.kind === 'practice' ||
        (moves === initialMoves && !save.activeBattle)) return home();
    const warning = level.kind === 'rescue' ? '离开将消耗 1 次营救机会。确定离开吗？' :
      level.hasOwnedSheep ? '离开将判定防守失败，大灰狼会随机抓走 1 只小羊。确定离开吗？' :
        '离开将判定空场防守失败。确定离开吗？';
    if (confirm(warning)) battleResult(false);
    else scheduleHint();
  };
  $('restart').onclick = () => { if (state === 'idle' && ['level','practice'].includes(level.kind)) start(level); };
  function closeBonusPopover() {
    $('pastureBonusPopover').hidden = true;
    $('pastureBonus').setAttribute('aria-expanded', 'false');
  }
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
  $('continue').onclick = () => startLevel(LEVELS[save.unlockedLevel-1]);
  function updateDevStatus() {
    if (!DATA.DEV_MODE) return;
    const { rescueChances, cooldownGames } = save.wolfState;
    $('devStatus').textContent = '拥有: ' + owned().length + ' | 被抓: ' + captured().length +
      ' | 连胜: ' + (save.winStreak || 0) +
      ' | 营救机会: ' + rescueChances + ' | 来袭冷却: ' + cooldownGames +
      ' | 追踪: ' + (save.wolfState.trackProgress || 0) + '/' + (config.trackGoal || 3) +
      ' | 牧羊人: ' + (Shop.isShepherdActive(save.shepherdVisit, Date.now()) ? '来访中' : '未到访') + ' · 冷却 ' + save.shepherdCooldown;
  }
  let toastTimer;
  function devToast(message) {
    clearTimeout(toastTimer);
    $('devToast').textContent = message;
    $('devToast').hidden = false;
    toastTimer = setTimeout(() => { $('devToast').hidden = true; }, 3000);
  }
  function devButton(id, action) {
    const el = $(id);
    el.onclick = () => {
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
  function quickLevel(won) {
    if (won) {
      goalProgress = goalProgress.map(g => ({ ...g, current: g.target }));
      const needed = Math.max(0, level.stars[2] - moves * SCORING.moveBonus - score);
      score += needed;
      baseScore += needed;
    } else {
      // Every completed goal set is settled immediately, so idle runs are unfinished.
      moves = 0;
    }
    hud();
    levelResult();
  }
  function quickBattle(won) {
    if (!won) moves = 0;
    hp = won ? 0 : Math.max(1, hp);
    hud();
    battleResult(won);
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
    devButton('levelWin', () => quickLevel(true));
    devButton('levelLoss', () => quickLevel(false));
    devButton('battleWin', () => quickBattle(true));
    devButton('battleLoss', () => quickBattle(false));
    devButton('chargeSkill', () => {
      skillRuntime = Sheep.chargeSkill(skillRuntime, skillRuntime.maxCharge);
      renderCompanion();
      if (save.activeBattle) {
        save = store.saveActiveBattle({ ...save.activeBattle, skillCharge: skillRuntime.charge });
      }
      scheduleHint();
      speakCompanion('skillReady', 'cheer');
    });
  }
  game.App = { get state() { return state; } };
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
  home();
  if (save.activeBattle) resumeBattle(save.activeBattle);
})();
