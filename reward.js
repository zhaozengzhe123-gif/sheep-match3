(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  function createRewardView(ctx) {
    const { store, session, ui, audio, getPasture, home, show, start, placeGrazingSheep, getPlayState, helpers } = ctx;
    const { $, modal, motion, node, button, illustrated, avatar, badge, stars } = ui;
    const { owned, grazing, allPastureSlots, currentPasture, currentPastureSlots, tileIcon } = helpers;
    const { DATA, Engine: engine, Wolf: wolf, Sheep, Shop } = game;
    const { LEVELS, TILES, SCORING, SHEEP_CATALOG, WOLF_CONFIG: config, ECONOMY, AFFECTION_CONFIG } = DATA;
    const backHome = () => button('返回牧场', home);

    function openGiftModal(title, reward, onDone, starter = null) {
      const pasture = getPasture();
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
      const pasture = getPasture();
      const milestones = DATA.STAR_MILESTONES;
      const rail = node('div', '', 'milestone-rail');
      const fill = node('div', '', 'milestone-rail-fill');
      rail.setAttribute('aria-hidden', 'true');
      const next = milestones.findIndex(ms => totalStars < ms.stars);
      const previous = milestones[next - 1]?.stars || 0;
      // The first tick is half a column from the edge. Subsequent ticks are one column apart.
      const position = next === -1 ? milestones.length - .5 : next === 0
        ? .5 * totalStars / milestones[0].stars
        : next - .5 + (totalStars - previous) / (milestones[next].stars - previous);
      fill.style.width = (100 * position / (milestones.length - .5)) + '%';
      rail.append(fill);
      $('milestones').replaceChildren(rail, ...milestones.map(ms => {
        const claimed = session.save.claimedMilestones.includes(ms.stars);
        const ready = !claimed && totalStars >= ms.stars;
        const cls = 'milestone-pill' + (claimed ? ' claimed' : ready ? ' ready' : '');
        const btn = button('', () => {
          if (claimed || !ready) return;
          const res = store.claimMilestone(ms.stars);
          if (!res.ok) return;
          session.save = res.save;
          pasture.wallet();
          if (ms.guaranteedSheep && owned().length < SHEEP_CATALOG.length) {
            const reward = engine.drawGiftBoxReward(SHEEP_CATALOG, session.save.sheepInventory, DATA.GIFT_BOX_CONFIG,
              Math.random, { guaranteedSheep: true });
            if (reward.kind === 'sheep') session.save = store.unlockSheep(reward.sheep.id);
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
        const tick = node('span', '', 'milestone-tick' + (ms.guaranteedSheep && !claimed ? ' is-gift' : ''));
        tick.append(ui.ico(claimed ? 'ico_check' : ms.guaranteedSheep ? 'ico_gift' : 'ico_star'));
        btn.append(tick, node('span', ms.stars + '★'));
        btn.title = ms.label;
        btn.disabled = !ready;
        return btn;
      }));
    }

    function renderDailyChallengeBtn() {
      const btn = $('dailyChallengeBtn');
      if (!btn) return;
      const today = store.getTodayKey();
      const dc = session.save.dailyChallenge?.date === today
        ? session.save.dailyChallenge
        : { date: today, cleared: false, bestScore: 0, bestStars: 0 };
      const rw = DATA.DAILY_CHALLENGE_REWARD;
      btn.classList.toggle('is-cleared', Boolean(dc.cleared));
      const left = node('span', '', 'dc-left');
      const title = node('b', '');
      title.append(ui.ico('ico_spark'), ' 每日挑战（' + today.slice(5) + '）');
      const status = node('small', '');
      if (dc.cleared) status.append(ui.ico('ico_check'), ' 已通关 · 最高 ' + dc.bestScore + ' 分 ' + '★'.repeat(dc.bestStars));
      else status.append('首通奖 ', ui.ico('ico_coin'), String(rw.coins), ' · ',
        getPasture().woolVisual(), String(rw.wool), ' · ', ui.ico('ico_hammer'), String(rw.boosters?.hammer || 1));
      left.append(title, status);
      btn.replaceChildren(left, node('span', dc.cleared ? '刷高分 ›' : '挑战 ›', 'dc-cta'));
      btn.onclick = () => {
        if (getPlayState().state !== 'idle') return;
        const daily = engine.buildDailyChallenge(store.getTodayKey(), TILES);
        start({ ...daily, kind: 'level', isDaily: true });
      };
    }

    function finishLevel(slotSheep, opts = {}) {
      const pasture = getPasture();
      const sheep = Array.isArray(slotSheep) ? slotSheep : [slotSheep];
      for (const s of sheep) {
        if (!s || grazing(s)) continue;
        const free = currentPastureSlots().indexOf(null);
        if (free === -1) break;
        session.save = store.placeOnPasture(s.id, free, currentPasture());
      }
      if (opts.immediateWool || (!session.save.onboarding?.dismissed && !session.save.onboarding?.harvested && allPastureSlots().some(Boolean))) {
        session.save = store.markAllWoolReady();
        session.harvestGreeting = false;
      }
      if (opts.skipEvents) return home();
      let found = false;
      if (opts.levelCleared) {
        const tracked = store.advanceWolfTrack(config);
        session.save = tracked.save;
        found = tracked.found;
      }
      const trigger = !found && wolf.shouldTriggerRaid(session.save, SHEEP_CATALOG, config);
      session.save = store.tickWolfCooldown();
      const arrives = !found && !trigger && Shop.shouldTriggerShepherd(session.save, DATA.SHEPHERD_CONFIG, Date.now());
      if (!trigger) session.save = arrives ? store.spawnShepherdVisit() : store.tickShepherdCooldown();
      session.pendingRaid = trigger;
      home();
      if (found) pasture.toast('🐾 顺着脚印找到大灰狼啦！已刷新 5 次营救机会，点击大灰狼发起营救！');
      else if (arrives) pasture.toast('神秘牧羊人走进牧场啦！点点他看看带了什么好东西～');
    }

    function levelResult() {
      const { level, goalProgress, moves, score, baseScore, companion } = getPlayState();
      const complete = engine.areGoalsComplete(goalProgress);
      const moveBonusTotal = complete ? moves * SCORING.moveBonus : 0;
      const finalScore = score + moveBonusTotal;
      const n = engine.computeLevelStars(finalScore, level, complete);
      if (n) audio.win(); else audio.lose();
      const prevStreak = session.save.winStreak || 0;
      const dailyRes = level.isDaily ? store.recordDailyChallengeResult(finalScore, n, DATA.DAILY_CHALLENGE_REWARD, level.dateKey) : null;
      if (dailyRes) session.save = dailyRes.save;
      else session.save = store.recordLevelResult(level.id, n, LEVELS.length);
      session.harvestGreeting = true;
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
        session.save = store.addCoins(coins);
        content.push(node('p', '获得 🪙 +' + coins + (bossBonus ? '（含章末 +' + bossBonus + '）' : ''), 'reward'));
        if (companion) {
          session.save = store.addAffection(companion.id, AFFECTION_CONFIG.levelWinPoints);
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
              : (dailyRes.isNewBest ? '🏆 刷新今日最高分：' + finalScore + ' 分！' : '今日最高分：' + session.save.dailyChallenge.bestScore + ' 分');
          content.push(node('p', msg, 'reward'));
          if (companion) {
            session.save = store.addAffection(companion.id, AFFECTION_CONFIG.levelWinPoints);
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
        const nextTier = engine.getWinStreakTier(session.save.winStreak, DATA.WIN_STREAK_CONFIG);
        content.push(node('p', '🔥 连胜星火 ×' + session.save.winStreak + (nextTier ? ' · 下局' + nextTier.label : ''), 'streak-result'));
      } else if (prevStreak >= 1) {
        content.push(node('small', '原 ' + prevStreak + ' 连胜星火已熄灭，下一局重新点亮！', 'streak-lost'));
      }
      let claimedStarter = null;
      if (complete && level.id === DATA.ONBOARDING_CONFIG.starterLevelId && !session.save.starterSheepClaimed) {
        const starter = Sheep.pickStarterSheep(SHEEP_CATALOG, DATA.ONBOARDING_CONFIG);
        const starterClaim = starter ? store.claimStarterSheep(starter.id) : { claimedNow: false, save: session.save };
        session.save = starterClaim.save;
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
        session.save = claim.save;
        if (claim.claimedNow) {
          const reward = engine.drawGiftBoxReward(SHEEP_CATALOG, session.save.sheepInventory, DATA.GIFT_BOX_CONFIG, Math.random);
          if (reward.kind === 'sheep') {
            session.save = store.unlockSheep(reward.sheep.id);
          } else {
            if (reward.coins) session.save = store.addCoins(reward.coins);
            if (reward.wool) session.save = store.addWool(reward.wool);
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
          session.save = store.addCoins(ECONOMY.repeatThreeStarCoins);
          content.push(node('p', '本关首三星礼盒已领过 · 重复三星奖励 +' + SCORING.repeatThreeStarBonus +
            ' 积分 · 🪙 +' + ECONOMY.repeatThreeStarCoins, 'reward'));
        }
      }
      show(!n ? '还差一点，再试试吧' : level.id === LEVELS.length ? '全部通关！' : '第 ' + level.id + ' 关通过！', content, actions, n > 0);
    }

    return { openGiftModal, renderMilestones, renderDailyChallengeBtn, finishLevel, levelResult };
  }
  game.Reward = { createRewardView };
})();
