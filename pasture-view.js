(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  function createPastureView({ store, session, ui, home, show, picker, visit, openWarehouse, startTicker, onOnboardingChange, openShepherd, openRescue }) {
    const { DATA, Audio: audio } = game;
    const { SHEEP_CATALOG, TILES } = DATA;
    const { $, modal, motion, node, button, illustrated, avatar, sheepRow } = ui;
    const backHome = () => button('返回牧场', home);
    // Pasture coordinates are normalized to the stage, including during a resize.
    const { Pasture } = game;
    const { PASTURE_STAGE: settings, DECORATIONS, ECONOMY } = DATA;
    const stage = $('pastureStage'), bubble = $('sheepBubble');
    const actorViews = new Map(), decorViews = new Map();
    let sim, frame, wakeTimer, lastTime, bubbleTimer, talking, drag, arranging = false;
    let depthItems = [], shepherdVisitId = null, shepherdView = null;
    let wolfView = null;
    let chatterEl = null, chatterTimer = null, celebrationRescuedName = '';
    const sheepMeta = Object.fromEntries(SHEEP_CATALOG.map(s => [s.id, s]));
    const { AFFECTION_CONFIG, TAG_LABELS, PERSONALITIES, PASTURES, PASTURE_TIMES, PASTURE_WEATHERS, SHEEP_EXCHANGE_COST } = DATA;
    const activePasture = () => session.save.activePasture === 'orchard' ? 'orchard' : 'meadow';
    const slotsKey = () => activePasture() === 'orchard' ? 'orchardSlots' : 'pastureSlots';
    const activeSlots = () => session.save[slotsKey()];
    const activeDecor = () => session.save.decorPlacedByPasture?.[activePasture()] || session.save.decorPlaced;
    let currentPastureId = null;
    let toastTimer;
    function toast(message) {
      const el = $('pastureToast');
      clearTimeout(toastTimer);
      el.textContent = message;
      el.hidden = false;
      toastTimer = setTimeout(() => { el.hidden = true; }, 2000);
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
      chatterEl = chatterTimer = null;
    }
    function showAmbientChatter(chatter) {
      if (talking || !chatter?.text) return;
      clearChatter();
      const speakerHeight = actorViews.get(chatter.actorId).el.offsetHeight * Pasture.perspectiveScale(chatter.y);
      const prefix = chatter.isConversation && chatter.speakerName ? chatter.speakerName + '：' : '';
      chatterEl = node('div', chatter.icon + ' ' + prefix + chatter.text, 'mood-chatter mood-' + chatter.mood);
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
      bubble.hidden = true;
    }
    function pet(sheep, a, keyboard) {
      clearChatter();
      if (sim) sim.conversation = null;
      hideBubble();
      const result = store.petSheep(a.id);
      session.save = result.save;
      if (!session.save.onboarding?.dismissed && !session.save.onboarding?.petted) {
        session.save = store.updateOnboarding({ petted: true });
        onOnboardingChange?.();
      }
      updateAura(a.id);
      audio.sheepTap();
      const hearts = Pasture.petActor(sim, a.id);
      talking = a;
      const details = button('详情 / 出战 ›', () => {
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
      const status = result.gained ? '好感 +' + result.gained : '摸头冷却中 · ' + Math.ceil(result.remainingMs/1000) + 's';
      bubble.replaceChildren(node('b', sheep.name + '　❤️ ' + status), pill, node('span', quote),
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
      if (!total) return resumeStage();
      if (!session.save.onboarding?.dismissed && !session.save.onboarding?.harvested) {
        session.save = store.updateOnboarding({ harvested: true });
        onOnboardingChange?.();
      }
      hideBubble();
      for (const id of ids) {
        session.save = store.addAffection(id, AFFECTION_CONFIG.woolHarvestPoints);
        updateAura(id);
      }
      wallet();
      audio.woolCollect();
      pastureFx({ x: actor?.x ?? 0.5, y: actor?.y ?? 0.7, symbol: '+' + total, wool: true });
      resumeStage();
    }
    const bulk = $('harvestAll');
    bulk.onclick = () => harvest();
    let readyCount = -1;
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
      const label = node('span', sheep.name, 'name-pill' + (active ? ' active' : ''));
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
      $('arrangeDecor').textContent = on ? '✅ 完成布置' : '⇄ 调整位置';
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
      const count = sim.actors.filter(a => a.woolReady).length;
      if (count !== readyCount) {
        readyCount = count;
        bulk.hidden = !count;
        bulk.replaceChildren(woolVisual(), ' 收羊毛 ×' + count);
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
      if (!sim.actors.length && !sim.shepherd && !sim.wolf) return;
      if (motion.matches) wakeTimer = setTimeout(() => pastureTick(performance.now()), 250);
      else frame = requestAnimationFrame(pastureTick);
    }
    function resumeStage() {
      stopStage();
      pastureTick(performance.now());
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
      $('weatherToggle').textContent = wDef.icon + ' ' + wDef.name;
      for (const t of PASTURE_TIMES) panel.classList.toggle('time-' + t.id, t.id === session.save.pastureTime);
      const tDef = PASTURE_TIMES.find(t => t.id === session.save.pastureTime) || PASTURE_TIMES[0];
      $('timeToggle').textContent = tDef.icon + ' ' + tDef.name;
      $('pastureSwitch').replaceChildren(...PASTURES.map(p => {
        const unlocked = session.save.unlockedLevel >= p.unlockLevel;
        const btn = button(unlocked ? p.icon + ' ' + p.name : '🔒 ' + p.name, () => {
          if (!unlocked) return toast('通关第 ' + (p.unlockLevel - 1) + ' 关解锁' + p.name + '！');
          session.save = store.setActivePasture(p.id);
          home();
        }, unlocked ? '' : 'locked');
        btn.setAttribute('aria-pressed', String(p.id === pId));
        return btn;
      }));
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
      const timer = node('div', '', 'shop-timer-bar');
      const clock = node('span', game.Shop.formatCountdown(rotation.expiresAt - Date.now()));
      clock.id = 'shopCountdown';
      clock.dataset.tab = tab;
      const refresh = button('🔄 换一批 (' + DATA.SHOP_CONFIG.manualRefreshCoins + '🪙)', () => {
        const result = store.refreshShopManual();
        session.save = result.save;
        wallet();
        shop(result.ok ? '已换新商品' : result.reason, tab);
      });
      timer.append('⏳ 下次刷新 ', clock, refresh);
      startTicker();
      const tabs = node('div', '', 'shop-tabs');
      const decorTab = button('🎨 装饰小铺', () => shop('', 'decor'));
      decorTab.setAttribute('aria-pressed', String(tab === 'decor'));
      const sheepTab = button('🐑 邀请小羊', () => shop('', 'sheep'));
      sheepTab.setAttribute('aria-pressed', String(tab === 'sheep'));
      tabs.append(decorTab, sheepTab);
      const balance = node('p', '', 'balance');
      balance.append('🪙 ' + session.save.coins + '　', woolVisual(), ' ' + session.save.wool + (message ? '　' + message : ''));
      if (tab === 'sheep') {
        const rows = rotation.sheepIds.map(id => {
          const s = sheepMeta[id];
          const owned = Object.hasOwn(session.save.sheepInventory, s.id);
          const cost = SHEEP_EXCHANGE_COST[s.rarity];
          const row = node('div', '', 'shop-row');
          const info = node('div', '');
          const title = node('b', s.name + ' · ' + s.rarityLabel);
          info.append(title, node('small', s.skill.name + ' · ' + s.skill.desc));
          if (!owned) {
            const price = node('strong', '');
            price.append('🪙 ' + cost.coins + '　', woolVisual(), ' ' + cost.wool);
            info.append(price);
          }
          const right = owned ? node('span', '已拥有', 'exchange-badge') : button('立即邀请', () => {
            const result = store.exchangeSheep(s.id);
            session.save = result.save;
            wallet();
            if (!result.ok) return shop(result.reason, 'sheep');
            audio.giftOpen(s.rarity === 'hidden');
            shop('🎉 成功邀请' + s.name + '！已送入仓库', 'sheep');
          }, 'primary');
          row.append(avatar(s), info, right);
          return row;
        });
        return show('牧场商店', [tabs, balance, timer, ...rows,
          node('small', '✨ 隐藏小羊可通过三星礼盒或偶遇「神秘牧羊人」结缘！')], [backHome()]);
      }
      const rows = rotation.decorIds.map(id => {
        const def = DECORATIONS.find(d => d.id === id);
        const owned = session.save.decorOwned.includes(def.id);

        const row = node('div', '', 'shop-row');
        const info = node('div', '');
        info.append(node('b', def.name), node('small', def.desc));
        if (!owned) {
          const price = node('strong', '');
          price.append('🪙 ' + def.cost.coins + '　', woolVisual(), ' ' + def.cost.wool);
          info.append(price);
        }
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
        row.append(illustrated(def.imageUrl, def.icon, 'decor-visual'), info, actions);
        return row;
      });
      show('牧场商店', [tabs, balance, timer, ...rows],
        [button('📦 仓库装饰库', () => openWarehouse('decor')), backHome()]);
    }
    function pause() {
      clearChatter();
      stopStage();
      hideBubble();
    }
    return { render: renderStage, syncShepherdTimer, resume: resumeStage, pause, wallet, shop, profile, placed, toast, woolVisual };
  }
  game.PastureView = { createPastureView };
})();
