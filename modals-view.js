(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  function createModalsView(ctx) {
    const { store, session, ui, audio, getPasture, home, show, resumeBattle, updateDevStatus, helpers } = ctx;
    const { $, modal, node, button, illustrated, avatar, badge, sheepRow, ico } = ui;
    const { currentPasture, currentPastureSlots, owned, grazing, warehouseSheep, pastureLabel } = helpers;
    const { DATA, Sheep, Shop } = game;
    const { LEVELS, SCORING, SHEEP_CATALOG, ECONOMY } = DATA;
    const backHome = () => button('返回牧场', home);
    const portrait = () => illustrated(DATA.ART.shepherd, '🧑‍🌾', 'shepherd-portrait');
    let ticker;

    function sheepLocation(s) {
      const save = session.save;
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
      const pasture = getPasture();
      const status = syncDailyBadge();
      const rows = [node('small', status.date + ' · 每日零点刷新')];
      function claim(id) {
        const result = id ? store.claimDailyQuest(id) : store.claimDailyBonus();
        session.save = result.save;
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
      const pasture = getPasture();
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
        session.save = result.save;
        home();
        pasture.toast('💾 存档导入成功！');
        if (session.save.activeBattle) resumeBattle(session.save.activeBattle);
      }, 'primary');
      box.append(node('b', '备份当前进度'), out, copy, node('b', '恢复已有进度'), input, restore, feedback);
      show('💾 存档备份', [box], [button('返回图鉴', album), backHome()]);
    }

    function album() {
      const save = session.save;
      const pasture = getPasture();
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
      const grid = node('div', '', 'card-grid album-grid');
      for (const s of SHEEP_CATALOG) {
        const item = save.sheepInventory[s.id];
        const cls = 'entry album-card rarity-' + s.rarity;
        if (!item) {
          const card = node('div', '', cls + ' locked');
          card.append(ico('ico_lock'), node('span', '未相遇 · ' + s.rarityLabel));
          grid.append(card);
          continue;
        }
        const loc = sheepLocation(s);
        const tier = game.Pasture.getAffectionTier(save.sheepAffection[s.id]);
        const crown = tier.level >= DATA.PROFILE_CONFIG.bestFriendBadgeLevel ? ' ' + DATA.PROFILE_CONFIG.bestFriendBadgeIcon : '';
        const card = button('', () => {
          if (item.status === 'captured') return renderSheepProfile(s, { location: 'captured' });
          if (loc.pastureId) return visit(s, loc.index, loc.pastureId);
          visitWarehouse(s);
        }, cls);
        card.append(avatar(s), node('b', Sheep.formatSheepDisplayName(s, save) + crown),
          badge(s), node('small', loc.text + ' · 🏅' + item.rescueBadges));
        grid.append(card);
      }
      const tip = node('p', '每关首次三星可拆🎁惊喜礼盒（金币、羊毛或小羊）。重复三星奖 ' + SCORING.repeatThreeStarBonus +
        ' 积分与 ' + ECONOMY.repeatThreeStarCoins + ' 金币，也可在商店「邀请小羊」直接兑换！');
      show('小羊图鉴', [dossier, grid, tip], [button('查看仓库', openWarehouse), button('邀请小羊', () => pasture.shop('', 'sheep')),
        button('💾 存档备份', openBackupModal), backHome()]);
    }

    function placeGrazingSheep(id, index, pastureId) {
      session.save = store.placeOnPasture(id, index, pastureId);
      if (!session.save.onboarding?.dismissed && !session.save.onboarding?.harvested) session.save = store.markAllWoolReady();
    }

    function swapIntoPasture(sheep, pastureId = currentPasture()) {
      const save = session.save;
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

    function renderSheepProfile(sheep, profileCtx) {
      const save = session.save;
      const pasture = getPasture();
      const grazingHere = profileCtx.location === 'pasture';
      const captured = profileCtx.location === 'captured';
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
      if (!captured) head.append(edit);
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
        session.save = result.save;
        if (!result.ok) return home();
        renderSheepProfile(sheep, profileCtx);
      }
      editor.onsubmit = e => { e.preventDefault(); rename(input.value); };
      const submit = node('button', '保存', 'primary');
      const clear = button('清空', () => rename(''));
      const cancel = button('取消', () => toggleEditor(false));
      clear.type = cancel.type = 'button';
      editor.append(input, submit, clear, cancel);

      const portraitEl = node('div', '', 'profile-portrait' + (tier.aura ? ' aura-' + tier.aura : ''));
      portraitEl.append(avatar(sheep));
      const intro = node('div', '', 'profile-intro');
      const skill = node('div', '');
      skill.append(node('b', sheep.skill.name), node('small', sheep.skill.desc));
      intro.append(portraitEl, skill);
      const grid = node('div', '', 'sheep-archive-grid');
      const friend = profile.bestFriend;
      for (const [label, value] of [
        ['性格', profile.personalityName],
        ['当前心情', grazingHere ? profile.moodIcon + ' ' + profile.moodLabel : captured ? '等待营救' : '😴 仓库休息'],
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
      if (captured) {
        actions.push(button('返回图鉴', album));
      } else if (grazingHere) {
        if (save.activeSheepId === sheep.id) head.append(node('small', '★ 当前出战中', 'deployed'));
        else actions.push(button('设为出战伙伴', () => { store.setActiveSheep(sheep.id); home(); }, 'primary'));
        actions.push(button('移回仓库', () => { store.recallToWarehouse(sheep.id); home(); }),
          button('换一只羊', () => picker(profileCtx.index, profileCtx.pastureId)));
      } else {
        const freeSlot = currentPastureSlots().indexOf(null);
        const pName = pastureLabel(profileCtx.pastureId);
        actions.push(freeSlot !== -1
          ? button('放到' + pName, () => { placeGrazingSheep(sheep.id, freeSlot, profileCtx.pastureId); home(); }, 'primary')
          : button('替换' + pName + '中的羊', () => swapIntoPasture(sheep, profileCtx.pastureId), 'primary'),
          button('返回仓库', () => openWarehouse()));
      }
      show(profile.displayName, info, [...actions, backHome()], true);
    }

    function visitWarehouse(sheep) {
      renderSheepProfile(sheep, { location: 'warehouse', pastureId: currentPasture() });
    }

    function stopTicker() {
      clearInterval(ticker);
      ticker = null;
    }

    function startTicker() {
      if (!ticker && !document.hidden && !$('homeView').hidden) ticker = setInterval(updateTimers, 1000);
    }

    function updateTimers() {
      if (document.hidden || $('homeView').hidden) return stopTicker();
      const pasture = getPasture();
      const now = Date.now(), visitData = session.save.shepherdVisit;
      const special = modal.open && modal.querySelector('#shepherdCountdown');
      const regular = modal.open && modal.querySelector('#shopCountdown');
      const active = Shop.isShepherdActive(visitData, now);
      if (!active && visitData) {
        session.save = store.clearShepherdVisit();
        updateDevStatus();
      }
      const departed = pasture.syncShepherdTimer();
      if (active && special) special.textContent = Shop.formatCountdown(visitData.expiresAt - now);
      if (!active && special) home();
      if (departed || (!active && visitData)) pasture.toast('神秘牧羊人背起行囊继续远行啦！');
      if (regular) {
        if (Shop.isRotationExpired(session.save.shopRotation, now)) return pasture.shop('新一批商品已到', regular.dataset.tab);
        regular.textContent = Shop.formatCountdown(session.save.shopRotation.expiresAt - now);
      }
      if (active || regular) startTicker();
      else stopTicker();
    }
    document.addEventListener('visibilitychange', updateTimers);

    function placeOwned(id) {
      const pId = currentPasture();
      const pasture = getPasture();
      const point = game.Pasture.findOpenDecorSpot(id, session.save.decorPlacedByPasture[pId]);
      session.save = store.placeDecoration(id, point.x, point.y, pId);
      home();
      pasture.placed({ id, ...point });
    }

    function openShepherdShop(message = '') {
      const save = session.save;
      const pasture = getPasture();
      const visitData = save.shepherdVisit;
      if (!Shop.isShepherdActive(visitData, Date.now())) {
        store.clearShepherdVisit();
        return home();
      }
      const welcome = node('div', '', 'shepherd-welcome');
      welcome.append(portrait(), node('span', visitData.greeting));
      const timer = node('div', '⏳ 停留剩余 ', 'shop-timer-bar');
      const clock = node('span', Shop.formatCountdown(visitData.expiresAt - Date.now()));
      clock.id = 'shepherdCountdown';
      timer.append(clock);
      const balance = node('p', '🪙 ' + save.coins + '　', 'balance');
      balance.append(pasture.woolVisual(), ' ' + save.wool + '　' + message);
      const grid = node('div', '', 'card-grid shop-grid');
      const rows = visitData.offers.map(o => {
        const sheep = o.kind === 'sheep' ? SHEEP_CATALOG.find(s => s.id === o.itemId) : null;
        const decor = o.kind === 'decor' ? DATA.DECORATIONS.find(d => d.id === o.itemId) : null;
        const purchased = visitData.purchasedIds.includes(o.offerId);
        const ownedItem = sheep ? save.sheepInventory[o.itemId] : decor && save.decorOwned.includes(o.itemId);
        const row = node('div', '', 'shop-row story-card' + (sheep ? ' rarity-' + sheep.rarity : '') +
          (decor?.hidden ? ' is-hidden-decor' : '') + (purchased || ownedItem ? ' is-owned' : ''));
        const visual = sheep ? avatar(sheep) : decor ? illustrated(decor.imageUrl, decor.icon, 'decor-visual') :
          node('span', o.grantCoins ? '🪙' : '🎁', 'decor-visual');
        const info = node('div', '', 'card-copy');
        info.append(node('b', sheep?.name || decor?.name || o.label),
          node('small', sheep?.skill.desc || decor?.desc || o.desc));
        if (o.discount < 1) info.append(pasture.shopPrice(o.origCoins, o.origWool, true));
        info.append(pasture.shopPrice(o.coins, o.wool));
        const actions = node('div', '', 'shop-actions');
        if (purchased || ownedItem) {
          actions.append(node('span', purchased ? '已购' : '已拥有', 'exchange-badge'));
          if (decor && purchased) {
            if (!save.decorPlacedByPasture[currentPasture()].some(p => p.id === decor.id))
              actions.append(button('立即摆放', () => placeOwned(decor.id), 'primary'));
            actions.append(button('去仓库摆放', () => openWarehouse('decor')));
          }
        } else actions.append(button('立即换购', () => {
          const result = store.buyShepherdOffer(o.offerId);
          session.save = result.save;
          if (result.ok && sheep) audio.giftOpen(true);
          pasture.wallet();
          openShepherdShop(result.ok ? '换购成功' : result.reason);
        }, 'primary'));
        row.append(node('span', o.tag, 'offer-tag card-badge'), visual, info, actions);
        return row;
      });
      grid.append(...rows);
      show('神秘牧羊人', [welcome, timer, balance, grid], [backHome()]);
      startTicker();
    }

    function openWarehouse(tab = 'sheep') {
      const save = session.save;
      const pasture = getPasture();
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
          const row = node('div', '', 'shop-row story-card is-owned' + (d.hidden ? ' is-hidden-decor' : ''));
          const info = node('div', '', 'card-copy');
          info.append(node('b', d.name));
          if (d.hidden) row.append(node('span', '✨ 隐藏限定', 'hidden-badge card-badge'));
          const onStage = save.decorPlacedByPasture[pId].some(p => p.id === d.id);
          info.append(node('small', pName + (onStage ? ' · 已摆放' : ' · 未摆放'), 'decor-status'));
          const actions = node('div', '', 'shop-actions');
          actions.append(onStage ? button('收起', () => { store.removeDecoration(d.id, pId); home(); }) :
            button('摆放', () => placeOwned(d.id), 'primary'));
          row.append(illustrated(d.imageUrl, d.icon, 'decor-visual'), info, actions);
          return row;
        });
        if (!rows.length) return show('牧场仓库', [tabs, button('前往牧场商店 ›', () => pasture.shop())], [backHome()]);
        const grid = node('div', '', 'card-grid shop-grid decor-grid');
        grid.append(...rows);
        return show('牧场仓库', [tabs, grid], [backHome()]);
      }
      const grazingCount = slots.filter(Boolean).length;
      const freeSlot = slots.indexOf(null);
      const content = [node('p', resting.length
        ? '当前共有 ' + resting.length + ' 只小羊在仓库休息（' + pName + ' ' + grazingCount + ' / ' + slots.length + '）'
        : owned().length ? '仓库里现在没有休息的小羊，大家都在牧场晒太阳啦！'
          : '还没有小羊，去闯关开礼盒或攒资源邀请第一只小羊吧！', 'warehouse-summary')];
      if (resting.length) {
        const grid = node('div', '', 'card-grid warehouse-grid');
        resting.forEach(s => {
          const row = node('div', '', 'warehouse-row rarity-' + s.rarity);
          const mainBtn = button('', () => visitWarehouse(s), 'warehouse-main');
          const info = node('div', '');
          const title = node('div', '', 'warehouse-title');
          title.append(node('b', Sheep.formatSheepDisplayName(s, save)), badge(s));
          info.append(title, node('small', s.skill.name + ' · ' + s.skill.desc));
          mainBtn.append(avatar(s), info);
          const quick = freeSlot !== -1
            ? button('放到' + pName + ' ›', () => { placeGrazingSheep(s.id, freeSlot, pId); home(); }, 'primary')
            : button('替换上场 ›', () => swapIntoPasture(s, pId), 'primary');
          row.append(mainBtn, quick);
          grid.append(row);
        });
        content.push(grid);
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

    return {
      sheepLocation, syncDailyBadge, openDailyQuests, openBackupModal, album,
      placeGrazingSheep, swapIntoPasture, renderSheepProfile, visitWarehouse,
      stopTicker, startTicker, updateTimers, placeOwned, openShepherdShop,
      openWarehouse, picker, visit
    };
  }
  game.ModalsView = { createModalsView };
})();
