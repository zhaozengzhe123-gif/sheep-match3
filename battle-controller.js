(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  function createBattleController(ctx) {
    const { store, session, ui, audio, home, show, syncBgmScene, buildCompanionSwitcher, start, wolfAvatar, getPlayState, helpers } = ctx;
    const { $, modal, node, button, illustrated, avatar, sheepRow } = ui;
    const { owned, captured, grazing, pastureLabel } = helpers;
    const { DATA, Wolf: wolf, Sheep } = game;
    const { SHEEP_CATALOG, WOLF_CONFIG: config, ECONOMY, AFFECTION_CONFIG } = DATA;
    const backHome = () => button('返回牧场', home);

    const pickTarget = () => wolf.pickWolfTarget(SHEEP_CATALOG, session.save.sheepInventory,
      { pastureSlots: session.save.pastureSlots, orchardSlots: session.save.orchardSlots,
        forestSlots: session.save.forestSlots, starlightSlots: session.save.starlightSlots }, config);

    function openTheater(title, content, actions, themeClass = '') {
      for (const layer of content) {
        if (!layer.classList.contains('raid-panel')) layer.setAttribute('aria-hidden', 'true');
      }
      show(title, content, actions);
      modal.classList.remove('is-dismissible');
      $('modalClose').hidden = true;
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
      return picked >= 1 && picked <= 4 ? picked : wolf.chapterForUnlockedLevel(session.save.unlockedLevel);
    }

    function raid() {
      const { pastureBonus } = getPlayState();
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
        flock.sort((a, b) => Number(grazing(b)) - Number(grazing(a)));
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
        const active = Sheep.getActiveCompanion(SHEEP_CATALOG, session.save);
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
      if (!session.save.wolfState.rescueChances) {
        show('营救机会已用完', [node('p', '通关 ' + config.trackGoal + ' 关追踪大灰狼，或击退下次来袭，即可解锁 5 次营救机会。')], [backHome()]);
        return;
      }
      if (lost.length === 1) return showRescueRally(lost[0]);
      show('先营救哪一只？', lost.map(s => sheepRow(s, '营救 ›', () => showRescueRally(s))), [backHome()]);
    }

    function showRescueRally(sheep) {
      const { pastureBonus } = getPlayState();
      const battle = wolf.buildRescueBattle(sheep, config, wolfChapter());
      syncBgmScene('wolf');
      audio.rescueRally();
      const renderTeam = () => {
        const active = Sheep.getActiveCompanion(SHEEP_CATALOG, session.save);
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
        const active = Sheep.getActiveCompanion(SHEEP_CATALOG, session.save);
        const extra = Sheep.getOpeningExtraMoves(active, pastureBonus, 'rescue');
        return extra > 0 ? battle.moves + '+' + extra + ' 步' : battle.moves + ' 步';
      };
      const panel = briefPanel('🐾 带上伙伴 · 营救' + sheep.name, 'gold',
        [['❤️ 狼血量', battle.hp], ['🐾 步数限制', movesText()], ['📐 棋盘', battle.rows + '×' + battle.cols], ['🔑 剩余机会', session.save.wolfState.rescueChances + ' 次']],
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
          node('span', ['🎉', '💕', '✨'][i], 'scene-emote'))));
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

    function battleResult(won, battle) {
      const { level, pastureBonus } = getPlayState();
      battle = battle || level;
      session.interruptedResult = null;
      const points = amount => amount + Math.round(amount * pastureBonus.battlePointsRatio);
      const rewards = { ...config, defenseRewardPoints: points(config.defenseRewardPoints),
        rescueRewardPoints: points(config.rescueRewardPoints) };
      const defense = battle.kind === 'defense';
      const sheep = battle.targetSheep;
      const snatched = !won && battle.hasOwnedSheep ? pickTarget() : null;
      const beforeSave = session.save;
      if (defense) session.save = store.applyDefenseOutcome(snatched?.sheep.id ?? null, won, rewards);
      else session.save = store.applyRescueOutcome(sheep.id, won, rewards);
      const baseCoins = defense ? points(ECONOMY.defenseWinCoins) : points(ECONOMY.rescueWinCoins);
      const coins = Math.round(baseCoins * (battle.rewardCoinMult || 1));
      const bonusWool = won ? (battle.rewardWool || 0) : 0;
      const affectionGain = AFFECTION_CONFIG.rescueWinPoints + (battle.rewardAffectionBonus || 0);
      if (won) {
        session.save = store.addCoins(coins);
        if (bonusWool > 0) session.save = store.addWool(bonusWool);
        if (!defense) session.save = store.addAffection(sheep.id, affectionGain);
      }
      session.harvestGreeting = true;
      if (!level) home();
      const left = session.save.wolfState.rescueChances;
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
        const ret = wolf.describeRescueReturn(beforeSave, session.save, sheep.id);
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
          session.save = store.setActivePasture(ret.pastureId);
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

    return { wolfChapter, raid, rescue, showRescueRally, battleResult };
  }
  game.BattleController = { createBattleController };
})();
