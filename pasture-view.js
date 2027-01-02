(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  function createPastureView({ store, session, ui, home, show, picker, visit, openWarehouse, startTicker, onOnboardingChange, onDailyChange, openShepherd, openRescue }) {
    const { DATA, Audio: audio } = game;
    const { SHEEP_CATALOG, TILES } = DATA;
    const { $, modal, motion, node, button, illustrated, avatar, sheepRow } = ui;
    const backHome = () => button('返回牧场', home);
    // Pasture coordinates are normalized to the stage, including during a resize.
    const { Pasture } = game;
    const { PASTURE_STAGE: settings, DECORATIONS, ECONOMY, SNACK_CONFIG } = DATA;
    const stage = $('pastureStage'), bubble = $('sheepBubble');
    const actorViews = new Map(), decorViews = new Map();
    let sim, frame, wakeTimer, lastTime, bubbleTimer, talking, drag, arranging = false;
    let depthItems = [], shepherdVisitId = null, shepherdView = null;
    let wolfView = null;
    let fullscreen = false, cleanView = false;
    let chatterEl = null, chatterTimer = null, celebrationRescuedName = '';
    let activeChatter = null, talkingQuote = '';
    const sheepMeta = Object.fromEntries(SHEEP_CATALOG.map(s => [s.id, s]));
    const { AFFECTION_CONFIG, TAG_LABELS, PERSONALITIES, PASTURES, PASTURE_TIMES, PASTURE_WEATHERS, SHEEP_EXCHANGE_COST } = DATA;
    const timeIcons = ['ico_day', 'ico_dusk', 'ico_moon'];
    const weatherIcons = ['ico_clear', 'ico_rain', 'ico_leaf', 'ico_snow'];
    const pastureIcons = ['ico_home', 'ico_leaf', 'ico_snow', 'ico_moon'];
    const activePasture = () => ['orchard', 'forest', 'starlight'].includes(session.save.activePasture) ? session.save.activePasture : 'meadow';
    const slotsOf = id => session.save[id === 'orchard' ? 'orchardSlots' : id === 'forest' ? 'forestSlots' : id === 'starlight' ? 'starlightSlots' : 'pastureSlots'] || [];
    const slotsKey = () => activePasture() === 'orchard' ? 'orchardSlots' : activePasture() === 'forest' ? 'forestSlots' : activePasture() === 'starlight' ? 'starlightSlots' : 'pastureSlots';
    const activeSlots = () => session.save[slotsKey()];
    const activeDecor = () => session.save.decorPlacedByPasture?.[activePasture()] || session.save.decorPlaced;
    let currentPastureId = null, pastureMenuOpen = false;
    function closePastureMenu() {
      pastureMenuOpen = false;
      const box = $('pastureSwitch');
      const btn = box?.querySelector('.pasture-dropdown-btn');
      const menu = box?.querySelector('.pasture-dropdown-menu');
      if (btn) btn.setAttribute('aria-expanded', 'false');
      if (menu) menu.hidden = true;
      $('pastureTopBar')?.classList.remove('menu-open');
    }
    let toastTimer;
    function toast(message) {
      const el = $('pastureToast');
      clearTimeout(toastTimer);
      el.textContent = message;
      el.hidden = false;
      toastTimer = setTimeout(() => { el.hidden = true; }, 2000);
    }
    function getActorMood(sheepId) {
      const actor = sim?.actors.find(a => a.id === sheepId);
      if (actor?.mood) return actor.mood;
      const sheep = sheepMeta[sheepId], save = session.save;
      if (!sheep || !save.sheepInventory[sheepId]) return null;
      const hasCaptives = game.Wolf.getCapturedSheep(SHEEP_CATALOG, save.sheepInventory).length > 0;
      return Pasture.resolveSheepMood(actor, {
        celebrating: Boolean(actor && sim.celebration), hasCaptives,
        hasWolf: hasCaptives && save.wolfState.rescueChances > 0,
        pastureTime: save.pastureTime, pastureWeather: save.pastureWeather,
        personality: sheep.personality, affection: save.sheepAffection[sheepId]
      });
    }
    function profile(sheep) {
      const tier = Pasture.getAffectionTier(session.save.sheepAffection[sheep.id]);
      const info = node('div', '', 'affection');
      const meter = node('progress', '');
      meter.max = 1;
      meter.value = tier.progress;
      meter.setAttribute('aria-label', '好感进度');
      const label = PERSONALITIES[sheep.personality]?.name;
      const tags = sheep.tags.map(t => TAG_LABELS[t] || t);
      info.append(node('small', [label, ...tags].filter(Boolean).join(' · ')),
        node('strong', tier.icon + ' Lv.' + tier.level + ' ' + tier.name),
        node('span', '好感 ' + tier.current + ' / ' + (tier.nextMin ?? '已满级')), meter);
      return info;
    }
    function updateAura(id) {
      const { aura } = Pasture.getAffectionTier(session.save.sheepAffection[id]);
      const el = actorViews.get(id).el;
      for (const tier of DATA.AFFECTION_LEVELS) {
        if (tier.aura) el.classList.toggle('aura-' + tier.aura, tier.aura === aura);
      }
    }
    function woolVisual() {
      const yarnTile = TILES.find(x => x.id === 'yarn');
      return illustrated(yarnTile?.iconUrl, yarnTile?.icon || '🧶', 'wool-icon');
    }
    function shopPrice(coins, fiber, original = false) {
      const line = node(original ? 'del' : 'strong', '', original ? 'price-orig' : 'card-price');
      line.append(ui.ico('ico_coin'), String(coins), woolVisual(), String(fiber));
      return line;
    }
    $('woolIcon').replaceChildren(woolVisual());
    function wallet() {
      $('coins').textContent = session.save.coins;
      $('woolCount').textContent = session.save.wool;
    }
    function pastureFx({ x, y, symbol, wool }) {
      const el = node('span', symbol, symbol ? 'pasture-fx' : 'grass-ripple');
      if (wool) el.append(woolVisual());
      el.style.left = x * 100 + '%';
      el.style.top = y * 100 + '%';
      el.setAttribute('aria-hidden', 'true');
      stage.append(el);
      setTimeout(() => el.remove(), 1250);
    }
    function clearChatter() {
      clearTimeout(chatterTimer);
      chatterEl?.remove();
      chatterEl = chatterTimer = activeChatter = null;
    }
    function showAmbientChatter(chatter) {
      if (talking || !chatter?.text) return;
      clearChatter();
      const speakerHeight = actorViews.get(chatter.actorId).el.offsetHeight * Pasture.perspectiveScale(chatter.y);
      const speaker = sheepMeta[chatter.actorId];
      const name = speaker ? game.Sheep.formatSheepShortName(speaker, session.save) : chatter.speakerName;
      const prefix = chatter.isConversation && name ? name + '：' : '';
      const fullText = chatter.icon + ' ' + prefix + chatter.text;
      activeChatter = { actorId: chatter.actorId, text: fullText, x: chatter.x, y: chatter.y,
        mood: chatter.mood, isConversation: Boolean(chatter.isConversation) };
      chatterEl = node('div', fullText, 'mood-chatter mood-' + chatter.mood);
      if (chatter.isConversation) chatterEl.classList.add('mood-convo');
      chatterEl.setAttribute('aria-hidden', 'true');
      chatterEl.style.left = 'clamp(84px,' + chatter.x * 100 + '%,calc(100% - 84px))';
      chatterEl.style.top = Math.max(46, chatter.y * stage.clientHeight - speakerHeight - 8) + 'px';
      stage.append(chatterEl);
      chatterTimer = setTimeout(clearChatter, chatter.isConversation ? 2650 : 3200);
    }
    function hideBubble() {
      clearTimeout(bubbleTimer);
      talking = null;
      talkingQuote = '';
      bubble.hidden = true;
    }
    function pet(sheep, a, keyboard) {
      clearChatter();
      if (sim) sim.conversation = null;
      hideBubble();
      const result = store.petSheep(a.id);
      session.save = result.save;
      onDailyChange?.();
      if (!session.save.onboarding?.dismissed && !session.save.onboarding?.petted) {
        session.save = store.updateOnboarding({ petted: true });
        onOnboardingChange?.();
      }
      updateAura(a.id);
      audio.sheepTap();
      const hearts = Pasture.petActor(sim, a.id);
      talking = a;
      const details = button('个人档案 / 出战 ›', () => {
        const idx = activeSlots().indexOf(a.id);
        visit(sheep, idx, activePasture());
      });
      const pop = node('span', hearts.symbol, 'pet-hearts');
      pop.setAttribute('aria-hidden', 'true');
      const moodId = a.mood || 'happy';
      const moodDef = DATA.SHEEP_MOODS[moodId] || DATA.SHEEP_MOODS.happy;
      const targetName = moodId === 'excited' ? celebrationRescuedName :
        game.Wolf.getCapturedSheep(SHEEP_CATALOG, session.save.sheepInventory)[0]?.name || '';
      const pill = node('small', moodDef.icon + ' ' + moodDef.label, 'mood-pill mood-' + moodId);
      const quote = Pasture.pickNonRepeatingLine(Pasture.buildDialoguePool(a, {
        mood: moodId, targetName, sheepMeta, pastureTime: session.save.pastureTime,
        pastureWeather: session.save.pastureWeather, affection: session.save.sheepAffection?.[a.id] || 0
      }), sim.recentLines);
      talkingQuote = moodDef.icon + ' ' + quote;
      const status = result.gained ? '好感 +' + result.gained : '摸头冷却中 · ' + Math.ceil(result.remainingMs/1000) + 's';
      bubble.replaceChildren(node('b', game.Sheep.formatSheepDisplayName(sheep, session.save) + '　❤️ ' + status), pill, node('span', quote),
        profile(sheep), details, pop);
      setTimeout(() => pop.remove(), 1250);
      bubble.hidden = false;
      paintStage();
      if (keyboard) details.focus();
      bubbleTimer = setTimeout(() => { if (!bubble.contains(document.activeElement)) hideBubble(); }, 6500);
    }
    function harvest(actor) {
      const amount = ECONOMY.woolPerHarvest, next = Date.now() + ECONOMY.woolCooldownMs;
      let ids, total;
      if (actor) {
        const before = session.save.wool;
        session.save = store.collectWool(actor.id, amount, next);
        total = session.save.wool - before;
        ids = [actor.id];
      } else {
        const result = store.collectAllWool(amount, next);
        session.save = result.save;
        total = result.woolAdded;
        ids = result.harvestedIds;
      }
      onDailyChange?.();
      if (!total) return resumeStage();
      if (!session.save.onboarding?.dismissed && !session.save.onboarding?.harvested) {
        session.save = store.updateOnboarding({ harvested: true });
        onOnboardingChange?.();
      }
      hideBubble();
      for (const id of ids) {
        session.save = store.addAffection(id, AFFECTION_CONFIG.woolHarvestPoints);
        if (actorViews.has(id)) updateAura(id);
      }
      wallet();
      audio.woolCollect();
      pastureFx({ x: actor?.x ?? 0.5, y: actor?.y ?? 0.7, symbol: '+' + total, wool: true });
      if (!actor) applyThemeAndBg();
      resumeStage();
    }
    const bulk = $('harvestAll');
    bulk.onclick = () => harvest();
    let readyCounts = [], bulkLabel, updateMenuReadiness;
    function pastureReadyCounts() {
      const now = Date.now();
      return PASTURES.map(p => slotsOf(p.id).filter(id => id && session.save.woolReadyAt[id] <= now).length);
    }
    function syncShepherdTimer() {
      if (!shepherdView) return false;
      const visit = session.save.shepherdVisit, now = Date.now();
      if (!game.Shop.isShepherdActive(visit, now) || visit.id !== shepherdVisitId) {
        if (talking === sim.shepherd) hideBubble();
        shepherdView.el.remove();
        depthItems = depthItems.filter(entry => entry.item !== sim.shepherd);
        sim.shepherd = shepherdView = shepherdVisitId = null;
        return true;
      }
      const time = game.Shop.formatCountdown(visit.expiresAt - now);
      shepherdView.clock.textContent = time;
      if (talking === sim.shepherd) shepherdView.bubbleClock.textContent = time;
      return false;
    }
    function talkToShepherd(keyboard) {
      if (syncShepherdTimer()) return;
      clearChatter();
      hideBubble();
      audio.sheepTap();
      talking = sim.shepherd;
      pastureFx(Pasture.greetShepherd(talking));
      const timer = node('small', '⏳ 剩余 ');
      shepherdView.bubbleClock = node('span', shepherdView.clock.textContent, 'bubble-shepherd-time');
      timer.append(shepherdView.bubbleClock);
      const browse = button('打开行囊逛逛 ›', () => { hideBubble(); openShepherd?.(); }, 'primary');
      bubble.replaceChildren(node('b', '神秘牧羊人'), timer,
        node('span', session.save.shepherdVisit.greeting), browse);
      bubble.hidden = false;
      paintStage();
      if (keyboard) browse.focus();
    }
    function mountWolf(item, capturedList, chances) {
      const el = node('div', '', 'pasture-wolf');
      el.dataset.capturedCount = String(capturedList.length);
      el.dataset.rescueChances = String(chances);
      const tap = button('', () => {
        hideBubble();
        openRescue?.();
      }, 'roaming-wolf');
      tap.setAttribute('aria-label', '大灰狼抓走了' + capturedList.map(s => s.name).join('、') +
        '，剩余 ' + chances + ' 次营救机会，点击发起营救');
      const hostages = node('span', '', 'wolf-hostages');
      function detail(text, cls) {
        const tag = node('span', text, cls);
        tag.setAttribute('aria-hidden', 'true');
        return tag;
      }
      capturedList.slice(0, 3).forEach((sheep, i) => {
        const captive = node('span', '', 'wolf-hostage');
        captive.append(avatar(sheep), detail('💧', 'hostage-tear'));
        if (!i) captive.append(detail('呜呜…', 'hostage-cry'));
        hostages.append(captive);
      });
      if (capturedList.length > 3) hostages.append(detail('+' + (capturedList.length - 3), 'hostage-more'));
      const sprite = illustrated(DATA.ART.wolfPasture, '🐺', 'wolf-sprite');
      const badge = node('span', '⚔️ 营救 · 剩 ' + chances + ' 次', 'wolf-badge');
      const pill = node('span', capturedList.length === 1 ? '大灰狼 · 抓走' + capturedList[0].name :
        '大灰狼 · 抓走 ' + capturedList.length + ' 只羊', 'wolf-pill');
      tap.append(hostages, sprite, badge, pill);
      el.append(tap);
      stage.append(el);
      wolfView = { el, sprite };
      depthItems.push({ item, id: '2-wolf', get y() { return item.y; }, view: wolfView, el });
    }
    function mountShepherd(item) {
      const el = node('div', '', 'pasture-shepherd');
      const sprite = illustrated(DATA.ART.shepherd, '🧙', 'shepherd-sprite');
      const tap = button('', e => talkToShepherd(e.detail === 0), 'roaming-shepherd');
      const pill = node('span', '神秘牧羊人 · ', 'shepherd-pill');
      const clock = node('span', '', 'shepherd-time');
      pill.append(clock);
      tap.append(sprite, pill);
      const pack = button('🎒', e => {
        e.stopPropagation();
        hideBubble();
        openShepherd?.();
      }, 'pack-bubble');
      pack.setAttribute('aria-label', '打开神秘牧羊人的行囊');
      el.append(tap, pack);
      stage.append(el);
      shepherdView = { el, sprite, clock };
      depthItems.push({ item, id: '2-shepherd', get y() { return item.y; }, view: shepherdView, el });
      syncShepherdTimer();
    }
    function mountActor(a) {
      const sheep = SHEEP_CATALOG.find(s => s.id === a.id);
      const el = node('div', '', 'pasture-actor');
      el.dataset.sheepId = a.id;
      const sprite = avatar(sheep);
      const tap = button('', e => pet(sheep, a, e.detail === 0), 'roaming-sheep');
      const active = session.save.activeSheepId === a.id;
      const label = node('span', game.Sheep.formatSheepShortName(sheep, session.save), 'name-pill' + (active ? ' active' : ''));
      if (active) label.append(node('span', ' ★ 出战中'));
      tap.append(sprite, label);
      const wool = button('', e => { e.stopPropagation(); harvest(a); }, 'wool-bubble');
      wool.append(woolVisual());
      wool.setAttribute('aria-label', '收取' + sheep.name + '的羊毛');
      el.append(tap, wool);
      stage.append(el);
      actorViews.set(a.id, { el, sprite, wool });
      updateAura(a.id);
    }
    function stagePoint(e) {
      const rect = stage.getBoundingClientRect();
      return { x: (e.clientX - rect.left)/rect.width, y: (e.clientY - rect.top)/rect.height };
    }
    function setArrange(on) {
      hideBubble();
      arranging = on;
      stage.classList.toggle('arranging', on);
      $('arrangeDecor').replaceChildren(ui.ico(on ? 'ico_check' : 'ico_move'), on ? ' 完成布置' : ' 调整位置');
      $('arrangeDecor').setAttribute('aria-pressed', String(on));
      $('arrangeDecor').hidden = !activeDecor().length;
    }
    function placed(d) {
      audio.decorPlace();
      pastureFx({ ...d, symbol: '✨' });
      Pasture.attractToDecor(sim, d);
    }
    function mountDecor(d) {
      const def = DECORATIONS.find(item => item.id === d.id);
      const el = button('', e => { if (!e.detail) placed(d); }, def.ground ? 'stage-decor ground-decor' : 'stage-decor');
      if (def.glowNight) el.classList.add('glow-night');
      el.dataset.decorId = d.id;
      el.setAttribute('aria-label', def.name + '，拖动或用方向键调整位置');
      el.append(illustrated(def.imageUrl, def.icon, 'decor-visual'));
      const overlaps = () => Pasture.checkDecorOverlap(d.id, d.x, d.y, activeDecor());
      function commit() {
        el.classList.remove('overlap-warn');
        if (overlaps()) {
          Object.assign(d, activeDecor().find(p => p.id === d.id));
          el.classList.add('reverting');
          setTimeout(() => el.classList.remove('reverting'), 280);
          toast('位置太挤啦，换个空地吧');
        } else {
          session.save = store.placeDecoration(d.id, d.x, d.y, activePasture());
          placed(d);
        }
        paintStage();
      }
      el.onpointerdown = e => {
        if (drag || e.button !== 0) return;
        hideBubble();
        const p = stagePoint(e);
        drag = { pointer: e.pointerId, dx: d.x - p.x, dy: d.y - p.y };
        el.setPointerCapture(e.pointerId);
        el.classList.remove('reverting');
        el.classList.add('dragging');
      };
      el.onpointermove = e => {
        if (drag?.pointer !== e.pointerId) return;
        const p = stagePoint(e);
        Object.assign(d, Pasture.clampPoint(p.x + drag.dx, p.y + drag.dy, settings.bounds));
        el.classList.toggle('overlap-warn', overlaps());
        paintStage();
      };
      el.onpointerup = el.onpointercancel = el.onlostpointercapture = e => {
        if (drag?.pointer !== e.pointerId) return;
        drag = null;
        el.classList.remove('dragging');
        commit();
      };
      el.onkeydown = e => {
        const delta = { ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0] }[e.key];
        if (!delta) return;
        e.preventDefault();
        Object.assign(d, Pasture.clampPoint(d.x + delta[0]*0.035, d.y + delta[1]*0.035, settings.bounds));
        commit();
      };
      decorViews.set(d.id, el);
      stage.append(el);
    }
    function paintStage() {
      const w = stage.clientWidth, h = stage.clientHeight;
      const counts = pastureReadyCounts();
      const currentIndex = PASTURES.findIndex(p => p.id === activePasture());
      const totalReady = counts.reduce((total, count) => total + count, 0);
      const otherReady = totalReady > counts[currentIndex];
      const label = (otherReady ? ' 全区收毛 ×' : ' 收羊毛 ×') + totalReady;
      if (bulkLabel !== label) {
        bulkLabel = label;
        bulk.hidden = totalReady === 0;
        bulk.replaceChildren(woolVisual(), label);
      }
      if (counts.some((count, i) => count !== readyCounts[i])) {
        readyCounts = counts;
        updateMenuReadiness?.(counts);
      }
      Pasture.sortByDepth(depthItems).forEach(({ item: a, view, el }, i) => {
        el.style.transform = 'translate3d(' + a.x*w + 'px,' + a.y*h + 'px,0) translate(-50%,-100%) scale(' + Pasture.perspectiveScale(a.y) + ')';
        el.style.zIndex = a === sim.wolf ? 20 : i + 1;
        if (!view) return;
        const excited = a.state === 'excited' || a.state === 'wave' ||
          a.state === 'celebrate' || a.state === 'butterfly_hop' || a.state === 'puddle_hop';
        const walking = a.state === 'walk' || a.state === 'to_decor' || a.state === 'stroll';
        const bob = motion.matches ? 0 : Math.sin(a.phase);
        const trot = a.state === 'nervous_dart' || a.state === 'celebrate_gather' || a.state === 'returning' || a.state === 'pair_walk' || a.state === 'chase';
        const lift = Math.abs(bob) * (excited ? 15 : trot ? 7 : walking ? 5 : 1.4);
        if (a.state === 'sit') {
          view.sprite.style.transform = motion.matches ? 'scaleX(' + a.facing + ')' :
            'scaleX(' + a.facing + ') scaleY(' + (1 + bob * 0.025) + ')';
        } else if (a.state === 'alert_look') {
          view.sprite.style.transform = 'scaleX(' + a.facing + ') rotate(' + bob * 7 + 'deg)';
        } else if (a.state === 'nap') {
          view.sprite.style.transform = 'translateY(3px) scaleX(' + a.facing * 1.06 + ') scaleY(0.84)';
        } else if (a.state === 'roll' && !motion.matches) {
          const tilt = Math.sin(a.timer * Math.PI / 1.4) * 115;
          view.sprite.style.transform = 'scaleX(' + a.facing + ') rotate(' + tilt + 'deg)';
        } else {
          view.sprite.style.transform = 'translateY(-' + lift + 'px) scaleX(' + a.facing + ') rotate(' +
            bob * (trot ? 8 : walking || excited ? 5 : 1.5) + 'deg)';
        }
        if (a.mood && el.dataset.mood !== a.mood) el.dataset.mood = a.mood;
        if (el.dataset.state !== a.state) el.dataset.state = a.state;
        if (view.wool && view.wool.hidden === a.woolReady) view.wool.hidden = !a.woolReady;
      });
      if (talking) {
        bubble.style.left = 'clamp(102px,' + talking.x*100 + '%,calc(100% - 102px))';
        const speaker = talking === sim.shepherd ? shepherdView : actorViews.get(talking.id);
        const height = speaker.el.offsetHeight * Pasture.perspectiveScale(talking.y);
        bubble.style.top = Math.max(bubble.offsetHeight + 4, talking.y*h - height - 9) + 'px';
      }
    }
    function stopStage() {
      cancelAnimationFrame(frame);
      clearTimeout(wakeTimer);
      lastTime = null;
    }
    function pastureTick(time) {
      if (!sim || $('homeView').hidden || modal.open || document.hidden || !stage.clientWidth) return;
      const dt = lastTime == null ? 0 : (time - lastTime)/1000;
      lastTime = time;
      const { fx, chatter } = Pasture.stepSimulation(sim, dt,
        { ...settings, nowMs: Date.now(), woolReadyAt: session.save.woolReadyAt,
          capturedNames: game.Wolf.getCapturedSheep(SHEEP_CATALOG, session.save.sheepInventory).map(s => s.name),
          dialogueDefs: DATA.PASTURE_DIALOGUES,
          rescuedName: celebrationRescuedName, sheepAffection: session.save.sheepAffection,
          pastureId: activePasture(), pastureWeather: session.save.pastureWeather,
          pastureTime: session.save.pastureTime, reducedMotion: motion.matches });
      paintStage();
      fx.forEach(pastureFx);
      if (chatter && !talking) showAmbientChatter(chatter);
      if (!sim.actors.length && !sim.shepherd && !sim.wolf) {
        if (PASTURES.some(p => slotsOf(p.id).some(Boolean))) wakeTimer = setTimeout(() => pastureTick(performance.now()), 1000);
        return;
      }
      if (motion.matches) wakeTimer = setTimeout(() => pastureTick(performance.now()), 250);
      else frame = requestAnimationFrame(pastureTick);
    }
    function resumeStage() {
      stopStage();
      pastureTick(performance.now());
    }
    function setCleanView(on) {
      cleanView = Boolean(on);
      $('meadowPanel').classList.toggle('clean-view', cleanView);
      $('fsClean').setAttribute('aria-pressed', String(cleanView));
      $('fsClean').title = cleanView ? '显示名字与气泡' : '隐藏名字与气泡';
    }
    function setFullscreen(on) {
      if (fullscreen === Boolean(on)) return;
      fullscreen = Boolean(on);
      document.body.classList.toggle('pasture-fullscreen', fullscreen);
      $('meadowPanel').classList.toggle('is-fullscreen', fullscreen);
      $('fullscreenBar').hidden = !fullscreen;
      $('pastureFullscreen').setAttribute('aria-pressed', String(fullscreen));
      if (!fullscreen) setCleanView(false);
      else closePastureMenu();
      if (arranging) setArrange(false);
      hideBubble();
      clearChatter();
      stopStage();
      paintStage();
      frame = requestAnimationFrame(() => resumeStage());
      $(fullscreen ? 'fsTime' : 'pastureFullscreen').focus({ preventScroll: true });
    }

    function capturePasturePhoto() {
      const width = stage.clientWidth || 360, height = stage.clientHeight || 480;
      const scale = Math.min(2, Math.max(1, window.devicePixelRatio || 1), 1440 / Math.max(width, height));
      const canvas = document.createElement('canvas');
      const w = canvas.width = Math.max(1, Math.round(width * scale));
      const h = canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return toast('当前浏览器无法生成牧场明信片');
      const { pastureTime, pastureWeather } = session.save;
      const afterDark = pastureTime === PASTURE_TIMES.at(-1).id;
      const dusk = pastureTime === 'dusk';
      const ready = img => img?.complete && img.naturalWidth > 0;
      function wash(top, middle, bottom) {
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, top);
        sky.addColorStop(0.55, middle);
        sky.addColorStop(1, bottom);
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
      }
      function oval(x, y, rx, ry, color, angle = 0) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
        ctx.fill();
      }
      function glow(x, y, radius, color) {
        const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
        light.addColorStop(0, color);
        light.addColorStop(1, 'transparent');
        oval(x, y, radius, radius, light);
      }
      function pill(text, x, y, size, alignRight = false) {
        ctx.font = 'bold ' + size + 'px system-ui, sans-serif';
        const pw = ctx.measureText(text).width + size * 1.5, ph = size * 1.8;
        const left = Math.max(1, Math.min(w - pw - 1, x - (alignRight ? pw : pw / 2)));
        ctx.beginPath();
        ctx.roundRect(left, y, pw, ph, ph / 2);
        ctx.fillStyle = 'rgba(255, 253, 245, 0.85)';
        ctx.fill();
        ctx.strokeStyle = '#dce6ca';
        ctx.lineWidth = scale;
        ctx.stroke();
        ctx.fillStyle = '#365338';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, left + pw / 2, y + ph / 2);
      }

      const bgImg = $('pastureBg');
      if (ready(bgImg)) {
        const { sx, sy, sw, sh } = Pasture.computeCoverRect(bgImg.naturalWidth, bgImg.naturalHeight, w, h);
        ctx.drawImage(bgImg, sx, sy, sw, sh, 0, 0, w, h);
      } else wash('#b7e5f6', '#edf5cf', '#8fca78');
      if (dusk) wash('#ff946047', '#ffc47829', '#70445e2e');
      if (afterDark) {
        wash('#14224e94', '#2232606b', '#1626427a');
        for (let i = 0; i < 52; i++) {
          const star = i < 36, x = Math.random() * w;
          const y = h * (star ? Math.random() * 0.39 : 0.55 + Math.random() * 0.41);
          const r = scale * (star ? 0.6 + Math.random() : 1.6);
          glow(x, y, r * 6, star ? '#fffde764' : '#ffdb64a8');
          oval(x, y, r, r, star ? '#fffbe5' : '#ffe983');
        }
      }
      if (pastureWeather !== 'clear') {
        ctx.lineWidth = scale;
        ctx.strokeStyle = '#e6f7ff91';
        for (let i = 0; i < 42; i++) {
          const x = Math.random() * w, y = Math.random() * h, r = scale * (1 + Math.random());
          if (pastureWeather === 'rain') {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x - r * 3, y + r * 8);
            ctx.stroke();
          } else if (pastureWeather === 'leaves') {
            oval(x, y, 3*r, 1.3*r, i % 2 ? '#eba13ab5' : '#e67c50ab', Math.random() * Math.PI);
          } else if (pastureWeather === 'snow') oval(x, y, r, r, '#ffffffcc');
        }
      }

      for (const { item: a, el } of Pasture.sortByDepth(depthItems)) {
        const ax = a.x * w, ay = a.y * h, pScale = Pasture.perspectiveScale(a.y);
        const dw = el.offsetWidth / width * w * pScale, dh = el.offsetHeight / height * h * pScale;
        const isWolf = a === sim.wolf;
        if (!el.classList.contains('ground-decor')) {
          oval(ax, ay - dh * 0.06, dw * 0.41, dh * 0.08, '#254e2e36');
        }
        if (isWolf) {
          glow(ax, ay - dh * 0.08, dw * 0.58, '#bf352acc');
          const hostages = [...el.querySelectorAll('.wolf-hostage img')].slice(0, 3);
          const size = dw * 0.66;
          const gap = Math.min(dw * 0.36, (w - ax - size - dw * 0.26) / Math.max(1, hostages.length - 1));
          hostages.forEach((img, i) => {
            if (ready(img)) ctx.drawImage(img, ax + dw * 0.26 + i * gap, ay - size - dh * 0.08, size, size);
          });
        }
        const houseLit = (dusk || afterDark) && el.dataset.decorId === 'house';
        if (houseLit) {
          glow(ax, ay - dh * 0.46, dw * 0.73, '#ffc4649c');
        } else if ((dusk || afterDark) && el.classList.contains('glow-night')) {
          glow(ax, ay - dh / 2, dw * 0.9, '#ffdf65dc');
        }
        const img = el.querySelector(isWolf ? '.wolf-sprite img' : 'img');
        if (!ready(img)) continue;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.scale(a.facing || 1, 1);
        if (a.state === 'nap') ctx.scale(1.06, 0.84);
        if (a.state === 'house_rest') {
          ctx.scale(0.55, 0.55);
          ctx.globalAlpha = 0.14;
        }
        ctx.drawImage(img, -dw / 2, -dh, dw, dh);
        ctx.restore();
        if (houseLit) glow(ax + dw * 0.06, ay - dh * 0.43, dw * 0.35, '#ffdc8877');
        if (!cleanView && actorViews.has(a.id)) pill(game.Sheep.formatSheepShortName(sheepMeta[a.id], session.save), ax, ay, 11 * scale);
      }
      function drawSpeechBubble(text, cx, bottomY, isConvo) {
        const lines = Pasture.wrapCanvasText(text, 14);
        if (!lines.length) return;
        const size = 11 * scale;
        ctx.font = 'bold ' + size + 'px system-ui, sans-serif';
        const lineH = size * 1.38;
        const padX = size * 0.9, padY = size * 0.62;
        const maxLineW = Math.max(...lines.map(l => ctx.measureText(l).width));
        const bw = Math.min(w - 16 * scale, maxLineW + padX * 2);
        const bh = lines.length * lineH + padY * 2;
        const tail = 6 * scale;
        const left = Math.max(8 * scale, Math.min(w - bw - 8 * scale, cx - bw / 2));
        const top = Math.max(8 * scale, bottomY - bh - tail);
        const tipX = Math.max(left + 12 * scale, Math.min(left + bw - 12 * scale, cx));
        ctx.beginPath();
        ctx.roundRect(left, top, bw, bh, 12 * scale);
        ctx.fillStyle = isConvo ? 'rgba(255, 249, 232, 0.96)' : 'rgba(255, 253, 245, 0.94)';
        ctx.fill();
        ctx.strokeStyle = isConvo ? '#e5b864' : '#dbe6c7';
        ctx.lineWidth = 1.4 * scale;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(tipX - 5 * scale, top + bh - 1);
        ctx.lineTo(tipX, top + bh + tail);
        ctx.lineTo(tipX + 5 * scale, top + bh - 1);
        ctx.closePath();
        ctx.fillStyle = isConvo ? 'rgba(255, 249, 232, 0.96)' : 'rgba(255, 253, 245, 0.94)';
        ctx.fill();
        ctx.strokeStyle = isConvo ? '#e5b864' : '#dbe6c7';
        ctx.beginPath();
        ctx.moveTo(tipX - 5 * scale, top + bh);
        ctx.lineTo(tipX, top + bh + tail);
        ctx.lineTo(tipX + 5 * scale, top + bh);
        ctx.stroke();
        ctx.fillStyle = isConvo ? '#5b3c14' : '#365338';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        lines.forEach((line, i) => ctx.fillText(line, left + bw / 2, top + padY + lineH * (i + 0.5)));
      }
      if (!cleanView) {
        const bubbleTarget = activeChatter ? {
          actorId: activeChatter.actorId, text: activeChatter.text, isConvo: activeChatter.isConversation
        } : (talking && talkingQuote && actorViews.has(talking.id) ? {
          actorId: talking.id, text: talkingQuote, isConvo: false
        } : null);
        if (bubbleTarget) {
          const actor = sim.actors.find(a => a.id === bubbleTarget.actorId);
          const view = actorViews.get(bubbleTarget.actorId);
          if (actor && view) {
            const pScale = Pasture.perspectiveScale(actor.y);
            const dh = view.el.offsetHeight / height * h * pScale;
            drawSpeechBubble(bubbleTarget.text, actor.x * w, actor.y * h - dh - 4 * scale, bubbleTarget.isConvo);
          }
        }
      }
      const pastureName = PASTURES.find(p => p.id === activePasture())?.name || '晴晴牧场';
      pill('🐑 小羊三消 · ' + pastureName, w - 12 * scale, h - 34 * scale, 12 * scale, true);

      let dataUrl;
      try {
        dataUrl = canvas.toDataURL('image/png');
      } catch {
        toast('当前本地文件模式受浏览器安全限制，请在在线链接下使用拍照保存');
        return;
      }
      audio.select();
      if (!motion.matches) {
        $('meadowPanel').classList.add('photo-flash');
        setTimeout(() => $('meadowPanel').classList.remove('photo-flash'), 320);
      }
      const previewWrap = node('div', '', 'photo-frame');
      const preview = node('img', '', 'photo-preview');
      preview.src = dataUrl;
      preview.alt = '牧场纪念照片';
      previewWrap.append(preview);
      const tip = node('small', '手机端可长按图片直接保存到相册，或点击下方按钮下载高清 PNG');
      const downloadBtn = button('💾 保存高清图片', () => {
        const a = document.createElement('a');
        a.download = 'sunny-pasture-' + Date.now() + '.png';
        a.href = dataUrl;
        document.body.append(a);
        a.click();
        a.remove();
        toast('已开始保存牧场明信片！');
      }, 'primary');
      const continueBtn = button('继续观赏', () => { modal.close(); resumeStage(); });
      show('📷 牧场明信片', [previewWrap, tip], [downloadBtn, continueBtn], true);
    }

    function applyThemeAndBg() {
      const pId = activePasture();
      const def = PASTURES.find(p => p.id === pId) || PASTURES[0];
      const bg = $('pastureBg');
      if (def.bgUrl && bg.getAttribute('src') !== def.bgUrl) {
        bg.hidden = false;
        bg.src = def.bgUrl;
      }
      const panel = $('meadowPanel');
      for (const p of PASTURES) panel.classList.toggle('pasture-' + p.id, p.id === pId);
      const wDef = PASTURE_WEATHERS.find(w => w.id === session.save.pastureWeather) || PASTURE_WEATHERS[0];
      for (const w of PASTURE_WEATHERS) panel.classList.toggle('weather-' + w.id, w === wDef);
      const weatherIcon = weatherIcons[PASTURE_WEATHERS.indexOf(wDef)];
      $('weatherToggle').replaceChildren(ui.ico(weatherIcon), ' ' + wDef.name);
      for (const t of PASTURE_TIMES) panel.classList.toggle('time-' + t.id, t.id === session.save.pastureTime);
      const tDef = PASTURE_TIMES.find(t => t.id === session.save.pastureTime) || PASTURE_TIMES[0];
      const timeIcon = timeIcons[PASTURE_TIMES.indexOf(tDef)];
      $('timeToggle').replaceChildren(ui.ico(timeIcon), ' ' + tDef.name);
      $('fsTime').replaceChildren(ui.ico(timeIcon));
      $('fsTime').title = '昼夜：' + tDef.name;
      $('fsWeather').replaceChildren(ui.ico(weatherIcon));
      $('fsWeather').title = '天气：' + wDef.name;
      const unlockedPastures = PASTURES.filter(p => session.save.unlockedLevel >= p.unlockLevel);
      const canSwitchPasture = unlockedPastures.length > 1;
      const nextPasture = canSwitchPasture ? unlockedPastures[(unlockedPastures.findIndex(p => p.id === pId) + 1) % unlockedPastures.length] : null;
      $('fsPasture').hidden = !canSwitchPasture;
      if (nextPasture) {
        $('fsPasture').replaceChildren(ui.ico(pastureIcons[PASTURES.indexOf(nextPasture)]));
        $('fsPasture').title = '切到' + nextPasture.name;
        $('fsPasture').setAttribute('aria-label', '切到' + nextPasture.name);
      }
      const trigger = node('button', '', 'pasture-dropdown-btn');
      trigger.type = 'button';
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.setAttribute('aria-label', '切换牧场，当前' + def.name);
      const label = node('span', '', 'pasture-dropdown-label');
      label.append(ui.ico(pastureIcons[PASTURES.indexOf(def)]), ' ' + def.name);
      const dot = node('span', '', 'pasture-ready-dot');
      trigger.append(label, dot, node('span', '▾', 'pasture-caret'));
      const menu = node('div', '', 'pasture-dropdown-menu');
      const options = node('div', '', 'pasture-menu-options');
      options.setAttribute('role', 'listbox');
      options.setAttribute('aria-label', '选择牧场');
      menu.hidden = true;
      trigger.onclick = e => {
        e.stopPropagation();
        pastureMenuOpen = !pastureMenuOpen;
        trigger.setAttribute('aria-expanded', String(pastureMenuOpen));
        menu.hidden = !pastureMenuOpen;
        $('pastureTopBar')?.classList.toggle('menu-open', pastureMenuOpen);
        audio.select();
      };
      const readyLabels = [];
      options.replaceChildren(...PASTURES.map((p, i) => {
        const unlocked = session.save.unlockedLevel >= p.unlockLevel;
        const selected = p.id === pId;
        const opt = button('', () => {
          closePastureMenu();
          if (!unlocked) return toast('通关第 ' + (p.unlockLevel - 1) + ' 关解锁' + p.name + '！');
          if (selected) return;
          session.save = store.setActivePasture(p.id);
          home();
        }, 'pasture-option' + (selected ? ' active' : '') + (unlocked ? '' : ' locked'));
        opt.type = 'button';
        opt.setAttribute('role', 'option');
        opt.setAttribute('aria-selected', String(selected));
        const left = node('span', '', 'pasture-option-name');
        left.append(ui.ico(unlocked ? pastureIcons[i] : 'ico_lock'), ' ' + p.name);
        const slots = slotsOf(p.id);
        const metaText = unlocked
          ? slots.filter(Boolean).length + '/' + slots.length
          : '第 ' + (p.unlockLevel - 1) + ' 关解锁';
        const meta = node('small', metaText, 'pasture-option-meta');
        if (unlocked) {
          const ready = node('span', '', 'pasture-option-ready');
          readyLabels[i] = ready;
          meta.append(ready);
        }
        if (selected) meta.append(' ', ui.ico('ico_check'));
        opt.append(left, meta);
        return opt;
      }));
      const summary = node('div', '', 'pasture-menu-summary');
      const totalGrazing = PASTURES.flatMap(p => slotsOf(p.id)).filter(Boolean).length;
      const collect = button('', () => { harvest(); closePastureMenu(); });
      collect.type = 'button';
      summary.append(node('span', '总放牧 ' + totalGrazing + '/' + SHEEP_CATALOG.length), collect);
      menu.append(options, summary);
      updateMenuReadiness = counts => {
        readyLabels.forEach((el, i) => {
          el.hidden = !counts[i];
          if (counts[i]) el.replaceChildren(woolVisual(), '×' + counts[i]);
        });
        dot.hidden = !counts.some((count, i) => count && PASTURES[i].id !== pId);
        const total = counts.reduce((sum, count) => sum + count, 0);
        collect.hidden = !total;
        collect.textContent = '全牧场收毛 ×' + total;
      };
      updateMenuReadiness(pastureReadyCounts());
      pastureMenuOpen = false;
      $('pastureTopBar')?.classList.remove('menu-open');
      $('pastureSwitch').replaceChildren(trigger, menu);
    }
    function renderStage(opts = {}) {
      clearChatter();
      stopStage();
      applyThemeAndBg();
      stage.replaceChildren();
      actorViews.clear();
      decorViews.clear();
      drag = null;
      setArrange(false);
      const pId = activePasture();
      const visit = session.save.shepherdVisit;
      const hasShepherd = game.Shop.isShepherdActive(visit, Date.now());
      const visitor = hasShepherd && visit.id === shepherdVisitId ? sim?.shepherd : null;
      shepherdVisitId = hasShepherd ? visit.id : null;
      shepherdView = null;
      wolfView = null;
      const lost = game.Wolf.getCapturedSheep(SHEEP_CATALOG, session.save.sheepInventory);
      const chances = session.save.wolfState.rescueChances;
      const wolfPresent = lost.length > 0 && chances > 0;
      const existingWolf = wolfPresent ? sim?.wolf : null;
      const sheepIds = activeSlots().filter(Boolean);
      const placedDecorations = activeDecor().map(d => ({ ...d }));
      if (!sim || currentPastureId !== pId || sim.actors.length !== sheepIds.length || sim.actors.some((a,i) => a.id !== sheepIds[i])) {
        sim = Pasture.createSimulation({ sheepIds, sheepMeta, hasWolf: wolfPresent, placedDecorations, woolReadyAt: session.save.woolReadyAt,
          nowMs: Date.now(), bounds: settings.bounds });
        currentPastureId = pId;
      } else sim.placedDecorations = placedDecorations;
      placedDecorations.forEach(mountDecor);
      sim.actors.forEach(mountActor);
      // Ground props always stay below all sheep; standing props break equal-depth ties below sheep.
      depthItems = [...placedDecorations.map(item => {
        const ground = DECORATIONS.find(def => def.id === item.id)?.ground;
        return {
          item, id: (ground ? '0-' : '1-') + item.id, get y() { return ground ? item.y - 1 : item.y; }, el: decorViews.get(item.id)
        };
      }), ...sim.actors.map(item => ({
        item, id: '2-' + item.id, get y() { return item.y; }, view: actorViews.get(item.id), el: actorViews.get(item.id).el
      }))];
      sim.shepherd = hasShepherd ? visitor || Pasture.createShepherdActor(settings.bounds) : null;
      if (sim.shepherd) mountShepherd(sim.shepherd);
      sim.wolf = wolfPresent ? (existingWolf || sim.wolf || Pasture.createWolfActor(settings.bounds)) : null;
      if (sim.wolf && !existingWolf) {
        for (const a of sim.actors) {
          if (a.state === 'house_rest') continue;
          if (Pasture.isInWolfZone(a.x, a.y, sim.wolf)) {
            Object.assign(a, Pasture.avoidWolfPoint(a.x, a.y, sim.wolf, sim.bounds));
          }
          const target = Pasture.avoidWolfPoint(a.tx, a.ty, sim.wolf, sim.bounds);
          a.tx = target.x;
          a.ty = target.y;
        }
      }
      if (sim.wolf) mountWolf(sim.wolf, lost, chances);
      if (opts.returningSheepId) {
        const fx = Pasture.enterReturningActor(sim, opts.returningSheepId);
        if (fx) {
          celebrationRescuedName = sheepMeta[opts.returningSheepId]?.name || '';
          const partyFx = Pasture.triggerRescueCelebration(sim, opts.returningSheepId, 8);
          pastureFx(fx);
          pastureFx(partyFx);
          toast('🎉 ' + (celebrationRescuedName || '小羊') + '开心地跑回牧场啦！');
        }
      }
      resumeStage();
    }
    stage.onclick = e => {
      if (e.target !== stage || arranging) return;
      hideBubble();
      const p = stagePoint(e);
      pastureFx(p);
      Pasture.callActorsTo(sim, p.x, p.y, settings.bounds, sheepMeta, sim.wolf, session.save.sheepAffection);
    };
    document.addEventListener('visibilitychange', resumeStage);
    modal.addEventListener('close', resumeStage);
    window.addEventListener('resize', resumeStage);
    $('pastureFullscreen').onclick = () => { setFullscreen(!fullscreen); audio.select(); };
    $('fsExit').onclick = () => { setFullscreen(false); audio.select(); };
    $('fsClean').onclick = () => {
      setCleanView(!cleanView);
      audio.select();
      toast(cleanView ? '已隐藏名牌与羊毛气泡' : '已恢复显示名牌与气泡');
    };
    $('fsPasture').onclick = () => {
      const pId = activePasture();
      const unlockedPastures = PASTURES.filter(p => session.save.unlockedLevel >= p.unlockLevel);
      if (unlockedPastures.length < 2) return;
      const next = unlockedPastures[(unlockedPastures.findIndex(p => p.id === pId) + 1) % unlockedPastures.length];
      session.save = store.setActivePasture(next.id);
      audio.select();
      renderStage();
      toast('已切换至 ' + next.icon + ' ' + next.name);
    };
    $('fsTime').onclick = () => $('timeToggle').click();
    $('fsWeather').onclick = () => $('weatherToggle').click();
    $('fsPhoto').onclick = () => capturePasturePhoto();
    document.addEventListener('pointerdown', e => {
      if (pastureMenuOpen && !$('pastureSwitch')?.contains(e.target)) closePastureMenu();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && pastureMenuOpen) { closePastureMenu(); return; }
      if (e.key === 'Escape' && fullscreen && !modal.open && !$('homeView').hidden) setFullscreen(false);
    });
    $('arrangeDecor').onclick = () => setArrange(!arranging);
    $('weatherToggle').onclick = () => {
      const index = PASTURE_WEATHERS.findIndex(w => w.id === session.save.pastureWeather);
      const next = PASTURE_WEATHERS[(index + 1) % PASTURE_WEATHERS.length];
      session.save = store.setPastureWeather(next.id);
      applyThemeAndBg();
      toast('已切换天气：' + next.icon + ' ' + next.name);
    };
    $('timeToggle').onclick = () => {
      const idx = PASTURE_TIMES.findIndex(t => t.id === session.save.pastureTime);
      const next = PASTURE_TIMES[(idx + 1) % PASTURE_TIMES.length];
      session.save = store.setPastureTime(next.id);
      const scene = next.id === PASTURE_TIMES[PASTURE_TIMES.length - 1]?.id ? 'pasture_night' : 'pasture';
      audio.setBgmScene?.(scene);
      const bgmBtn = $('bgmHome');
      if (bgmBtn) {
        bgmBtn.dataset.scene = scene;
        if (session.save.bgmEnabled !== false) {
          bgmBtn.title = '关闭背景音乐（当前：' + (scene === 'pasture_night' ? '星夜摇篮曲' : '牧场八音盒') + '）';
        }
      }
      applyThemeAndBg();
      toast('已切换为 ' + next.icon + ' ' + next.name);
    };
    $('managePasture').onclick = () => {
      const pId = activePasture();
      const pDef = PASTURES.find(p => p.id === pId) || PASTURES[0];
      const rows = activeSlots().map((id, i) => {
        const sheep = SHEEP_CATALOG.find(s => s.id === id);
        return sheep ? sheepRow(sheep, id === session.save.activeSheepId ? '★ 出战中 ›' : '管理 ›', () => visit(sheep, i, pId))
          : button('位置 ' + (i+1) + '　+ 放牧', () => picker(i, pId), 'entry empty-slot');
      });
      show('管理放牧 · ' + pDef.name, rows, [backHome()]);
    };
    function shop(message = '', tab = 'decor') {
      session.save = store.ensureShopRotation().save;
      const rotation = session.save.shopRotation;
      const allRegularSheepOwned = SHEEP_CATALOG.filter(s => s.rarity !== 'hidden').every(s => Object.hasOwn(session.save.sheepInventory, s.id));
      const allRegularDecorOwned = DECORATIONS.filter(d => !d.hidden).every(d => session.save.decorOwned.includes(d.id));
      const timer = node('div', '', 'shop-timer-bar');
      const clock = node('span', game.Shop.formatCountdown(rotation.expiresAt - Date.now()));
      clock.id = 'shopCountdown';
      clock.dataset.tab = tab;
      const refresh = button('🔄 换一批 (' + DATA.SHOP_CONFIG.manualRefreshCoins + '🪙)', () => {
        const result = store.refreshShopManual(tab);
        session.save = result.save;
        wallet();
        shop(result.ok ? '已换新商品' : result.reason, tab);
      });
      if (tab === 'decor' && allRegularDecorOwned) {
        refresh.disabled = true;
        refresh.textContent = '已集齐';
      }
      timer.append('⏳ 下次刷新 ', clock, refresh);
      const tabs = node('div', '', 'shop-tabs');
      const decorTab = button('🎨 装饰小铺', () => shop('', 'decor'));
      decorTab.setAttribute('aria-pressed', String(tab === 'decor'));
      const sheepTab = button(allRegularSheepOwned ? '🍰 零食铺' : '🐑 邀请小羊', () => shop('', 'sheep'));
      sheepTab.setAttribute('aria-pressed', String(tab === 'sheep'));
      tabs.append(decorTab, sheepTab);
      const balance = node('p', '', 'balance');
      balance.append('🪙 ' + session.save.coins + '　', woolVisual(), ' ' + session.save.wool + (message ? '　' + message : ''));
      const grid = node('div', '', 'card-grid shop-grid');
      if (tab === 'sheep' && allRegularSheepOwned) {
        const grazing = new Set(PASTURES.flatMap(p => slotsOf(p.id)));
        const affection = id => session.save.sheepAffection[id] || 0;
        const sheep = SHEEP_CATALOG.filter(s => session.save.sheepInventory[s.id]?.status === 'owned')
          .sort((a, b) => Number(grazing.has(b.id)) - Number(grazing.has(a.id)) || affection(a.id) - affection(b.id));
        for (const s of sheep) {
          const tier = Pasture.getAffectionTier(affection(s.id));
          const card = node('div', '', 'shop-row story-card rarity-' + s.rarity);
          const info = node('div', '', 'card-copy');
          info.append(node('b', s.favoriteFood), node('small', s.name + ' · 好感 Lv.' + tier.level + ' ' + tier.name),
            shopPrice(SNACK_CONFIG.coins, SNACK_CONFIG.wool));
          const actions = node('div', '', 'shop-actions');
          actions.append(button('喂给它吃', () => {
            const res = store.feedSheepSnack(s.id);
            session.save = res.save;
            if (!res.ok) return shop(res.reason, tab);
            audio.sheepTap();
            wallet();
            if (actorViews.has(s.id)) updateAura(s.id);
            shop('🍰 喂了「' + s.favoriteFood + '」！' + s.name + ' 好感 +' + res.gained, tab);
          }, 'primary'));
          card.append(node('span', '❤️ 好感 +' + SNACK_CONFIG.affection, 'card-badge'), avatar(s), info, actions);
          grid.append(card);
        }
        const banner = node('p', '🎉 常驻小羊已全部集齐 · 最爱零食铺开业啦！', 'snack-banner');
        return show('牧场商店', [tabs, balance, banner, grid], [backHome()]);
      }
      startTicker();
      if (tab === 'sheep') {
        const rows = rotation.sheepIds.map(id => {
          const s = sheepMeta[id];
          const owned = Object.hasOwn(session.save.sheepInventory, s.id);
          const cost = SHEEP_EXCHANGE_COST[s.rarity];
          const row = node('div', '', 'shop-row story-card rarity-' + s.rarity + (owned ? ' is-owned' : ''));
          const info = node('div', '', 'card-copy');
          info.append(node('b', s.name), node('small', s.skill.name + ' · ' + s.skill.desc));
          if (!owned) info.append(shopPrice(cost.coins, cost.wool));
          const actions = node('div', '', 'shop-actions');
          actions.append(owned ? node('span', '已拥有', 'exchange-badge') : button('立即邀请', () => {
            const result = store.exchangeSheep(s.id);
            session.save = result.save;
            wallet();
            if (!result.ok) return shop(result.reason, 'sheep');
            audio.giftOpen(s.rarity === 'hidden');
            shop('🎉 成功邀请' + s.name + '！已送入仓库', 'sheep');
          }, 'primary'));
          row.append(node('span', s.rarityLabel, 'card-badge'), avatar(s), info, actions);
          return row;
        });
        grid.append(...rows);
        return show('牧场商店', [tabs, balance, timer, grid,
          node('small', '✨ 隐藏小羊可通过三星礼盒或偶遇「神秘牧羊人」结缘！')], [backHome()]);
      }
      const rows = rotation.decorIds.map(id => {
        const def = DECORATIONS.find(d => d.id === id);
        const owned = session.save.decorOwned.includes(def.id);

        const row = node('div', '', 'shop-row story-card' + (def.hidden ? ' is-hidden-decor' : '') + (owned ? ' is-owned' : ''));
        const info = node('div', '', 'card-copy');
        info.append(node('b', def.name), node('small', def.desc));
        if (!owned) info.append(shopPrice(def.cost.coins, def.cost.wool));
        function buy(placeNow) {
          const result = store.buyDecoration(def.id);
          session.save = result.save;
          wallet();
          if (!result.ok) return shop(result.reason, 'decor');
          if (placeNow) return place();
          shop('已购入' + def.name, 'decor');
        }
        function place() {
          const { x, y } = Pasture.findOpenDecorSpot(def.id, activeDecor());
          session.save = store.placeDecoration(def.id, x, y, activePasture());
          home();
          placed({ id: def.id, x, y });
        }
        const actions = node('div', '', 'shop-actions');
        function add(label, handler, primary = false) {
          const action = button(label, handler, primary ? 'primary' : '');
          action.setAttribute('aria-label', label + def.name);
          actions.append(action);
        }
        if (owned) {
          actions.append(node('span', '已拥有', 'exchange-badge'));
          add('去仓库摆放', () => openWarehouse('decor'));
        } else {
          add('购买', () => buy(false));
          if (session.save.coins >= def.cost.coins && session.save.wool >= def.cost.wool) add('购买并摆放', () => buy(true), true);
        }
        if (def.hidden) row.append(node('span', '✨ 隐藏限定', 'hidden-badge card-badge'));
        row.append(illustrated(def.imageUrl, def.icon, 'decor-visual'), info, actions);
        return row;
      });
      grid.append(...rows);
      show('牧场商店', [tabs, balance, timer, grid],
        [button('📦 仓库装饰库', () => openWarehouse('decor')), backHome()]);
    }
    function pause() {
      closePastureMenu();
      clearChatter();
      stopStage();
      hideBubble();
    }
    return { render: renderStage, syncShepherdTimer, resume: resumeStage, pause, exitFullscreen: () => setFullscreen(false),
      wallet, shop, profile, getActorMood, placed, toast, woolVisual, shopPrice };
  }
  game.PastureView = { createPastureView };
})();
