(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  function createGameController(ctx) {
    const { store, session, ui, audio, getPasture, home, syncBgmScene, closeBonusPopover, stopTicker,
      makeHeadshot, tileVisual, crateVisual, mudVisual, iceVisual, fenceVisual, wolfAvatar, wolfHit, clearWolfHitTimer,
      battleResult, levelResult, mobile, helpers } = ctx;
    const { $, modal, motion, node, avatar, enterView } = ui;
    const { captured, labels } = helpers;
    const { DATA, Engine: engine, Wolf: wolf, Sheep } = game;
    const { TILES, SCORING, SHEEP_CATALOG, WOLF_CONFIG: config } = DATA;

    const grid = $('grid'), effects = $('effects'), playArea = grid.parentElement;
    const boardTray = $('boardTray'), combatHud = $('combatHud');
    const wait = ms => new Promise(done => setTimeout(done, ms));
    const specialNames = { row:'横消', col:'竖消', bomb:'炸弹', bigBomb:'大炸弹', rainbow:'彩虹球' };
    const specialTips = {
      row:'消除后清整行', col:'消除后清整列', bomb:'消除后炸开 3×3 区域',
      bigBomb:'消除后炸开 5×5 区域', rainbow:'和相邻图块交换，清除该颜色'
    };
    const comboNames = {
      color:'同色消除', doubleRainbow:'全盘清除', rainbowLine:'彩虹直线', rainbowBomb:'彩虹轰炸',
      cross:'十字冲击', lineBomb:'宽十字冲击', doubleBomb:'双弹爆破'
    };
    const burstPalette = {
      leaf: '#74c655', apple: '#ff7066', bell: '#f4b93b', yarn: '#b584f6',
      star: '#59b8ff', berry: '#ff7aa8', rainbow: '#ffcf56'
    };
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

    let state = 'idle', level, types, board, score, moves, hp, selected, pointer;
    let goalProgress = [], currentSpawnBias = null, battleRuntime = null;
    let refill, defaultTip, companion, skillRuntime, initialMoves, baseScore;
    let boosterUses = { hammer: 0, shuffle: 0, extraMoves: 0 }, hammerArmed = false;
    let hintTimer, shakeTimer, resumeTimer, speechTimer, reactTimer;
    let recentCheers = [], lowMovesCheered = false, portraitKey = '', lastTraySig = '';
    let idleCheerCooldownUntil = 0, hintShownForTurn = false, criticalMovesNudged = false, invalidStreak = 0;

    const cell = p => grid.children[p.row * level.cols + p.col];
    const piece = p => cell(p).querySelector('.piece');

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
        const badgeEl = node('span', '点我✦', 'portrait-badge');
        badgeEl.hidden = true;
        btn.replaceChildren(crop, badgeEl);
      }
      const badgeEl = btn.querySelector('.portrait-badge');
      if (badgeEl) badgeEl.hidden = !ready;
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
      const shortName = Sheep.formatSheepShortName(companion, session.save);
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

    function matchesGoalTarget(tile, goal) {
      if (tile.void || tile.blocked) return false;
      if (goal.type === 'collect') return !tile.crate && tile.type === goal.tile;
      return tile[goal.type] > 0 && (goal.type !== 'mud' || !tile.crate);
    }

    let spotlightTimer;
    function highlightGoalTargets(goal) {
      if (state !== 'idle') return;
      clearTimeout(spotlightTimer);
      grid.querySelectorAll('.goal-spotlight').forEach(el => el.classList.remove('goal-spotlight'));
      const targets = Array.from(grid.children).filter((_, index) =>
        matchesGoalTarget(board[Math.floor(index / level.cols)][index % level.cols], goal));
      targets.forEach(el => el.classList.add('goal-spotlight'));
      spotlightTimer = setTimeout(() => targets.forEach(el => el.classList.remove('goal-spotlight')), 1500);
      audio.select();
      $('turnReport').textContent = '已高亮棋盘上 ' + targets.length + ' 处目标';
    }

    function hud(currentBoard = board) {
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
        const hpWidth = hp / level.hp * 100 + '%';
        $('hpFill').style.width = hpWidth;
        $('hpGhost').style.width = hpWidth;
        const traits = [];
        if (level.hasWeakness && battleRuntime?.weakTile) {
          const weakDef = TILES.find(t => t.id === battleRuntime.weakTile);
          const pill = node('span', '', 'wolf-trait trait-weak');
          pill.append('🎯 弱点 ', weakDef ? tileVisual(weakDef) : battleRuntime.weakTile,
            ' ×1.5 · 剩' + battleRuntime.weakMovesLeft + '步');
          traits.push(pill);
        }
        if (level.hasShield) {
          const leftCrates = wolf.countShieldCrates(currentBoard);
          traits.push(leftCrates > 0
            ? node('span', '🛡️ 护盾 ' + leftCrates + '层 (-25%)', 'wolf-trait trait-shield')
            : node('span', '💥 已破甲 (+35%)', 'wolf-trait trait-broken'));
        }
        if (level.hasCage) {
          const leftCage = wolf.countCageLayers(currentBoard);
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
      const pity = engine.getSpawnBias(goalProgress, session.save.levelFailStreak[level.id] || 0, DATA.PITY_CONFIG);
      currentSpawnBias = Sheep.mergeSpawnBias(pity, companion, goalProgress);
      $('pityBadge').hidden = !pity;
      $('goalBar').replaceChildren(...goalProgress.map(g => {
        const left = Math.max(0, g.target - g.current);
        const done = left === 0;
        const chip = node('button', '', done ? 'goal done' : 'goal');
        chip.type = 'button';
        chip.disabled = done;
        if (!done) chip.onclick = () => highlightGoalTargets(g);
        chip.dataset.goalKey = g.type === 'collect' ? 'collect:' + g.tile : g.type;
        const goalName = g.type === 'mud' ? '泥潭' : g.type === 'crate' ? '蜜果筐' : g.type === 'ice' ? '霜雪冰封' : labels[TILES.findIndex(t => t.id === g.tile)];
        chip.setAttribute('aria-label', goalName + ' ' + g.current + '/' + g.target);
        chip.title = goalName + ' ' + g.current + '/' + g.target;
        const icon = g.type === 'mud' ? mudVisual() :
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
        mark.setAttribute('aria-label', i ? (i + 1) + '星 ' + n + '分' : '完成任务得一星');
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
      const isShaped = data.some(line => line.some(t => t.void));
      const tiles = data.flat();
      const lastTargetIndices = new Set();
      if (level.kind === 'level') {
        for (const goal of goalProgress) {
          if (goal.type === 'collect' || goal.current >= goal.target) continue;
          const matches = tiles.filter(tile => matchesGoalTarget(tile, goal));
          if (matches.length === 1) lastTargetIndices.add(tiles.indexOf(matches[0]));
        }
      }
      const traySig = isShaped ? rowsLen + '×' + colsLen + ':' + tiles.map(t => t.void ? 1 : 0).join('') : '';
      grid.classList.toggle('shaped', isShaped);
      boardTray.hidden = !isShaped;
      if (traySig !== lastTraySig) {
        boardTray.replaceChildren(...(isShaped ? tiles.map(t => node('div', '', t.void ? 'tray-void' : 'tray-cell')) : []));
        lastTraySig = traySig;
      }
      grid.replaceChildren(...tiles.map((tile, index) => {
        const el = node('button', '', 'tile');
        el.dataset.index = index;
        if (lastTargetIndices.has(index)) el.classList.add('last-target');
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
        if (tile.mud > 0) {
          el.classList.add(tile.mud >= 2 ? 'mud2' : 'mud1');
          const mud = mudVisual();
          mud.setAttribute('aria-hidden', 'true');
          el.append(mud);
        }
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
        if (tile.mud >= 2) el.append(node('i', '2', 'mud-pip'));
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
      for (const [id, btn, icon] of [
        ['hammer', $('useHammer'), 'ico_hammer'],
        ['shuffle', $('useShuffle'), 'ico_pinwheel'],
        ['extraMoves', $('useExtraMoves'), 'ico_candy']
      ]) {
        const def = DATA.BOOSTERS[id], stock = session.save.boosters[id], used = boosterUses[id];
        btn.replaceChildren(ui.ico(icon), id === 'extraMoves' ? '+3' : '');
        if (stock > 0) btn.append(' ×' + stock);
        else btn.append(' ' + def.coins, ui.ico('ico_coin'));
        btn.setAttribute('aria-label', def.name + (stock > 0 ? ' 剩余 ' + stock + ' 个' : ' ' + def.coins + ' 金币 ' + def.wool + ' 羊毛'));
        btn.title = def.desc + (stock > 0 ? '' : '（消耗 ' + def.coins + '🪙 ' + def.wool + '🧶）') + ' · 本局已用 ' + used + '/' + def.maxPerGame;
        btn.disabled = state !== 'idle' || used >= def.maxPerGame ||
          (id === 'shuffle' && !canShuffle) ||
          (!stock && (session.save.coins < def.coins || session.save.wool < def.wool));
      }
    }

    function spendBooster(id) {
      if (state !== 'idle' || !level || level.kind === 'practice' || boosterUses[id] >= DATA.BOOSTERS[id].maxPerGame) return false;
      deselect();
      const res = store.consumeBooster(id);
      session.save = res.save;
      if (res.ok) boosterUses[id]++;
      getPasture().wallet();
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
      if (['defense', 'rescue'].includes(level.kind)) checkpoint({ board, steps: [] });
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
      if (['defense', 'rescue'].includes(level.kind)) checkpoint({ board, steps: [] });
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
      if (e?.target?.closest?.('#companionBar, .play-tools, #devPlay, #goalBar')) return;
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
          for (const p of [best.a, best.b]) cell(p).classList.add('hint-move');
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
      $('restart').disabled = busy || !['level', 'practice'].includes(level.kind);
      $('prevLesson').disabled = $('nextLesson').disabled = $('lesson').disabled = busy;
    }

    function practiceBoard(lesson) {
      const layout = ['1034320', '4321341', '1233403', '2423200', '1404043', '0023132', '2320304'];
      const demo = layout.map((row, r) => [...row].map((i, c) =>
        ({ uid: r * 7 + c + 1, type: TILES[i].id, special: null, mud: 0 })));
      if (lesson.shape) {
        const shapeType = TILES[5].id;
        demo[2][3].type = shapeType;
        for (const c of lesson.shape) demo[3][c].type = shapeType;
        if (lesson.stem) demo[4][3].type = demo[5][3].type = shapeType;
      } else {
        lesson.pair.forEach((special, i) => {
          const tile = demo[3][2 + i];
          tile.special = special;
          if (special === 'rainbow') tile.type = 'rainbow';
        });
      }
      return demo;
    }

    function practiceRefill() {
      let seed = 5;
      return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    }

    function practice(index) {
      if (state !== 'idle') return;
      const id = (index + lessons.length) % lessons.length;
      start({ kind: 'practice', id, rows: 7, cols: 7, tileCount: 6 });
    }
    $('lesson').replaceChildren(...lessons.map((item, i) => new Option((i + 1) + ' · ' + item.name, i)));
    $('practice').onclick = () => practice(0);
    $('lesson').onchange = e => practice(Number(e.target.value));
    $('prevLesson').onclick = () => practice(level.id - 1);
    $('nextLesson').onclick = () => practice(level.id + 1);

    function startLevel(item) {
      if (state !== 'idle' || item.id > session.save.unlockedLevel) return;
      const guide = session.save.onboarding;
      if (!guide.dismissed && !guide.battledWithCompanion && guide.petted && guide.harvested &&
          Sheep.getActiveCompanion(SHEEP_CATALOG, session.save)) {
        session.save = store.updateOnboarding({ battledWithCompanion: true });
      }
      start({ ...item, kind: 'level' });
    }

    function start(item, snapshot = null) {
      if (state === 'resolving') return;
      const pasture = getPasture();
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
      companion = demo ? null : Sheep.getActiveCompanion(SHEEP_CATALOG, session.save);
      if (!snapshot && !demo && companion) session.save = store.recordSheepBattle(companion.id);
      skillRuntime = Sheep.createSkillRuntime(companion);
      if (snapshot && skillRuntime) {
        skillRuntime.uses = snapshot.skillUses;
        skillRuntime = Sheep.chargeSkill(skillRuntime, snapshot.skillCharge);
      }
      initialMoves = snapshot?.initialMoves ?? (demo ? 0 :
        level.moves + Sheep.getOpeningExtraMoves(companion, session.pastureBonus, level.kind));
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
      if (normal && !item.isDaily && !snapshot && session.save.winStreak >= 1) {
        streakBonus = engine.applyWinStreakBoosters(board, session.save.winStreak, DATA.WIN_STREAK_CONFIG, Math.random);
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
      playEl.classList.toggle('is-wolf-battle', !normal && !demo);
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
      clearWolfHitTimer();
      combatHud.classList.remove('boss-hit', 'boss-crit', 'shield-shatter', 'cage-shatter');
      combatHud.querySelectorAll('.shatter-banner, .damage').forEach(el => el.remove());
      $('hpGhost').style.width = '100%';
      $('wolfFace').replaceChildren();
      if (!normal && !demo) $('wolfFace').append(wolfAvatar());
      combatHud.hidden = $('target').hidden = normal || demo;
      $('modeTitle').textContent = demo ? '特效练习' : normal ? (item.isDaily ? '🌟 ' + item.name : '第 ' + item.id + ' 关 · ' + item.name) :
        (item.wolfIcon || '🐺') + ' ' + (item.wolfTitle || '大灰狼') + ' · ' + (item.kind === 'defense' ? '防守战' : '营救战');
      const modeDesc = item.battleMode === 'shield_counter' ? '第' + item.chapter + '章 · 破盾反击 · ' + item.rows + '×' + item.cols :
        item.battleMode === 'cage_rescue' ? '第' + item.chapter + '章 · 破笼营救 · ' + item.rows + '×' + item.cols : '特效暴击 · 连消增伤';
      $('mechanic').textContent = demo ? '不限步 · 不计入存档' : normal ? item.difficultyLabel + ' · ' + item.rows + '×' + item.cols : modeDesc;
      if (initialMoves > level.moves) $('mechanic').textContent += ' · +' + (initialMoves - level.moves) + ' 步';
      if (streakBonus?.tier) $('mechanic').textContent += ' · 🔥' + session.save.winStreak + '连胜';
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
      if (!combatHud.hidden) combatHud.classList.add('hp-reset');
      hud();
      if (!combatHud.hidden) {
        void combatHud.offsetWidth;
        combatHud.classList.remove('hp-reset');
      }
      render(board);
      if (streakBonus?.planted?.length) {
        for (const p of streakBonus.planted) cell(p)?.classList.add('new-special', 'streak-planted');
        $('toast').textContent = '🔥 ' + session.save.winStreak + ' 连胜星火！' + streakBonus.tier.label;
        $('toast').hidden = false;
        resumeTimer = setTimeout(() => { $('toast').hidden = true; }, 1900);
      }
      if (demo) {
        $('lesson').value = String(level.id);
        $('lessonTip').textContent = lesson.text;
        const first = lesson.shape ? { row: 2, col: 3 } : { row: 3, col: 2 };
        cell(first).classList.add('example');
        cell({ row: 3, col: 3 }).classList.add('example');
      }
      setBusy(false);
      syncBgmScene();
      if (!demo && companion) speakCompanion(normal ? 'start' : 'wolfStart', 'cheer');
      enterView(playEl);
      playEl.scrollTop = 0;
      window.scrollTo({ top: 0, behavior: 'auto' });
    }

    async function animateSwap(a, b, valid) {
      if (motion.matches) return wait(40);
      const duration = valid ? 170 : 270;
      for (const [from, to] of [[a, b], [b, a]]) {
        const el = piece(from);
        const dx = cell(to).offsetLeft - cell(from).offsetLeft;
        const dy = cell(to).offsetTop - cell(from).offsetTop;
        const translate = (x, y) => 'translate(' + x + 'px,' + y + 'px)';
        const frames = valid ? [
          { transform: 'none' },
          { transform: translate(dx / 2, dy / 2 - 5) + ' scale(1.07)', offset: .5 },
          { transform: translate(dx, dy) }
        ] : [
          { transform: 'none', easing: 'ease-out' },
          { transform: translate(dx, dy) + ' scale(1.04)', offset: .4, easing: 'ease-in-out' },
          { transform: translate(-dx * .09, -dy * .09) + ' scale(.96)', offset: .78, easing: 'ease-out' },
          { transform: 'none' }
        ];
        el.style.zIndex = 4;
        el.animate(frames, { duration, fill: valid ? 'forwards' : 'none' });
      }
      await wait(duration + 10);
      if (!valid) for (const p of [a, b]) piece(p).style.zIndex = '';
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
        ring.style.width = (2 * p.radius + 1) * pitch + 'px';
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
        piece(p)?.animate([{ transform: 'scale(1)', opacity: 1, easing: 'ease-out' },
          { transform: 'scale(1.18)', opacity: 1, offset: .38, easing: 'ease-in' },
          { transform: 'scale(.2)', opacity: 0 }], { duration: 200, fill: 'forwards' });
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
      for (const [hits, selector] of [[step.crateCleared, '.crate-art'], [step.iceCleared, '.ice-art'], [step.mudCleared, '.mud-art']]) {
        for (const p of hits) {
          cell(p).querySelector(selector)?.animate([
            { transform: 'none' }, { transform: 'translateX(-2px) rotate(-3deg)' },
            { transform: 'translateX(2px) rotate(3deg)' }, { transform: 'none' }
          ], { duration: 180, easing: 'ease-out' });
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
        const icon = hit.type === 'mud' ? mudVisual() :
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

    function showShatter(className, message) {
      const banner = node('span', message, 'shatter-banner');
      combatHud.classList.add(className);
      combatHud.append(banner);
      setTimeout(() => {
        if (!banner.isConnected) return;
        combatHud.classList.remove(className);
        banner.remove();
      }, 1050);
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
        step = { ...step, score: Math.round(step.score * Sheep.getScoreMultiplier(companion, session.pastureBonus)) };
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
        combatHud.append(popup);
        setTimeout(() => popup.remove(), 800);
        if (level.hasShield) {
          const prevShieldCrates = wolf.countShieldCrates(step.before);
          const nowShieldCrates = wolf.countShieldCrates(step.board);
          if (prevShieldCrates > 0 && nowShieldCrates === 0) showShatter('shield-shatter', '💥 破盾！增伤+35%');
        }
        if (level.hasCage) {
          const prevCageLayers = wolf.countCageLayers(step.before);
          const nowCageLayers = wolf.countCageLayers(step.board);
          if (prevCageLayers > 0 && nowCageLayers === 0) showShatter('cage-shatter', '🔓 牢笼已破！');
        }
      }
      const wasReady = Boolean(skillRuntime?.ready);
      skillRuntime = Sheep.chargeSkill(skillRuntime, step.cleared.length);
      hud(step.board);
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
      const fallDuration = 270;
      let lastLanding = 0;
      step.board.forEach((line, row) => line.forEach((tile, col) => {
        if (tile.blocked || tile.crate > 0 || tile.ice > 0) return;
        const old = oldPos.get(tile.uid);
        if (created.has(tile.uid)) cell({ row, col }).classList.add('new-special');
        const dx = old ? (old.col - col) * pitchX : 0;
        const dy = (old ? old.row - row : -Math.min(row + 1, 4)) * pitchY;
        if (!dx && !dy) return;
        const delay = col * 12;
        piece({ row, col })?.animate([
          { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.94,1.06)', opacity: old ? 1 : 0, easing: 'ease-in' },
          { transform: 'translateY(2px) scale(1.07,.92)', opacity: 1, offset: .64, easing: 'ease-out' },
          { transform: 'scale(.98,1.02)', offset: .84 },
          { transform: 'none' }
        ], { duration: fallDuration, delay, fill: 'backwards' });
        lastLanding = Math.max(lastLanding, fallDuration + delay);
      }));
      if (lastLanding) await wait(lastLanding + 10);
      return total;
    }

    function checkpoint(outcome, turn = null) {
      const { kind, tier, targetSheep, tileCount, chapter = 1 } = level;
      const nextHp = turn ? turn.hp : hp - outcome.steps.reduce((sum, step, i) => sum + combatStep(step, i).damage, 0);
      const nextBoard = turn ? turn.board : outcome.board;
      const nextRt = turn ? turn.runtime : battleRuntime;
      const won = turn ? turn.won : nextHp <= 0;
      if (won || !moves) {
        session.interruptedResult = won;
        return;
      }
      const cleared = outcome.steps.reduce((sum, step) => sum + step.cleared.length, 0);
      const runtime = Sheep.chargeSkill(skillRuntime, cleared);
      session.save = store.saveActiveBattle({
        kind, tier, targetSheepId: targetSheep?.id, board: nextBoard, tileCount, chapter,
        hp: Math.max(1, nextHp), maxHp: level.hp, moves, initialMoves, activeSheepId: session.save.activeSheepId,
        weakTile: nextRt?.weakTile ?? null, weakMovesLeft: nextRt?.weakMovesLeft ?? 0,
        counterTurns: nextRt?.counterTurns ?? 0, shieldBroken: Boolean(nextRt?.shieldBroken),
        skillCharge: runtime?.charge ?? 0, skillUses: runtime?.uses ?? 0, boosterUses
      });
    }
    window.addEventListener('pagehide', () => {
      if (session.interruptedResult !== null) battleResult(session.interruptedResult);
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
        setBusy(false);
        return;
      }
      if (level.kind !== 'practice' && outcome.steps.length > (session.save.stats?.maxCombo || 0)) {
        session.save = store.recordMaxCombo(outcome.steps.length);
      }
      if (effect) {
        audio.skill();
        if (effect.type !== 'hammer') skillRuntime = Sheep.consumeSkillUse(skillRuntime);
      } else {
        invalidStreak = 0;
        audio.swap();
        if (level.kind !== 'practice') moves--;
      }
      const isWolfBattle = ['defense', 'rescue'].includes(level.kind);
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
          if (companion) speakCompanion('interrupt', 'cheer');
        }
        if (turn.interrupted) {
          audio.skill();
          audio.haptic('crit');
          hp = turn.hp;
          const popup = node('span', '⚡ 打断 -' + turn.interruptDamage, 'damage crit');
          combatHud.append(popup);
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

    $('back').onclick = () => {
      if (state !== 'idle') return;
      clearHint();
      if (level.kind === 'level' || level.kind === 'practice' ||
          (moves === initialMoves && !session.save.activeBattle)) return home();
      const warning = level.kind === 'rescue' ? '离开将消耗 1 次营救机会。确定离开吗？' :
        level.hasOwnedSheep ? '离开将判定防守失败，大灰狼会随机抓走 1 只小羊。确定离开吗？' :
          '离开将判定空场防守失败。确定离开吗？';
      if (confirm(warning)) battleResult(false);
      else scheduleHint();
    };
    $('restart').onclick = () => { if (state === 'idle' && ['level', 'practice'].includes(level.kind)) start(level); };

    function quickLevel(won) {
      if (won) {
        goalProgress = goalProgress.map(g => ({ ...g, current: g.target }));
        const needed = Math.max(0, level.stars[2] - moves * SCORING.moveBonus - score);
        score += needed;
        baseScore += needed;
      } else {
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

    function chargeSkillNow() {
      skillRuntime = Sheep.chargeSkill(skillRuntime, skillRuntime.maxCharge);
      renderCompanion();
      if (session.save.activeBattle) {
        session.save = store.saveActiveBattle({ ...session.save.activeBattle, skillCharge: skillRuntime.charge });
      }
      scheduleHint();
      speakCompanion('skillReady', 'cheer');
    }

    return {
      get state() { return state; }, set state(v) { state = v; },
      get level() { return level; }, set level(v) { level = v; },
      getPlayState: () => ({ state, level, goalProgress, moves, score, baseScore, companion, pastureBonus: session.pastureBonus }),
      start, startLevel, practice, resumeBattle,
      clearHint, deselect, clearCompanionSpeech, clearPlayFX, renderBoosters,
      quickLevel, quickBattle, chargeSkillNow
    };
  }
  game.GameController = { createGameController };
})();
