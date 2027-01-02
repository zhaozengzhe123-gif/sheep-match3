"""M11 static checks and an independent, deterministic Python balance simulation."""
import struct
import json
import re
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
scripts = ["data.js", "storage.js", "engine.js", "wolf.js", "sheep.js", "pasture.js", "shop.js", "audio.js", "pasture-view.js", "modals-view.js", "battle-controller.js", "reward.js", "game-controller.js", "app.js"]
required = scripts + ["index.html", "style.css", "README.md", "tests/selftest.html", "tests/verify.py"]
errors = []


def check(condition, label):
    print("PASS" if condition else "FAIL", label)
    if not condition:
        errors.append(label)


class Scripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = []

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            self.tags.append(dict(attrs))


files = {}
for name in required:
    path = ROOT / name
    files[name] = path.read_text(encoding="utf-8-sig") if path.is_file() else ""
    check(files[name].strip(), name)

parser = Scripts()
parser.feed(files["index.html"])
check([tag.get("src") for tag in parser.tags] == scripts and
      all("defer" in tag and "async" not in tag and
          tag.get("type", "").lower() != "module" for tag in parser.tags), "ordered classic deferred scripts")
check(all("globalThis.SheepMatch3 = globalThis.SheepMatch3 || {}" in files[name] and
          not re.search(r"\b(import|export)\b", files[name]) for name in scripts), "classic namespace")
for name in ["engine.js", "wolf.js", "sheep.js", "pasture.js", "shop.js"]:
    check(not re.search(r"document|window|localStorage|HTMLElement|querySelector|AudioContext|requestAnimationFrame",
                        files[name], re.I), name + " isolation")

# DATA is a literal. Parse the nested arrays and objects together.
literal = files["data.js"].split("game.DATA = ", 1)[1].split(";", 1)[0]
data = json.loads(re.sub(r"(\w+)\s*:", r'"\1":', literal).replace("'", '"'))
check(data.get("DEV_MODE") is True, "boolean DEV_MODE flag")
tiles = data["TILES"]
check([(t["id"], t["icon"]) for t in tiles] == list(zip(
    "leaf apple bell yarn star berry".split(), "🌿🍎🔔🧶⭐🍓")) and
    len({t["tint"] for t in tiles}) == 6, "six distinct tiles")
levels = data["LEVELS"]
tile_ids = [t["id"] for t in tiles]
tiers = data["DIFFICULTY_TIERS"]


def valid_level(level, index):
    R, C = level["rows"], level["cols"]
    mud_cells = [(r, c) for r, c, _ in level.get("mud", [])]
    ice_cells = [(r, c) for r, c, _ in level.get("ice", [])]
    crate_cells = [(r, c) for r, c, _ in level.get("crate", [])]
    blocked_list = [(r, c) for r, c in level.get("blocked", [])]
    void_list = [(r, c) for r, c in level.get("voids", [])]
    blocked = set(blocked_list)
    voids = set(void_list)
    valid_goals = True
    for goal in level["goals"]:
        if goal["type"] in ("mud", "ice", "crate"):
            continue
        if (goal["type"] == "collect" and goal["tile"] in tile_ids[:level["tileCount"]]
                and isinstance(goal["count"], int) and goal["count"] > 0):
            continue
        valid_goals = False
    all_obs = mud_cells + ice_cells + crate_cells
    return (valid_goals and level["id"] == index and 6 <= R <= 9 and 6 <= C <= 9 and
            level["chapter"] == (index - 1) // 6 + 1 and level.get("tier") in tiers and
            level["difficultyLabel"] and level["moves"] > 0 and level["minInitialMoves"] >= 1 and
            0 < level["targetScore"] == level["stars"][0] < level["stars"][1] < level["stars"][2] and
            len(set(mud_cells)) == len(mud_cells) and len(set(ice_cells)) == len(ice_cells) and
            len(set(crate_cells)) == len(crate_cells) and len(blocked) == len(blocked_list) and
            len(voids) == len(void_list) and blocked.isdisjoint(voids) and
            set(crate_cells).isdisjoint(mud_cells) and set(crate_cells).isdisjoint(ice_cells) and
            all(0 <= r < R and 0 <= c < C for r, c in blocked_list + void_list) and
            all(0 <= r < R and 0 <= c < C and (r, c) not in blocked and (r, c) not in voids for r, c in all_obs))


check(set(tiers) == {"easy", "normal", "hard", "boss"} and tiers["boss"]["bonusCoins"] == 30,
      "M27 four difficulty tiers and boss coin bonus")
check(len(levels) == 24 and all(valid_level(l, i) for i, l in enumerate(levels, 1)),
      "M27/M28 twenty-four valid multi-size levels with void/crate/ice/mud layouts and stars")
shapes = {(l["rows"], l["cols"]) for l in levels}
check(len(shapes) >= 7 and (6, 6) in shapes and (9, 9) in shapes and
      any(r != c for r, c in shapes) and sum(1 for l in levels if l.get("voids")) >= 15 and
      all(t in files["engine.js"] for t in ("voidCell", "isSolidBlocker", "stepDiagonalSlide", "settleVerticalAndSpawn")) and
      all(t in files["game-controller.js"] for t in ("--cols", "--rows", "classList.add('void')", "grid.classList.toggle('shaped'")) and
      all(t in files["style.css"] for t in (".tile.void", "#grid.shaped", "repeat(var(--cols")),
      "M28 dynamic 6x6-9x9 shapes, transparent voids and diagonal sliding gravity")
check(all(l["crate"] for l in levels[6:12]) and all(l["ice"] for l in levels[12:18]) and
      all(l["crate"] and l["ice"] and l["mud"] for l in levels[18:24] if l["id"] in (19,21,22,23,24)),
      "M27 chapter obstacle progression (Ch2 crate, Ch3 ice, Ch4 combo)")
check(data["PITY_CONFIG"] == dict(failStreakThreshold=2, goalTileBoost=1.35), "refill pity settings")
catalog = data["SHEEP_CATALOG"]
check(data["PROFILE_CONFIG"] == dict(maxNicknameLength=8, bestFriendBadgeLevel=5,
      bestFriendBadgeIcon="👑", bestFriendBadgeLabel="挚友纪念徽章"), "M24 profile settings")
by_id = {s["id"]: s for s in catalog}
check(len(by_id) == 12 and all(s.get("favoriteFood", "").strip() and
      s.get("bestFriendId") != s["id"] and by_id.get(s.get("bestFriendId"), {}).get("bestFriendId") == s["id"] and
      [entry["level"] for entry in s.get("stories", [])] == [1,3,5] and
      all(entry["title"].strip() and entry["text"].strip() for entry in s["stories"])
      for s in catalog), "M24 mutual friends, favorite foods and 36 diary entries")
check({(s["id"], s["rarity"], s["wolfWeight"]) for s in catalog} >= {
    ("cloud", "normal", 1), ("wool", "normal", 1), ("bell", "rare", 2.5),
    ("golden", "hidden", 5), ("night", "hidden", 5)} and
    all("avatarUrl" in s and s["rarityLabel"] and s["quote"] for s in catalog), "three sheep tiers and skins")
check(len({s["id"] for s in catalog}) == len(catalog) and
      {"extra_moves","clear_line","boost_goal_tile","score_boost","clear_color"} <=
      {s["skill"]["type"] for s in catalog} and
      all(isinstance(s["tags"], list) and s["skill"]["name"] and s["skill"]["desc"] and
          isinstance(s["skill"]["params"], dict) for s in catalog), "catalog skill archetypes and tags")
pasture = data["PASTURE_CONFIG"]
check(pasture["scoreBonusPerSheep"] == .04 and pasture["battlePointsPerSheep"] == .03 and
      {"meadow_chorus","starlight_guard"} <= {b["id"] for b in pasture["synergies"]} and
      all(b["tag"] and b["minCount"] > 0 and b["effect"] for b in pasture["synergies"]), "pasture and synergies")
for name in ("sheep.js", "engine.js", "wolf.js", "pasture.js", "shop.js", "pasture-view.js", "modals-view.js", "battle-controller.js", "reward.js", "game-controller.js", "app.js"):
    code = files[name]
    if name not in ("pasture.js", "pasture-view.js", "app.js"):
        code = re.sub(r"""(?:chosen|kind)\s*[:=]+\s*'wool'|\[\s*'wool',""", "kind: 'fiber'", code)
    check(not re.search(r"""['"](?:cloud|wool|bell|golden|night|berry|clover|sun|wheat|garland|scarf|ribbon)['"]""", code), name + " independent of sheep IDs")
scoring = data["SCORING"]
check(scoring == dict(perTile=15, fourBonus=45, lineBonus=70, mudBonus=35, iceBonus=40, crateBonus=45,
                      comboStep=0.35, bonusPoints=300, moveBonus=150, repeatThreeStarBonus=150),
      "scoring")
wolf = data["WOLF_CONFIG"]
check(wolf["raidChance"] == {"pasture": 0.1, "warehouse": 0.04, "emptyPasture": 0.4}, "M15 raid probabilities")
check(wolf["trackGoal"] == 3 and wolf["captureRescueChances"] == 5 and wolf["defendBonusRescueChances"] == 5 and
      set(wolf["defenseByRarity"]) == {"normal", "rare", "hidden", "empty"} and
      set(wolf["rescueByRarity"]) == {"normal", "rare", "hidden"}, "wolf battles and chances")
check(data.get("ONBOARDING_CONFIG") == dict(starterLevelId=1, starterSkillType="extra_moves",
      rewardCoins=60, rewardWool=3), "M12 starter and onboarding rewards")
boosters = data["BOOSTERS"]
check(set(boosters) == {"hammer", "shuffle", "extraMoves"} and
      {key: (b["id"], b["coins"], b["wool"], b["starter"], b["maxPerGame"]) for key,b in boosters.items()} ==
      {"hammer": ("hammer",45,1,1,2), "shuffle": ("shuffle",35,1,1,2), "extraMoves": ("extraMoves",60,2,1,2)}, "M23/M37 booster costs, starting stock and limits")
quests = data["DAILY_QUESTS"]
check(len(quests) == 3 and [(q["id"], q["target"], q["coins"], q["wool"], q["boosters"]) for q in quests] ==
      [("pet",3,40,1,{}), ("harvest",2,50,0,{"hammer":1}), ("clear",1,60,2,{"extraMoves":1})] and
      data["DAILY_BONUS"] == {"coins":80, "wool":3, "boosters":{}}, "M23 daily quests and bonus")
fields = """dailyChallengeClaimedDates winStreak starlightSlots dailyChallenge forestSlots sheepRecords stats wolfDefends wolfRescues maxCombo levelsCleared bestWinStreak boosters dailyQuests starterSheepClaimed onboarding dismissed rewardClaimed petted harvested battledWithCompanion shopRotation shepherdVisit shepherdCooldown orchardSlots decorPlacedByPasture activePasture pastureTime pastureWeather claimedMilestones petCooldownAt coins wool sheepAffection woolReadyAt decorOwned decorPlaced version unlockedLevel levelStars levelFailStreak bonusPoints sheepInventory status unlockedAt capturedAt
            trackProgress capturedFrom rescueBadges pastureSlots activeSheepId levelFirstThreeStarClaimed activeBattle wolfState rescueChances cooldownGames"""
check(all(re.search(r"\b" + field + r"\s*:", files["storage.js"]) for field in fields.split()),
      "legacy save fields and per-level streaks")
for name, methods in {
    "storage.js": "cleanNickname setSheepNickname recordSheepBattle recordMaxCombo consumeBooster getDailyStatus claimDailyQuest claimDailyBonus encodeSaveCode decodeSaveCode exportSaveCode importSaveCode "
                  "claimStarterSheep updateOnboarding claimOnboardingReward ensureShopRotation refreshShopManual forceRefreshShop spawnShepherdVisit clearShepherdVisit tickShepherdCooldown buyShepherdOffer load save recordLevelResult unlockSheep addBonusPoints placeOnPasture recallToWarehouse "
                  "applyDefenseOutcome applyRescueOutcome tickWolfCooldown advanceWolfTrack unlockAllLevels setRescueChances "
                  "setActiveSheep claimLevelFirstThreeStar saveActiveBattle clearActiveBattle setActivePasture setPastureTime setPastureWeather exchangeSheep claimMilestone "
                  "addCoins addWool addAffection feedSheepSnack collectAllWool petSheep collectWool markAllWoolReady buyDecoration placeDecoration removeDecoration recordDailyChallengeResult getTodayKey",
    "shop.js": "isRotationExpired generateRegularRotation isShepherdActive shouldTriggerShepherd generateShepherdVisit formatCountdown",
    "pasture-view.js": "createPastureView",
    "modals-view.js": "createModalsView",
    "battle-controller.js": "createBattleController",
    "reward.js": "createRewardView",
    "game-controller.js": "createGameController",
    "pasture.js": "computeCoverRect pickNonRepeatingLine buildDialoguePool pickConversation resolveSheepMood formatMoodLine triggerRescueCelebration isInWolfZone avoidWolfPoint enterReturningActor createWolfActor stepWolf createShepherdActor stepShepherd greetShepherd perspectiveScale getAffectionTier checkDecorOverlap findOpenDecorSpot clampPoint sortByDepth createSimulation stepSimulation petActor callActorsTo attractToDecor",
    "sheep.js": "sanitizeNickname formatSheepDisplayName formatSheepShortName computeCompanionDays buildSheepProfile computePastureStats "
                "pickStarterSheep getOnboardingStep getGrazingSheep getActiveCompanion computePastureBonus createSkillRuntime chargeSkill "
                "consumeSkillUse getOpeningExtraMoves mergeSpawnBias getScoreMultiplier getWolfDamageMultiplier "
                "getMudBonusAddon pickSkillTarget pickCompanionCheer formatSkillBadge recommendCompanion",
    "engine.js": "pickHintMove createBoard resolveSwap resolveSkillEffect findMatches findValidMoves reshuffle drawThreeStarReward drawGiftBoxReward calculateStars "
                 "countMudLayers countIceLayers countCrateLayers createGoalProgress applyStepToGoals areGoalsComplete computeLevelStars getSpawnBias extractGoalHits planMoveBonusShots buildDailyChallenge getWinStreakTier applyWinStreakBoosters",
    "wolf.js": "getOwnedSheep getCapturedSheep computeTargetWeights pickWolfTarget shouldTriggerRaid getDefenseTier "
               "chapterForUnlockedLevel getChapterSpec buildDefenseBattle buildRescueBattle countShieldCrates countCageLayers "
               "pickWeakTile createBattleRuntime didInterruptCounter isBattleWon computeStepDamage applyWolfCounterattack "
               "resolveBattleTurn resolveDefenseState resolveRescueState describeRescueReturn advanceTrackState"
}.items():
    check(all(re.search(r"\bfunction\s+" + method + r"\s*\(|\bconst\s+" + method + r"\s*=", files[name])
              for method in methods.split()), name + " logic entry points")
check("wrapCanvasText" in files["pasture.js"] and "setBgmEnabled" in files["storage.js"], "M26 pure helpers and BGM store API")
check("reset:" in files["storage.js"] and "sheep-match3.v1" in files["storage.js"], "reset and v1 save key")
runtime = "\n".join(files[name] for name in scripts + ["index.html", "style.css"])
check(not re.search(r"new\s+Audio\b|<audio\b|\blog[-_ ]?in\b|\bsign[-_ ]?in\b|登录|\.(mp3|wav|ogg)\b",
                    runtime, re.I), "no login or external audio")
audio = files["audio.js"]
app = "\n".join(files[name] for name in ("app.js", "modals-view.js", "battle-controller.js", "reward.js", "game-controller.js"))
view = files["pasture-view.js"]
ui = app + "\n" + view
methods = "select swap invalid clear special shuffle blast rainbow skill wolfRaid wolfCapture wolfFlee rescueRally rescueFarewell wolfHit win lose sheepTap woolCollect decorPlace giftOpen".split()
check(not re.search(r"\}\s*\n    (?:%s)\(" % "|".join(methods), audio.split("game.Audio =")[-1]),
      "audio method separators")
check(all(token in audio for token in ("game.Audio =", "window.AudioContext", "window.webkitAudioContext",
      "if (!Context)", "catch", "createOscillator", "exponentialRampToValueAtTime", "setMuted", "isMuted"))
      and all(m+"(" in audio and "audio."+m+"(" in ui for m in methods),
      "guarded Web Audio synthesis and game event cues")
check("soundMuted: false" in files["storage.js"] and "setSoundMuted" in files["storage.js"]
      and "store.setSoundMuted(" in files["app.js"] and "audio.setMuted(" in files["app.js"],
      "persistent mute control")
check(all(token in audio for token in ("setBgmEnabled", "isBgmEnabled", "isBgmPlaying", "bgmGain", "musicBoxNote"))
      and "bgmEnabled: true" in files["storage.js"] and "raw.bgmEnabled !== false" in files["storage.js"]
      and all(token in app for token in ("bgmHome", "bgmPlay", "store.setBgmEnabled(", "audio.setBgmEnabled(")),
      "M26 synthesized music-box BGM toggle and persistence")
check(all(token in app for token in ("tile-particle", "burstPalette", "victory-stage", "staged-stars", "score-tally", "tally-final"))
      and all(token in files["style.css"] for token in (".tile-particle", "tileParticleBurst", ".victory-stage", ".staged-stars", ".score-tally")),
      "M26 tile burst particles and staged victory celebration")
art = data["ART"]
portraits = {s["id"]: s["avatarUrl"] for s in catalog}
icons = {t["id"]: t["iconUrl"] for t in tiles}
check(art == {
          "mapMeadow": "assets/bg/map-meadow.png",
          "mapOrchard": "assets/bg/map-orchard.png",
          "mapForest": "assets/bg/map-forest.png",
          "mapStarlight": "assets/bg/map-starlight.png",
          "shepherd": "assets/npc/shepherd.png",
          "brandSheep": "assets/sheep/cloud.png",
          "pastureBg": "assets/bg/pasture-bg.png",
          "orchardBg": "assets/bg/orchard-bg.png",
          "forestBg": "assets/bg/forest-bg.png",
          "starlightBg": "assets/bg/starlight-bg.png",
          "wolfNormal": "assets/wolf/wolf-normal.png",
          "wolfHurt": "assets/wolf/wolf-hurt.png",
          "wolfPaw": "assets/wolf/wolf-paw.png",
          "wolfLoom": "assets/wolf/wolf-loom.png",
          "wolfSmug": "assets/wolf/wolf-smug.png",
          "wolfPalms": "assets/wolf/wolf-palms.png",
          "wolfFlee": "assets/wolf/wolf-flee.png",
          "wolfWalkaway": "assets/wolf/wolf-walkaway.png",
          "wolfPasture": "assets/wolf/wolf-pasture.png",
          "tileCrate": "assets/tiles/crate.png",
          "tileIce": "assets/tiles/ice.png",
          "tileFence": "assets/tiles/fence.png",
          "tileMud": "assets/tiles/mud.png",
      } and
      portraits == {s["id"]: f"assets/sheep/{s['id']}.png" for s in catalog} and
      icons == {t["id"]: f"assets/tiles/{t['id']}.png" for t in tiles},
      "art slots, maps, sheep portraits and tile illustrations")


def valid_png(url, dimensions=None):
    if not isinstance(url, str) or not url.endswith(".png"):
        return False
    path = (ROOT / url).resolve()
    if ROOT / "assets" not in path.parents or not path.is_file():
        return False
    with path.open("rb") as source:
        header = source.read(24)
    return (len(header) == 24 and header[:16] == b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
            and min(struct.unpack(">II", header[16:])) >= 128
            and (dimensions is None or struct.unpack(">II", header[16:]) == dimensions))


check(levels[2]["difficultyLabel"] == "地形 · 清泥绕栏", "indestructible fence label")
check(data["TAG_LABELS"] == dict(meadow="青草系", orchard="果园系", starlight="星光系", treasure="珍宝系"),
      "Chinese sheep tags")
moods = data["SHEEP_MOODS"]
check(set(moods) == {"excited", "scared", "missing", "sleepy", "affectionate", "happy"} and
      all(m.get("id") == key and m.get("icon") and m.get("label") and m.get("fx") and
          isinstance(m.get("lines"), list) and len(m["lines"]) == 3 and all(m["lines"])
          for key, m in moods.items()), "M20 six sheep moods and dialogue")
personalities = data["PERSONALITIES"]
expected_traits = {
    "clingy": ("温柔黏人", ["picnic"], 1, 2, "💕", "comfort", "comfort"),
    "sleepy": ("慵懒贪吃", ["hay"], .78, .85, "💤", "nap", "startled"),
    "lively": ("活泼好奇", ["chime","picnic"], 1.28, 1.4, "♪", "splash", "dart"),
    "elegant": ("爱美优雅", ["flower","chime"], .92, 1, "✨", "shelter", "huddle"),
    "mystic": ("安静神秘", ["house","chime"], .86, .95, "⭐", "observe", "watch"),
    "timid": ("胆小害羞", ["house"], .9, .9, "🍀", "shelter", "hide"),
    "brave": ("勇敢热心", ["picnic","chime"], 1.12, 1.3, "☀️", "normal", "guard")
}
check({key: (p["name"],p["preferredDecor"],p["speedMul"],p["callPriority"],p["idleFx"],p["rainBehavior"],p["wolfBehavior"])
       for key,p in personalities.items()} == expected_traits and
      all(len(p["lines"]) >= 3 for p in personalities.values()) and
      all(s["personality"] in personalities and len(set(s["quotes"])) >= 6 and
          set(s["tags"]) <= data["TAG_LABELS"].keys() for s in catalog), "personality archetypes and quotes")
dialogues = data["PASTURE_DIALOGUES"]
groups = {"weatherLines": {"clear","rain","leaves","snow"}, "timeLines": {"morning","dusk","night"},
          "affectionLines": {"low","mid","high"}}
scripts_by_id = {c["id"]: c for c in dialogues["conversations"]}
check(all(set(dialogues[key]) == keys and all(len(lines) == 4 for lines in dialogues[key].values())
          for key,keys in groups.items()) and len(scripts_by_id) >= 8 and
      scripts_by_id["starlight_friends"]["speakers"] == ["cloud","night"] and
      all({t["speaker"] for t in c["turns"]} == {0,1} for c in scripts_by_id.values()),
      "M21 contextual dialogue pools and two-speaker scripts")
check(data["AFFECTION_CONFIG"] == dict(petPoints=2,petCooldownMs=30000,levelWinPoints=6,
      rescueWinPoints=15,woolHarvestPoints=1) and
      [(t["level"],t["min"],t["name"],t["icon"],t["aura"]) for t in data["AFFECTION_LEVELS"]] == [
          (1,0,"初次见面","🌱",None),(2,20,"渐渐熟悉","🍀",None),(3,60,"亲密伙伴","🌸","petals"),
          (4,150,"心有灵犀","✨","glow"),(5,300,"最好的朋友","👑","starlight")], "five affection tiers and gains")
check(len(data["CHAPTERS"]) == 4 and
      [c["range"] for c in data["CHAPTERS"]] == [[1,6],[7,12],[13,18],[19,24]], "M27 four adventure chapters")
check(len(catalog) == 12 and set(by_id) == {"cloud","wool","bell","golden","night","berry","clover","sun",
      "wheat","garland","scarf","ribbon"} and all(sum(s["rarity"] == tier for s in catalog) == 4
      for tier in ("normal","rare","hidden")) and next((s["id"] for s in catalog if s["rarity"] == "normal"
      and s["skill"]["type"] == "extra_moves"), None) == "cloud", "M25 twelve sheep, balanced rarities and original starter")
check(any(b["id"] == "orchard_feast" for b in pasture["synergies"]) and
      any(b["id"] == "treasure_spark" and b["tag"] == "treasure" and b["minCount"] == 2 and
          b["effect"] == {"scoreBonus": .06} for b in pasture["synergies"]), "M25 orchard and treasure synergies")
check(all(scripts_by_id.get(key, {}).get("speakers") == pair and scripts_by_id[key].get("weather") == weather
          and len(scripts_by_id[key]["turns"]) == 3 for key, pair, weather in [
              ("wheat_and_garland", ["wheat","garland"], "clear"),
              ("scarf_and_ribbon", ["scarf","ribbon"], "snow")]), "M25 clear and snowy friendship conversations")
check(data["ECONOMY"] == dict(levelWinCoins=[0,30,50,80], repeatThreeStarCoins=25,fullAlbumCoins=60,
      defenseWinCoins=60,rescueWinCoins=80,woolCooldownMs=45000,woolPerHarvest=1),
      "currency rewards and wool timing")
check(data["PASTURE_STAGE"] == dict(bounds=dict(minX=.08,maxX=.92,minY=.5,maxY=.9),
      socialDistance=.115, socialCooldownMs=6500), "pasture movement and social settings")
decor = data["DECORATIONS"]
check([(d["id"], d["cost"]["coins"], d["cost"]["wool"]) for d in decor] ==
      [("picnic",80,0),("flower",100,3),("hay",120,5),("chime",160,8),("house",220,12),
       ("lantern",420,24),("swing",480,28),("fountain",560,34)]
      and all(d["imageUrl"] == "assets/decor/" + d["id"] + ".png" and d["fx"] and d["desc"] for d in decor),
      "eight decorative props and prices")
check({d["id"] for d in decor if d.get("ground")} == {"picnic","flower"}, "ground decoration layer")
urls = dict.fromkeys([*art.values(), *portraits.values(), *icons.values(), *(d["imageUrl"] for d in decor)])
check(len(urls) == 48 and all(urls), "48 distinct illustration paths")
dimensions = {art["mapMeadow"]: (960, 720), art["mapOrchard"]: (960, 720),
              art["mapForest"]: (960, 720), art["mapStarlight"]: (960, 720),
              art["forestBg"]: (1120, 960), art["starlightBg"]: (1120, 960),
              art["tileCrate"]: (160, 160), art["tileIce"]: (160, 160), art["tileFence"]: (160, 160),
              art["tileMud"]: (160, 160),
              art["wolfPaw"]: (384, 384), art["wolfLoom"]: (512, 512),
              art["wolfSmug"]: (512, 512), art["wolfPalms"]: (448, 448),
              art["wolfFlee"]: (512, 512), art["wolfWalkaway"]: (512, 512),
              art["wolfPasture"]: (256, 256),
              **{portraits[key]: (256, 256) for key in ("wheat","garland","scarf","ribbon")}}
for url in urls:
    if url is not None:
        size = dimensions.get(url)
        check(valid_png(url, size), f"PNG header and dimensions {url}")
check(all('id="' + name + '"' in files["index.html"] for name in ("homeView", "playView", "grid", "modal")),
      "home and play views")
manifest_path = ROOT / "manifest.webmanifest"
manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.is_file() else {}
check(manifest.get("display") == "standalone" and manifest.get("short_name") and
      all(valid_png(ic["src"], tuple(int(v) for v in ic["sizes"].split("x"))) for ic in manifest.get("icons", [])) and
      len(manifest.get("icons", [])) == 2 and
      all(tag in files["index.html"] for tag in ('rel="manifest"', 'name="theme-color"', 'rel="apple-touch-icon"')),
      "M26 PWA manifest, meta tags and app icons")
ids = re.findall(r'\bid="([^"]+)"', files["index.html"])
refs = set(re.findall(r"\$\('([^']+)'\)", ui))
check(len(ids) == len(set(ids)) and refs <= set(ids), "unique markup IDs and resolved UI references")
check(all(token in view for token in ("activeChatter", "talkingQuote", "drawSpeechBubble", "Pasture.wrapCanvasText(", "fsPasture"))
      and "fsPasture" in refs,
      "M26 postcard speech bubbles and fullscreen pasture switch")
check([ch.get("bgUrl") for ch in data["CHAPTERS"]] == [art["mapMeadow"], art["mapOrchard"], art["mapForest"], art["mapStarlight"]] and
      len(levels) == 24 and all(len(l["mapPos"]) == 2 and all(10 <= v <= 90 for v in l["mapPos"]) for l in levels) and
      all(t in app and "." + t in files["style.css"] for t in
          ("map-bg", "map-fog", "map-companion", "trail-locked", "trail-lit")) and
      "aspect-ratio: 4 / 3" in files["style.css"], "M27 four calibrated maps, fog and companion")
check([w["id"] for w in data["PASTURE_WEATHERS"]] == ["clear", "rain", "leaves", "snow"] and
      "weatherToggle" in refs and "store.setPastureWeather(" in view and
      all(t in files["index.html"] and "." + t in files["style.css"] for t in
          ("weather-layer", "bee", "bird", "sway-tuft")) and
      all("'" + state + "'" in files["pasture.js"] for state in
          ("nap", "roll", "pair_walk", "chase", "house_rest")), "M14 weather, wildlife and sheep behaviors")
check({"goalBar", "pityBadge"} <= refs, "live goal and pity HUD")
check(data["SHOP_CONFIG"] == dict(refreshIntervalMs=1800000, manualRefreshCoins=30, decorSlots=3, sheepSlots=2)
      and data["SHEPHERD_CONFIG"] == dict(visitChance=.25,cooldownGames=2,stayDurationMs=900000,
      discounts=[.85,.9,1],greetings=data["SHEPHERD_CONFIG"]["greetings"])
      and len(data["SHEPHERD_CONFIG"]["greetings"]) == 4, "shop and encounter configuration")
check({d["id"] for d in decor if d.get("hidden")} == {"lantern","swing","fountain"}
      and any(d["id"] == "lantern" and d.get("glowNight") for d in decor), "three hidden props and lantern")
check({"openShop","openWarehouse"} <= refs and "shepherdMarker" not in ids and "game.Shop =" in files["shop.js"]
      and all(t in ui for t in ("openShepherdShop(", "shopCountdown", "shepherdCountdown", "store.buyShepherdOffer(",
          "openWarehouse('decor')", "已得装饰", "pasture.placed(", "store.ensureShopRotation(", "Shop.shouldTriggerShepherd(",
          "rotation.decorIds", "rotation.sheepIds", "clearInterval(", "visibilitychange"))
      and all(t in files["style.css"] for t in (".glow-night", ".shop-timer-bar", ".shepherd-portrait")),
      "rotating stock, shepherd timers and warehouse placement")
check("shepherdMarker" not in ui + files["style.css"] and
      all(t in files["style.css"] for t in (".pasture-shepherd", ".pack-bubble", ".shepherd-pill", "shepherdArrive")) and
      all(t in view for t in ("'pasture-shepherd'", "'pack-bubble'", "'shepherd-pill'", "Pasture.greetShepherd(",
          "if (!sim.actors.length && !sim.shepherd && !sim.wolf)", "bubble-shepherd-time")) and
      "openShepherd: openShepherdShop" in app and "pasture.syncShepherdTimer()" in app,
      "M13 roaming shepherd, conversation and expiry")
check("wolfMarker" not in ids and "wolfMarker" not in ui + files["style.css"] and
      all(t in files["style.css"] for t in (".pasture-wolf", ".wolf-hostages", ".wolf-badge", ".wolf-pill")) and
      all(t in view for t in ("'pasture-wolf'", "'roaming-wolf'", "Pasture.createWolfActor(", "openRescue?.()",
          "game.Wolf.getCapturedSheep(", "if (!sim.actors.length && !sim.shepherd && !sim.wolf)")) and
      "openRescue: rescue" in app and "state: 'sit'" in files["pasture.js"] and
      all(t in view for t in ("DATA.ART.wolfPasture", "const wolfPresent = lost.length > 0 && chances > 0",
          "sim.wolf = wolfPresent ?", "if (sim.wolf) mountWolf(", "a.state === 'sit'")) and
      ".pasture-wolf.locked" not in files["style.css"], "M18 seated wolf and captives only with active rescue chances")
check("onboardingCard" in ids and all(token in app for token in (
      "$('onboardingCard')", "onOnboardingChange: renderOnboarding", "Sheep.getOnboardingStep(",
      "Sheep.pickStarterSheep(", "store.claimOnboardingReward(", "battledWithCompanion: true",
      "skipEvents: true", "immediateWool: true")) and
      0 <= app.find("store.claimStarterSheep(") < app.find("store.claimLevelFirstThreeStar(") and
      all(t in view for t in ("petted: true", "harvested: true", "onOnboardingChange?.()")),
      "M12 guide, starter before gift and live pasture progress")
check({"chapterTabs","levelCard","levelInfo","pastureSwitch","timeToggle","milestones"} <= set(ids) and
      "giftBox" in app and "audio.giftOpen(" in app and "drawGiftBoxReward(" in app and
      "exchangeSheep(" in view and "claimMilestone(" in app and
      len(data["PASTURES"]) == 4 and [p["id"] for p in data["PASTURES"]] == ["meadow","orchard","forest","starlight"] and
      len(data["PASTURE_TIMES"]) == 3 and len(data["STAR_MILESTONES"]) == 6 and
      data["STAR_MILESTONES"][-1]["stars"] == 72 and
      data["GIFT_BOX_CONFIG"]["weights"]["sheepHidden"] < data["GIFT_BOX_CONFIG"]["weights"]["sheepNormalRare"],
      "M27/M36 map, four pastures, night mode, gift box, exchange and 72-star milestones")
check("game.PastureView =" in view and "game.PastureView.createPastureView(" in app
      and "requestAnimationFrame" not in app and all(t in view for t in ("requestAnimationFrame", "Pasture.perspectiveScale(",
      "Pasture.checkDecorOverlap(", "Pasture.findOpenDecorSpot(", "Pasture.getAffectionTier(", "store.collectAllWool(",
      "overlap-warn", "购买并摆放", "woolVisual(", "TAG_LABELS")), "separate spatial pasture view")
check({"mobileNav","quickPlay","harvestAll","companionToggle","companionDesc"} <= set(ids)
      and {"quickPlay","harvestAll","companionToggle","companionDesc"} <= refs
      and all(t in files["style.css"] for t in ("#mobileNav", "#quickPlay","data-mobile-tab", "max-width: 740px",
          ".aura-glow", ".aura-petals", ".aura-starlight", ".butterfly", ".overlap-warn", ".hint-skill")),
      "mobile controls, affection and feedback styles")
check(all(t in app for t in ("engine.pickHintMove(", "invalidStreak >= 2", "4000", "hint-skill", "LEVELS.length * 3",
      "ECONOMY.defenseWinCoins", "ECONOMY.rescueWinCoins", "ECONOMY.repeatThreeStarCoins", "DATA.GIFT_BOX_CONFIG",
      "AFFECTION_CONFIG.levelWinPoints", "AFFECTION_CONFIG.rescueWinPoints")) and
      "data.coins += points" not in files["storage.js"] and "raw.coins === undefined" in files["storage.js"],
      "adaptive hints, explicit coin payouts and legacy migration")
check({"coins","woolCount","pastureStage","managePasture","openWarehouse","openShop","arrangeDecor","sheepBubble"} <= refs
      and "slots" not in ids and all(token in ui for token in ("requestAnimationFrame(", "cancelAnimationFrame(",
          "document.hidden", "visibilitychange", "Pasture.stepSimulation(", "Pasture.sortByDepth(",
          "Pasture.petActor(", "Pasture.callActorsTo(", "Pasture.attractToDecor(", "store.collectWool(",
          "store.placeDecoration(", "store.buyDecoration(", "store.removeDecoration(", "store.markAllWoolReady(",
          "ECONOMY.levelWinCoins[", "store.addCoins(", "store.petSheep(")), "interactive pasture and resource HUD")
check({"soundHome","soundPlay","wolfFace","brandSheep","pastureBg"} <= refs and
      all(hook in files["style.css"] for hook in (".roaming-sheep","sheep-celebrate","wolf-hurt","wobble"))
      and all(hook in app for hook in ("wolfAvatar(", "tileVisual(", "img.onerror", "aria-pressed")),
      "living pasture, sound controls, art fallbacks and combat feedback")
check({"companionBar","pastureBonus","useSkill","chargeSkill"} <= refs and
      all(token in app for token in ("store.setActiveSheep(", "store.claimLevelFirstThreeStar(",
          "store.saveActiveBattle(", "resumeBattle(save.activeBattle)", "engine.resolveSkillEffect(",
          "Sheep.computePastureBonus(", "Sheep.consumeSkillUse(", "Sheep.mergeSpawnBias(")),
      "M5 companion, first reward and battle resume wiring")
check(all(cls in files["style.css"] and cls[1:] in app for cls in (".hint-move", ".shake")) and
      "20000" in app and "240" in app and "prefers-reduced-motion" in files["style.css"],
      "idle hint and reduced-motion aware shake")
check(all("engine." + method + "(" in app for method in (
    "createGoalProgress", "applyStepToGoals", "areGoalsComplete", "computeLevelStars", "getSpawnBias")) and
    "moves * SCORING.moveBonus" in app and "spawnBias: currentSpawnBias" in app,
    "goal settlement, remaining moves and biased refill integration")
check(all(token in files["engine.js"] for token in ("minInitialMoves", "clearedTypes", "remaining: mud - 1"))
      and all(cls in files["style.css"] for cls in (".mud1", ".mud2")), "layered mud and opening constraints")
check(all(kind in files["engine.js"] and kind in app for kind in ("rainbow", "bomb", "bigBomb"))
      and "activated" in files["wolf.js"], "M4 specials, rendering and combat")


def app_function(name):
    """Read one function at the outer indentation level of the app or modal closure."""
    match = re.search(r"^(?P<ind> {2,4})(?:async )?function " + name + r"\(.*?^(?P=ind)\}", app, re.M | re.S)
    return match.group() if match else ""


attempt = app_function("attempt")
loop = re.search(r"for \(const \[index, step\] of outcome\.steps\.entries\(\)\) \{(.*?)^ {4,6}\}",
                 attempt, re.M | re.S)
battle_guard = re.escape("['defense','rescue'].includes(level.kind)")
check(loop and re.search(r"await playStep\(.*?if \(isWolfBattle && wolf\.isBattleWon\(level, hp, step\.board\)\) \{\s*board = step\.board;\s*return battleResult\(true\);",
                         loop.group(1), re.S), "lethal defense/rescue step settles immediately")
before_shuffle, shuffle, _ = attempt.partition("if (outcome.reshuffled)")
check(shuffle and re.search(r"board = turn\.board;.*?if \(turn\.won \|\| !moves\) return battleResult\(turn\.won\);",
                            before_shuffle, re.S), "battle ends before reshuffle on last move")
raid = app_function("raid")
theater = app_function("openTheater")
brief = app_function("briefPanel")
check(all(t in raid for t in ("audio.wolfRaid(", "'raid-stage'", "'raid-herd'", "briefPanel(", "openTheater(",
      "'raid-vignette'", "'raid-scratch'", "'raid-paw left'", "'raid-paw right'", "DATA.ART.wolfPaw", "DATA.ART.wolfLoom"))
      and all(t in brief for t in ("'raid-panel'", "'raid-stats'", "'raid-risk'", "'raid-skip-hint'"))
      and all(t in theater for t in ("classList.add('raid-alert', 'raid-fullscreen')", "classList.add('raid-skip')",
          "e.target.closest('button')", "modal.classList.add(themeClass)"))
      and all(t in files["style.css"] for t in ("dialog.raid-alert.raid-fullscreen", ".raid-stage", ".raid-wolf",
          ".raid-sheep", ".raid-paw", ".wolf-loom", ".raid-skip", "pawSlamLeft", "pawSlamRight", "wolfLoomIn")),
      "M15 fullscreen herd raid and shared skip controls")
themes = ("capture-fullscreen", "victory-fullscreen", "rally-fullscreen", "reunion-fullscreen", "farewell-fullscreen")
cleanup = re.search(r"modal\.classList\.remove\(([^)]*)\)", app_function("show"))
check(cleanup and all(f"'{name}'" in cleanup.group(1) for name in ("raid-alert", "raid-fullscreen", "raid-skip", *themes))
      and "modal.onclick =" in app_function("show"), "M16 theater cleanup before every modal")
check(all("." + t in files["style.css"] and f"'{t}'" in app_function("showRescueRally") + app_function("battleResult")
          for t in themes) and all("DATA.ART." + key in app for key in ("wolfSmug","wolfPalms","wolfFlee","wolfWalkaway"))
      and "openTheater(" in app_function("showRescueRally") and app_function("rescue").count("showRescueRally(") == 2,
      "M16 five additional wolf scenes and both rescue selection paths")
quick = app_function("quickDefense")
result = app_function("battleResult")
check(result.count("openTheater(") == 4 and "button('再试一次', () => start(battle)" in result
      and 0 <= result.find("harvestGreeting = true") < result.find("if (!level) home()") < result.find("openTheater("),
      "M16 settlement before theater and direct rescue retries")
check(all("wolf.buildDefenseBattle(owned(), config, wolfChapter())" in body and
          not re.search(r"\b(pickTarget|pickWolfTarget|sheepRow)\b", body) for body in (raid, quick)),
      "raid and quick defense start with the entire herd")
check(len(re.findall(r"\bpickTarget\s*\(", app)) == 1 and
      len(re.findall(r"\bpickWolfTarget\s*\(", app)) == 1 and
      re.search(r"const snatched\s*=\s*!won\s*&&\s*battle\.hasOwnedSheep\s*\?\s*pickTarget\(\)\s*:\s*null",
                result) and "store.applyDefenseOutcome(snatched?.sheep.id ?? null, won, rewards)" in result,
      "only a nonempty defense loss draws a weighted target for capture")
check("守护 牧场羊群" in app_function("start") and "守护 空牧场" in app_function("start") and
      all(t in app for t in ("晴晴草地", "蜜果果园", "小羊仓库")) and "pastureLabel(snatched.source)" in result, "herd HUD and capture location reveal")
buttons = set(("gift giftAll devRefreshShop devSpawnShepherd devExpireShepherd devResources devWoolReady unlockAll raid defenseLoss defenseWin clearChances rescueWin rescueLoss reset "
               "levelWin levelLoss battleWin battleLoss chargeSkill").split())
check(buttons <= set(ids) and buttons == set(re.findall(r"devButton\('([^']+)'", app)),
      "developer buttons and handlers")
check(all(f'<details id="{panel}" hidden>' in files["index.html"] for panel in ("devHome", "devPlay")) and
      {"devStatus", "devToast", "devLevel", "devBattle", "devHome", "devPlay"} <= refs and
      "if (DATA.DEV_MODE)" in app and "if (!DATA.DEV_MODE || state !== 'idle') return;" in app,
      "developer panels hidden by default and guarded while busy")
selftest = files["tests/selftest.html"]
check(all(token in selftest for token in ("store.setSoundMuted(", "audio.isMuted()", "audio.setMuted(",
      "audio.wolfRaid()", "audio.woolCollect()", "audio.decorPlace()", "audio.sheepTap()", "audio.win()", "audio.lose()")), "browser mute round-trip and silent cues")
names = re.findall(r"^  (?:const|let|function)\s+(\w+)", selftest, re.M)
check(len(names) == len(set(names)), "unique self-test declarations")
check(all(method in selftest for method in ("H.pickSkillTarget", "E.resolveSkillEffect", "H.computePastureBonus",
      "claimLevelFirstThreeStar", "saveActiveBattle", "clearActiveBattle")), "M5 browser regression cases")
check(all(method in selftest for method in ("store.addCoins(", "store.addWool(", "store.petSheep(",
      "store.collectWool(", "store.markAllWoolReady(", "store.buyDecoration(", "store.placeDecoration(",
      "store.removeDecoration(", "P.sortByDepth(", "P.createSimulation(", "P.stepSimulation(",
      "P.petActor(", "P.callActorsTo(", "P.attractToDecor(")), "M7 browser regression cases")
parser = Scripts()
check(all(method in selftest for method in ("E.pickHintMove(", "P.perspectiveScale(", "P.getAffectionTier(",
      "P.checkDecorOverlap(", "P.findOpenDecorSpot(", "store.collectAllWool(", "store.addAffection(",
      "sheepMeta", "remainingMs")), "M8 browser regression cases")
check(all(t in selftest for t in ("H.pickStarterSheep(", "H.getOnboardingStep(", "store.claimStarterSheep(",
      "store.claimOnboardingReward(", "store.updateOnboarding(")), "M12 browser regression cases")
check(all(t in selftest for t in ("P.createShepherdActor(", "P.stepShepherd(", "P.greetShepherd(",
      "hasShepherd: true", "JSON.stringify(sim.shepherd)", "audio.wolfRaid()")), "M13 browser regression cases")
check(all(t in selftest for t in ("store.setPastureWeather(", "D.CHAPTERS[0].bgUrl", "'house_rest'",
      "'pair_walk'", "'chase'", "'roll'", "'nap'", "pastureWeather:'rain'")), "M14 browser regression cases")
check(all("D.ART." + key in selftest for key in ("wolfSmug", "wolfPalms", "wolfFlee", "wolfWalkaway"))
      and all("audio." + cue + "()" in selftest for cue in ("wolfCapture","wolfFlee","rescueRally","rescueFarewell")),
      "M16 browser art and audio cases")
check(all(t in app for t in ("returningSheepId", "store.advanceWolfTrack(", "wolf.describeRescueReturn(",
          "levelCleared: complete", "pasture.render(opts)")) and
      all(t in view for t in ("opts.returningSheepId", "Pasture.enterReturningActor(", "Pasture.avoidWolfPoint(")) and
      all(t in selftest for t in ("M19", "W.describeRescueReturn(", "W.advanceTrackState(", "store.advanceWolfTrack(",
          "P.isInWolfZone(", "P.avoidWolfPoint(", "P.enterReturningActor(")), "M19 rescue return, safe zone and tracking")
check(all(t in files["style.css"] for t in (".mood-chatter", ".mood-pill", "chatterFloat", "sheepScared")) and
      all(t in view for t in ("showAmbientChatter(", "clearChatter(", "Pasture.triggerRescueCelebration(",
          "Pasture.buildDialoguePool(", "capturedNames:", "rescuedName:", "el.dataset.mood")) and
      all(t in selftest for t in ("M20", "P.resolveSheepMood(", "P.formatMoodLine(", "P.triggerRescueCelebration(",
          "celebrate_gather", "butterfly_hop", "chatterCooldown")), "M20 pasture celebrations and ambient chatter")
check(all("renderSheepProfile(" in app_function(fn) for fn in ("visit", "visitWarehouse")) and
      all(t in app for t in ("Sheep.computePastureStats(", "Sheep.buildSheepProfile(", "sheepNicknameInput",
          "store.setSheepNickname(", "store.recordSheepBattle(", "store.recordMaxCombo(")) and
      all(t in view for t in ("getActorMood", "formatSheepShortName(", "formatSheepDisplayName(")) and
      all(t in files["style.css"] for t in (".pasture-dossier", ".sheep-profile-head", ".nickname-editor",
          ".sheep-archive-grid", ".sheep-diary", ".best-friend-badge")) and
      all(t in selftest for t in ("M24", "H.computeCompanionDays(", "H.computePastureStats(", "H.buildSheepProfile(",
          "store.setSheepNickname(", "store.recordMaxCombo(", "store.recordSheepBattle(")),
      "M24 shared sheep profile, nickname, diary and pasture statistics")
booster_ids = {"dailyBtn", "boosterBar", "useHammer", "useShuffle", "useExtraMoves"}
check(booster_ids <= set(ids) and booster_ids <= refs and "'SHEEP1:'" in files["storage.js"] and
      "'hammer'" in files["engine.js"] and "onDailyChange?.()" in view and
      all(t in app for t in ("openDailyQuests(", "openBackupModal(", "renderBoosters(", "store.consumeBooster(",
          "store.exportSaveCode(", "store.importSaveCode(", "saveCodeIn", "saveCodeOut", "boosterUses")) and
      all(t in files["style.css"] for t in (".daily-row", ".backup-box", ".hammer-targeting", "#boosterBar")) and
      all(t in selftest for t in ("M23", "type:'hammer'", "restored.boosterUses.hammer", "store.consumeBooster(", "store.getDailyStatus(",
          "store.claimDailyBonus(", "store.claimDailyQuest(", "S.encodeSaveCode(", "S.decodeSaveCode(",
          "store.exportSaveCode(", "store.importSaveCode(")), "M23 play controls, daily rewards and backup regression cases")
check(isinstance(data.get("COMPANION_CHEERS"), dict) and
      set(data["COMPANION_CHEERS"].get("byEvent", {})) >= {"start","wolfStart","combo","interrupt","skillReady","skillCast","lowMoves","invalid","idle","tap","tapCharging","tapExhausted"} and
      set(data["COMPANION_CHEERS"].get("byPersonality", {})) == set(personalities) and
      all(isinstance(s.get("portraitFocus"), list) and len(s["portraitFocus"]) == 3 for s in catalog) and
      {"companionPortrait", "companionSpeech"} <= set(ids) and {"companionPortrait", "companionSpeech"} <= refs and
      all(t in app for t in ("speakCompanion(", "triggerCompanionSkill", "clearCompanionSpeech", "portraitFocus", "react-pat", "has-speech")) and
      all(t in files["style.css"] for t in (".companion-portrait", ".portrait-crop", ".companion-speech", "top: calc(100% +", ".portrait-badge", "portraitReadyPulse", "speechPop")),
      "M31 interactive companion headshot portrait, encouragement bubbles and tap-to-cast skill")
check("levelCompanion" in ids and "levelCompanion" in refs and
      all(t in app for t in ("buildCompanionSwitcher(", "Sheep.formatSkillBadge(", "Sheep.recommendCompanion(", "makeHeadshot(")) and
      all(t in files["style.css"] for t in (".pre-companion", ".pre-sheep-chip", ".chip-rec", ".pre-companion-strip")),
      "M32 pre-battle companion quick-switcher on map card and wolf theaters")
check("pastureBonusPopover" in ids and "pastureBonusPopover" in refs and
      art.get("tileFence") == "assets/tiles/fence.png" and
      all(t in app for t in ("fenceVisual(", "closeBonusPopover")) and
      all(t in files["style.css"] for t in (".bonus-popover", ".fence-art")),
      "M33 watercolor fence tile and collapsible pasture bonus pill")
check(all(t in app for t in ("launchGoalFlyers(", "playMoveBonusFireworks(", "dataset.goalKey")) and
      all(t in files["style.css"] for t in (".goal-flyer", ".goal-pop", ".move-spark", ".bonus-float")) and
      "requestAnimationFrame" not in app,
      "M34 fly-to-goal collection icons and victory move-bonus fireworks")
check(all(t in audio for t in ("BGM_SCENES", "setBgmScene", "getBgmScene", "getBgmScenes", "pasture_night", "percPulse")) and
      "syncBgmScene(" in app and "audio.setBgmScene" in view,
      "M35 dynamic four-scene synthesized BGM")
sw_text = (ROOT / "sw.js").read_text(encoding="utf-8") if (ROOT / "sw.js").is_file() else ""
check(all(t in sw_text for t in ("CACHE_NAME", "skipWaiting", "clients.claim", "CORE_SHELL")) and
      "serviceWorker.register('./sw.js')" in app and
      isinstance(data.get("DAILY_CHALLENGE_REWARD"), dict) and
      "dailyChallengeBtn" in ids and "dailyChallengeBtn" in refs and
      all(t in files["style.css"] for t in (".daily-challenge-banner", ".pasture-starlight")),
      "M36 fourth starlight pasture, daily challenge level and offline PWA service worker")
check(isinstance(data.get("WIN_STREAK_CONFIG"), dict) and
      len(data["WIN_STREAK_CONFIG"].get("tiers", [])) == 3 and
      {"useShuffle"} <= set(ids) and {"useShuffle"} <= refs and
      all(t in app for t in ("applyWinStreakBoosters(", "getWinStreakTier(", "audio.shuffle(", "audio.haptic(", "streak-badge", "moves-critical")) and
      all(t in audio for t in ("HAPTIC_PATTERNS", "function haptic(", "shuffle()")) and
      all(t in files["style.css"] for t in (".moves-critical", ".streak-badge", ".streak-result", ".streak-planted")) and
      "sheep-match3-v2." in sw_text,
      "M37 win streak opening boosters, windmill shuffle booster and haptic/low-move feel")
check(all(t in files["storage.js"] for t in ("dailyChallengeClaimedDates", "isCrossDay", "settledDate")) and
      "level.dateKey" in app and
      all(t in view for t in ("pasture-dropdown-btn", "pasture-dropdown-menu", "pasture-option", "closePastureMenu")) and
      all(t in files["style.css"] for t in (".pasture-dropdown-btn", ".pasture-dropdown-menu", ".pasture-option")) and
      "sheep-match3-v2." in sw_text,
      "M38 cross-day daily challenge date settlement and unified pasture dropdown selector")
check("game.ModalsView =" in files["modals-view.js"] and
      "game.ModalsView.createModalsView(" in files["app.js"] and
      "requestAnimationFrame" not in files["modals-view.js"] and
      all(fn not in files["app.js"] for fn in ("function openDailyQuests(", "function openBackupModal(", "function album(",
          "function renderSheepProfile(", "function openShepherdShop(", "function openWarehouse(")) and
      "./modals-view.js" in sw_text and "sheep-match3-v2." in sw_text,
      "M39 modals-view.js extraction and shared app ctx")
check("game.BattleController =" in files["battle-controller.js"] and
      "game.BattleController.createBattleController(" in files["app.js"] and
      "requestAnimationFrame" not in files["battle-controller.js"] and
      "game.Reward =" in files["reward.js"] and
      "game.Reward.createRewardView(" in files["app.js"] and
      "requestAnimationFrame" not in files["reward.js"] and
      all(fn not in files["app.js"] for fn in ("function raid(", "function rescue(", "function battleResult(",
          "function openGiftModal(", "function renderMilestones(", "function renderDailyChallengeBtn(",
          "function finishLevel(", "function levelResult(")) and
      all(t in sw_text for t in ("./battle-controller.js", "./reward.js", "sheep-match3-v2.")),
      "M40 battle-controller.js and reward.js extraction")
check("game.GameController =" in files["game-controller.js"] and
      "game.GameController.createGameController(" in files["app.js"] and
      "requestAnimationFrame" not in files["game-controller.js"] and
      all(fn not in files["app.js"] for fn in ("function start(", "function attempt(", "function playStep(",
          "function render(", "function hud(", "function renderBoosters(", "function playMoveBonusFireworks(")) and
      len(files["app.js"].splitlines()) < 750 and
      all(t in sw_text for t in ("./game-controller.js", "sheep-match3-v2.")),
      "M41 game-controller.js extraction and slim app.js entry point")
check(all(t in files["style.css"] for t in (".ui-ico", "::-webkit-progress-value", "::-moz-progress-bar",
          ".milestone-rail", ".milestone-rail-fill")) and
      'class="ui-ico"' in files["index.html"] and
      all(t in files["reward.js"] for t in ("milestone-rail", "milestone-rail-fill")) and
      "' Q '" in files["app.js"] and "sheep-match3-v2." in sw_text,
      "M42 Storybook UI icons, custom meters, milestone rail, curved trails and cache")
check(all((a["mapPos"][0] - b["mapPos"][0]) ** 2 + (a["mapPos"][1] - b["mapPos"][1]) ** 2 >= 22 ** 2
          for i, a in enumerate(levels) for b in levels[i + 1:] if a["chapter"] == b["chapter"]),
      "M42 adventure map pins are at least 22 units apart within each chapter")
check(art.get("tileMud") == "assets/tiles/mud.png" and "DATA.ART.tileMud" in files["app.js"] and
      {"boardTray", "hpGhost"} <= set(ids) and {"boardTray", "hpGhost"} <= refs and
      all(t in files["game-controller.js"] for t in ("mudVisual(", "lastTraySig", "tray-cell", "shield-shatter", "cage-shatter")) and
      "boss-hit" in files["app.js"] and
      all(t in files["style.css"] for t in (".mud-art", ".mud-pip", ".tray-cell", "#hpGhost", ".boss-hit",
          ".shield-shatter", ".cage-shatter", "stripeSweep", "bombPulse", "orbShimmer")) and
      "sheep-match3-v2." in sw_text and "./assets/tiles/mud.png" in sw_text and
      len(files["app.js"].splitlines()) <= 738,
      "M43 watercolor mud, shaped board tray, special glow, boss stage and cache")
check(all(t in files["style.css"] for t in (
          ".card-grid", ".story-card", ".album-grid", ".warehouse-grid", "dialogPopIn",
          "viewFadeSlide", "lanternBreath", 'data-decor-id="house"')) and
      "card-grid shop-grid" in view and "shop-row story-card" in view and
      all(t in files["modals-view.js"] for t in (
          "card-grid shop-grid", "shop-row story-card", "card-grid album-grid",
          "card-grid warehouse-grid", "card-grid shop-grid decor-grid")) and
      all("enterView(" in app_function(fn) for fn in ("home", "mobileTab", "start")) and
      "el.dataset.decorId === 'house'" in view and "sheep-match3-v2." in sw_text,
      "M44 storybook card grids, motion, lit pasture and cache")
check("modalClose" in ids and "modalClose" in refs and
      all("is-dismissible" in files[name] for name in ("app.js", "battle-controller.js")) and
      all(t in files["style.css"] for t in (".modal-head", ".goal-spotlight", ".last-target", "lastTargetPulse")) and
      data.get("SNACK_CONFIG") == {"coins": 45, "wool": 1, "affection": 20} and
      "feedSheepSnack(" in view and "feedSheepSnack(" in files["storage.js"] and
      all(t in files["game-controller.js"] for t in ("goal-spotlight", "last-target")) and
      "sheep-match3-v2.25-m45" in sw_text,
      "M45 dismissible modals, snack shop, board targets and cache")
fullscreen_ids = {"pastureFullscreen", "fullscreenBar", "fsTime", "fsWeather", "fsClean", "fsPhoto", "fsExit"}
check(fullscreen_ids <= set(ids) and fullscreen_ids <= refs and
      all(t in files["style.css"] for t in (".is-fullscreen", ".clean-view", ".photo-preview", "#fullscreenBar")) and
      all(t in view for t in ("capturePasturePhoto(", "exitFullscreen", "toDataURL('image/png')",
          "Pasture.computeCoverRect(", "getContext('2d')", "sunny-pasture-")) and
      "pasture.exitFullscreen" in app and "P.computeCoverRect(" in selftest,
      "M22 fullscreen controls, clean view and canvas postcard export")
check(".mood-chatter.mood-convo" in files["style.css"] and
      all(t in view for t in ("DATA.PASTURE_DIALOGUES", "mood-convo", "Pasture.pickNonRepeatingLine(",
          "sim.conversation = null", "puddle_hop", "nervous_dart", "alert_look")) and
      all(t in selftest for t in ("M21", "P.pickNonRepeatingLine(", "P.buildDialoguePool(", "P.pickConversation(",
          "starlight_friends", "nervous_dart", "puddle_hop")), "M21 personality reactions and conversation regression cases")
check(all(t in selftest for t in ("P.createWolfActor(", "P.stepWolf(", "hasWolf: true",
      "JSON.stringify(wolf)", "visitor.tx-wolf.x", "D.ART.wolfPasture", "C.defendBonusRescueChances === 5",
      "a.state === 'sit'", "5 → 0 → 5 → 5 → 4 → 0")), "M18 stationary wolf, separation and rescue refresh cases")
check(all(t in selftest for t in ("M26 音乐盒 BGM 开关持久化", "M26 明信片气泡换行", "P.wrapCanvasText(", "store.setBgmEnabled(")),
      "M26 BGM and postcard wrap regression cases")
check(all(t in selftest for t in (
      "M28 透明挖空 void 不可交换/匹配/敲击、垂直重力跨空下落、洗牌保留轮廓",
      "M28 斜向滑落绕过木栏/果筐/冰封、泥潭留原地、封闭兜底不留空格",
      "M28 24 关多尺寸异形棋盘（6×6 至 9×9）开局与洗牌稳定")),
      "M28 dynamic board, void and diagonal slide regression cases")
check(len(wolf["chapters"]) == 4 and [c["chapter"] for c in wolf["chapters"]] == [1, 2, 3, 4] and
      wolf["chapters"][1]["counterInterval"] == 3 and wolf["chapters"][3]["rows"] == 8 and wolf["chapters"][3]["cols"] == 9 and
      "combatMechanics" in wolf and wolf["combatMechanics"]["weaknessMultiplier"] == 1.5 and
      'id="wolfTraits"' in files["index.html"] and 'id="devWolfChapter"' in files["index.html"] and
      all(t in selftest for t in (
          "M29 主线章节驱动狼战升级（4章棋盘/障碍/奖励缩放与向后兼容）",
          "M29 弱点色暴击与果筐护盾减伤/破甲机制",
          "M29 破笼双条件营救与破笼反噬伤害",
          "M29 狼王蓄力反击（2章泥/3章冰/4章回血混编）、特效打断与动态快照恢复")),
      "M29 four-chapter wolf evolution wiring and regression cases")
check(art.get("tileCrate") == "assets/tiles/crate.png" and art.get("tileIce") == "assets/tiles/ice.png" and
      all(t in files["style.css"] for t in (".hud-card", ".play-dock", "theme-starlight", "theme-wolf", "#playView::before", ".crate-art", ".ice-art")) and
      all(t in files["index.html"] for t in ('class="hud-card"', 'class="play-dock"', 'class="moves-pill"')) and
      "M30 水彩果筐/冰晶贴图、四章主题背景与对局控件完整" in selftest,
      "M30 storybook play HUD, thumb dock, chapter themes and watercolor obstacles")
parser.feed(selftest)
external = [t for t in parser.tags if "src" in t]
check([t["src"] for t in external] == ["../" + s for s in scripts] and
      all("defer" in t and "async" not in t and "type" not in t for t in external) and
      "window.__SELFTEST_RESULT__" in selftest and "dualBotStats" in selftest and "wolfStats" in selftest, "browser self-test hook")


# Row-major cell numbers. Enumerate maximal runs in both directions.
rows = [list(range(i, i+7)) for i in range(0, 49, 7)]
cols = [list(range(i, 49, 7)) for i in range(7)]
lines = rows + cols
BLOCKED, WILD = -1, -2
ROW, COL, BOMB, BIG, RAINBOW = "row", "col", "bomb", "bigBomb", "rainbow"
triples = [[] for _ in range(49)]
for line in lines:
    for start in range(5):
        triple = line[start:start+3]
        for i in triple:
            triples[i].append(tuple(j for j in triple if j != i))


def combines(left, right):
    return left == RAINBOW or right == RAINBOW or (left is not None and right is not None)


def legal_swaps(board, special, pairs):
    moves = []
    for a, b in pairs:
        if combines(special[a], special[b]):
            moves.append((a, b))
            continue
        x, y = board[a], board[b]
        if x == y:
            continue
        board[a], board[b] = y, x
        if (any(board[i] == y == board[j] for i, j in triples[a]) or
                any(board[i] == x == board[j] for i, j in triples[b])):
            moves.append((a, b))
        board[a], board[b] = x, y
    return moves


def matched_runs(board, preferred):
    """A fence and a rainbow both break a run, independent of neighboring colors."""
    runs = []
    for axis, group in ((ROW, rows), (COL, cols)):
        for line in group:
            if preferred and preferred[0] not in line and preferred[1] not in line:
                continue
            start = 0
            while start <= 4:
                end = start+1
                color = board[line[start]]
                while end < 7 and board[line[end]] == color:
                    end += 1
                if color >= 0 and end-start >= 3:
                    runs.append((axis, line[start:end]))
                start = end
    return runs


def match_groups(runs):
    """Group intersecting runs transitively; each component creates at most one tile."""
    pending = list(runs)
    while pending:
        group = [pending.pop(0)]
        cells = set(group[0][1])
        while True:
            extra = next((item for item in pending if not cells.isdisjoint(item[1])), None)
            if extra is None:
                break
            group.append(extra)
            cells.update(extra[1])
            pending.remove(extra)
        yield sorted(group, key=lambda item: (item[0] != ROW, item[1][0])), cells


def spawn_for(group, preferred):
    axis, run = max(group, key=lambda item: len(item[1]))
    if len(run) >= 5 or (len(group) == 1 and len(run) == 4):
        pivot = next((p for p in preferred if p in run), run[len(run)//2])
        return pivot, RAINBOW if len(run) >= 5 else axis
    if len(group) > 1:
        visits = Counter(i for _, line in group for i in line)
        pivot = min(i for i, n in visits.items() if n > 1)
        corner = all(pivot not in line[1:-1] for _, line in group)
        return pivot, BIG if corner else BOMB
    return None


def clear_plan(board, special, mud, weights, preferred=()):
    targets, spawns = set(), {}
    combo = preferred and combines(special[preferred[0]], special[preferred[1]])
    if not combo:
        runs = matched_runs(board, preferred)
        if not runs:
            return 0, targets, spawns, 0
        for group, cells in match_groups(runs):
            targets.update(cells)
            item = spawn_for(group, preferred)
            if item:
                spawns[item[0]] = item[1]
        targets.difference_update(spawns)

    queue, line_count = list(targets), 0

    def add(cells):
        for i in cells:
            if board[i] != BLOCKED and i not in targets and i not in spawns:
                targets.add(i)
                queue.append(i)

    def blast(center, radius):
        r, c = divmod(center, 7)
        for line in rows[max(0, r-radius):r+radius+1]:
            add(line[max(0, c-radius):c+radius+1])

    def fire(i, kind):
        nonlocal line_count
        if kind in (ROW, COL):
            line_count += 1
            add(rows[i//7] if kind == ROW else cols[i%7])
        elif kind in (BOMB, BIG):
            blast(i, 2 if kind == BIG else 1)
        elif kind == RAINBOW:
            counts = Counter(x for x in board if x >= 0)
            if counts:
                color = counts.most_common(1)[0][0]
                add(j for j, x in enumerate(board) if x == color)

    if combo:
        b, a = preferred
        pair = special[a], special[b]
        add(preferred)
        if pair == (RAINBOW, RAINBOW):
            add(range(49))
        elif RAINBOW in pair:
            mate = b if special[a] == RAINBOW else a
            same = [i for i, x in enumerate(board) if x == board[mate]]
            add(same)
            if special[mate]:
                for i in same:
                    fire(i, special[mate])
        elif all(kind in (BOMB, BIG) for kind in pair):
            blast(b, 3 if BIG in pair else 2)
        else:
            width = 1 if BOMB in pair or BIG in pair else 0
            for group, center in ((rows, b//7), (cols, b%7)):
                for line in group[max(0, center-width):center+width+1]:
                    add(line)
                    line_count += 1

    # Both combo tiles are consumed once. A copied line or blast has no extra activation bonus.
    hits = 0
    for i in queue:
        if special[i] is None:
            continue
        hits += 1
        if not combo or i not in preferred:
            fire(i, special[i])
    base = (weights["perTile"]*len(targets) + weights["fourBonus"]*len(spawns) +
            weights["lineBonus"]*hits + weights["mudBonus"]*len(mud.keys() & targets))
    return base, targets, spawns, line_count


def check_specials():
    # Post-swap fixtures exercise the independent model, even for rare combos.
    horizontal = (ROW, [23, 24, 25])
    check(spawn_for([horizontal, (COL, [24, 31, 38])], ()) == (24, BOMB)
          and spawn_for([horizontal, (COL, [23, 30, 37])], ()) == (23, BIG)
          and spawn_for([(ROW, [21, 22, 23, 24, 25]), (COL, [24, 31, 38])],
                        (24, 17)) == (24, RAINBOW),
          "T, L and five-in-a-row precedence")
    board = [(i//7+i%7) % 5 for i in range(49)]
    board[3] = BLOCKED
    effects = [None]*49
    effects[23], effects[24] = COL, BOMB
    score, cells, spawns, count = clear_plan(board, effects, {24: 2}, scoring, (24, 23))
    check(count == 6 and len(cells) == 32 and 3 not in cells and not spawns
          and score == 32*15 + 2*70 + 35, "wide cross, fence, activation and mud deduplication")
    board[23] = board[24] = WILD
    effects[23] = effects[24] = RAINBOW
    score, cells, _, _ = clear_plan(board, effects, {}, scoring, (24, 23))
    check(legal_swaps(board, effects, [(23, 24)]) == [(23, 24)] and len(cells) == 48
          and 3 not in cells and score == 48*15 + 2*70, "double rainbow covers every playable cell")


check_specials()


def simulate(level, seed, weights=scoring, novice=False):
    def index(n):
        nonlocal seed
        seed = (1664525*seed + 1013904223) & 0xffffffff
        return seed*n >> 32

    R, C = level.get("rows", 7), level.get("cols", 7)
    N = R * C
    sim_rows = [list(range(i, i + C)) for i in range(0, N, C)]
    sim_cols = [list(range(i, N, C)) for i in range(C)]
    sim_lines = sim_rows + sim_cols
    sim_triples = [[] for _ in range(N)]
    for line in sim_lines:
        for start in range(len(line) - 2):
            triple = line[start:start + 3]
            for i in triple:
                sim_triples[i].append(tuple(j for j in triple if j != i))

    VOID = -4
    blocked = {C*r+c for r, c in level["blocked"]}
    voids = {C*r+c for r, c in level.get("voids", [])}
    mud = {C*r+c: n for r,c,n in level.get("mud", [])}
    ice = {C*r+c: n for r,c,n in level.get("ice", [])}
    crate = {C*r+c: n for r,c,n in level.get("crate", [])}
    needed = {tile_ids.index(g["tile"]): g["count"] for g in level.get("goals", []) if g["type"] == "collect"}
    need_mud = any(g["type"] == "mud" for g in level.get("goals", []))
    need_ice = any(g["type"] == "ice" for g in level.get("goals", []))
    need_crate = any(g["type"] == "crate" for g in level.get("goals", []))
    combat_mode = "hp" in level
    cells = [i for i in range(N) if i not in blocked and i not in voids]
    colors = list(range(level["tileCount"]))
    board, special = [BLOCKED if i in blocked else VOID if i in voids else -9 for i in range(N)], [None]*N
    for i in crate:
        board[i] = -3
    pairs = [(a, b) for a in cells for b in (a+C, a+1)
             if b in cells and (b == a+C or b%C)]

    def swappable(i):
        return board[i] not in (BLOCKED, VOID, -3) and ice.get(i, 0) <= 0

    def is_solid(i):
        return board[i] in (BLOCKED, -3) or ice.get(i, 0) > 0

    def is_movable(i):
        return board[i] is not None and board[i] not in (BLOCKED, VOID, -3) and ice.get(i, 0) <= 0

    def swap(a, b):
        board[a], board[b] = board[b], board[a]
        special[a], special[b] = special[b], special[a]

    def sim_matched_runs(b, preferred):
        runs = []
        for axis, group in ((ROW, sim_rows), (COL, sim_cols)):
            for line in group:
                if preferred and preferred[0] not in line and preferred[1] not in line:
                    continue
                L = len(line)
                start = 0
                while start <= L - 3:
                    end = start + 1
                    color = b[line[start]]
                    while end < L and b[line[end]] == color:
                        end += 1
                    if color >= 0 and end - start >= 3:
                        runs.append((axis, line[start:end]))
                    start = end
        return runs

    def sim_legal_swaps(effects):
        moves = []
        for a, b in pairs:
            if not swappable(a) or not swappable(b):
                continue
            if combines(effects[a], effects[b]):
                moves.append((a, b))
                continue
            x, y = board[a], board[b]
            if x == y:
                continue
            board[a], board[b] = y, x
            if (any(board[i] == y == board[j] for i, j in sim_triples[a]) or
                    any(board[i] == x == board[j] for i, j in sim_triples[b])):
                moves.append((a, b))
            board[a], board[b] = x, y
        return moves

    def full_clear(preferred=()):
        combo = preferred and swappable(preferred[0]) and swappable(preferred[1]) and combines(special[preferred[0]], special[preferred[1]])
        targets, spawns, ice_hits, crate_hits, activated = set(), {}, set(), set(), set()
        line_count = 0

        def enq(j):
            if board[j] in (BLOCKED, VOID):
                return
            if board[j] == -3:
                crate_hits.add(j)
                return
            if ice.get(j, 0) > 0:
                ice_hits.add(j)
                return
            if j not in spawns:
                targets.add(j)

        def line_fx(j, axis):
            nonlocal line_count
            line_count += 1
            for q in (sim_rows[j//C] if axis == ROW else sim_cols[j%C]):
                enq(q)

        def blast_fx(j, radius):
            r0, c0 = divmod(j, C)
            for rr in range(max(0, r0-radius), min(R, r0+radius+1)):
                for cc in range(max(0, c0-radius), min(C, c0+radius+1)):
                    enq(C*rr+cc)

        def color_fx(color, convert=None):
            for q in range(N):
                if board[q] in (BLOCKED, VOID, -3) or (color is not None and board[q] != color):
                    continue
                enq(q)
                if convert and ice.get(q, 0) <= 0:
                    fire_fx(q, convert)

        def fire_fx(j, kind):
            if kind in (ROW, COL):
                line_fx(j, kind)
            elif kind == RAINBOW:
                cnt = Counter(v for v in board if v >= 0)
                if cnt:
                    color_fx(max(cnt, key=cnt.get))
            else:
                blast_fx(j, 2 if kind == BIG else 1)

        if not combo:
            runs = sim_matched_runs(board, preferred)
            if not runs:
                return 0, targets, spawns, 0, ice_hits, crate_hits
            for group, grp_cells in match_groups(runs):
                item = spawn_for(group, preferred)
                if item and ice.get(item[0], 0) <= 0:
                    spawns[item[0]] = item[1]
                for q in grp_cells:
                    enq(q)
        else:
            for q in preferred:
                enq(q)
            b, a = preferred[0], preferred[1]
            x, y = special[b], special[a]
            if x == RAINBOW or y == RAINBOW:
                other = a if x == RAINBOW else b
                both = special[other] == RAINBOW
                color_fx(None if both else board[other], None if both else special[other])
            elif x in (ROW, COL) or y in (ROW, COL):
                wide = x not in (ROW, COL) or y not in (ROW, COL)
                r0, c0 = divmod(b, C)
                for d in (-1, 0, 1) if wide else (0,):
                    if 0 <= r0+d < R:
                        line_fx(C*(r0+d)+c0, ROW)
                    if 0 <= c0+d < C:
                        line_fx(C*r0+(c0+d), COL)
            else:
                blast_fx(b, 3 if BIG in (x, y) else 2)

        order = list(targets)
        k = 0
        while k < len(order):
            j = order[k]
            k += 1
            kind = special[j]
            if not kind or j in activated:
                continue
            activated.add(j)
            if not combo or j not in preferred:
                fire_fx(j, kind)
                for q in targets:
                    if q not in order:
                        order.append(q)

        for j in list(targets) + list(ice_hits):
            rr, cc = divmod(j, C)
            for dr, dc in ((1,0),(-1,0),(0,1),(0,-1)):
                nr, nc = rr+dr, cc+dc
                if 0 <= nr < R and 0 <= nc < C and board[C*nr+nc] == -3:
                    crate_hits.add(C*nr+nc)

        mud_hits = sum(1 for j in targets if mud.get(j, 0) > 0)
        base = (len(targets)*weights["perTile"] + len(spawns)*weights["fourBonus"] +
                len(activated)*weights["lineBonus"] + mud_hits*weights["mudBonus"] +
                len(ice_hits)*weights.get("iceBonus", 40) +
                len(crate_hits)*weights.get("crateBonus", 45))
        return base, targets, spawns, line_count, ice_hits, crate_hits

    def valid_moves_now(effects):
        return sim_legal_swaps(effects)

    def priority(pair):
        swap(*pair)
        base, targets, spawns, line_count, ice_hits, crate_hits = full_clear(pair[::-1])
        value = base
        if not combat_mode:
            collected = [board[i] for i in targets]
            useful = sum(min(n, collected.count(t)) for t,n in needed.items())
            mh = sum(1 for i in targets if i in mud) if need_mud else 0
            ih = len(ice_hits) if need_ice else len(ice_hits)*0.4
            ch = len(crate_hits) if need_crate else len(crate_hits)*0.4
            value = (1000*mh + 950*ih + 950*ch + 180*len(spawns) + 65*useful +
                     70*line_count + 10*len(targets))
        swap(*pair)
        return value

    def generate(minimum=1):
        empty = [None]*N
        for _ in range(24):
            for i in cells:
                if board[i] == -3:
                    continue
                pool = colors.copy()
                if i%C >= 2 and board[i-1] == board[i-2] and board[i-1] in pool:
                    pool.remove(board[i-1])
                if i >= 2*C and board[i-C] == board[i-2*C] and board[i-C] in pool:
                    pool.remove(board[i-C])
                board[i] = pool[index(len(pool))]
            moves = valid_moves_now(empty)
            if not sim_matched_runs(board, ()) and len(moves) >= minimum:
                return moves
        for i in cells:
            if board[i] != -3:
                board[i] = (i//C + i%C) % 2
        return valid_moves_now(empty)

    def shuffle():
        free_cells = [i for i in cells if swappable(i)]
        tiles = [(board[i], special[i]) for i in free_cells]
        for _ in range(64):
            for i in range(len(free_cells)-1, 0, -1):
                j = index(i+1)
                tiles[i], tiles[j] = tiles[j], tiles[i]
            trial, effects = board.copy(), special.copy()
            for i, tile in zip(free_cells, tiles):
                trial[i], effects[i] = tile
            if sim_matched_runs(trial, ()):
                continue
            moves = []
            for a, b in pairs:
                if trial[a] in (BLOCKED, VOID, -3) or trial[b] in (BLOCKED, VOID, -3):
                    continue
                if ice.get(a, 0) > 0 or ice.get(b, 0) > 0:
                    continue
                if combines(effects[a], effects[b]):
                    moves.append((a, b))
                    continue
                x, y = trial[a], trial[b]
                if x == y:
                    continue
                trial[a], trial[b] = y, x
                if (any(trial[i] == y == trial[j] for i, j in sim_triples[a]) or
                        any(trial[i] == x == trial[j] for i, j in sim_triples[b])):
                    moves.append((a, b))
                trial[a], trial[b] = x, y
            if moves:
                board[:], special[:] = trial, effects
                return moves
        generate()
        return valid_moves_now(special)

    def spawn_at(i, combo):
        pool = colors.copy()
        if combo >= 24:
            r0, c0 = divmod(i, C)
            if r0 + 2 < R and board[i+C] == board[i+2*C] and board[i+C] in pool:
                pool.remove(board[i+C])
            if c0 >= 2 and board[i-1] == board[i-2] and board[i-1] in pool:
                pool.remove(board[i-1])
        return pool[index(len(pool))], None

    def settle_vertical_and_spawn(combo):
        for col in range(C):
            seg_start = 0
            while seg_start < R:
                while seg_start < R and is_solid(seg_start*C + col):
                    seg_start += 1
                if seg_start >= R:
                    break
                seg_end = seg_start
                while seg_end + 1 < R and not is_solid((seg_end+1)*C + col):
                    seg_end += 1
                open_idx = []
                survivors = []
                for rr in range(seg_end, seg_start - 1, -1):
                    idx = rr*C + col
                    if board[idx] == VOID:
                        continue
                    open_idx.append(idx)
                    if is_movable(idx):
                        survivors.append((board[idx], special[idx]))
                can_spawn = (seg_start == 0)
                for k_i, idx in enumerate(open_idx):
                    if k_i < len(survivors):
                        board[idx], special[idx] = survivors[k_i]
                    elif can_spawn:
                        board[idx], special[idx] = spawn_at(idx, combo)
                    else:
                        board[idx], special[idx] = None, None
                seg_start = seg_end + 1

    def step_diagonal_slide(pass_idx):
        moved = False
        for rr in range(1, R):
            for cc in range(C):
                idx = rr*C + cc
                if board[idx] is not None:
                    continue
                dirs = (-1, 1) if (rr + cc + pass_idx) % 2 == 0 else (1, -1)
                for dc in dirs:
                    nc = cc + dc
                    if 0 <= nc < C:
                        d_idx = (rr-1)*C + nc
                        if is_movable(d_idx):
                            board[idx], special[idx] = board[d_idx], special[d_idx]
                            board[d_idx], special[d_idx] = None, None
                            moved = True
                            break
        return moved

    score = 0
    moves = generate(level.get("minInitialMoves", 1))
    for turn in range(level["moves"]):
        if not moves:
            break
        a, b = moves[index(len(moves))] if novice else max(moves, key=priority)
        swap(a, b)
        plan = full_clear((b,a))
        combo = 0
        while plan[0]:
            base, cleared, spawned, _, ice_hits, crate_hits = plan
            score += int(base * (1 + combo*weights["comboStep"]) + 0.5)
            if not combat_mode:
                for i in cleared:
                    if i in mud:
                        mud[i] -= 1
                        if not mud[i]:
                            del mud[i]
                    if needed.get(board[i], 0):
                        needed[board[i]] -= 1
                for i in ice_hits:
                    ice[i] -= 1
                    if ice[i] <= 0:
                        del ice[i]
                opened = set()
                for i in crate_hits:
                    crate[i] -= 1
                    if crate[i] <= 0:
                        del crate[i]
                        board[i] = None
                        opened.add(i)
                if ((not need_mud or not mud) and (not need_ice or not ice) and
                        (not need_crate or not crate) and not any(needed.values())):
                    return score + (level["moves"] - turn - 1)*scoring["moveBonus"]
            else:
                opened = set()
            for i, kind in spawned.items():
                special[i] = kind
                if kind == RAINBOW:
                    board[i] = WILD
            for i in cleared:
                board[i], special[i] = None, None
            settle_vertical_and_spawn(combo)
            for pass_idx in range(N):
                if not step_diagonal_slide(pass_idx):
                    break
                settle_vertical_and_spawn(combo)
            for rr in range(R - 1, -1, -1):
                for cc in range(C):
                    idx = rr*C + cc
                    if board[idx] is None:
                        board[idx], special[idx] = spawn_at(idx, combo)
            combo += 1
            plan = full_clear()
        if (combat_mode and score >= level["hp"]) or turn+1 == level["moves"]:
            break
        moves = valid_moves_now(special) or shuffle()
    return score if combat_mode else 0


games = 120
novices, strategies, three_stars = [], [], []
print("Level    Novice    Strategy    Gap (pp)    Strategy 3-star")
for level in levels:
    beginner = [simulate(level, 20260301+i, novice=True) for i in range(games)]
    expert = [simulate(level, 20260301+i) for i in range(games)]
    n = sum(x > 0 for x in beginner)
    s = sum(x > 0 for x in expert)
    novices.append(n)
    strategies.append(s)
    three = sum(x >= level["stars"][2] for x in expert)
    three_stars.append(three/games)
    print(f"L{level['id']:<2} {n/games:11.1%} {s/games:11.1%} {(s-n)*100/games:10.1f} {three/games:17.1%}", flush=True)
ch_avgs = [sum(strategies[c*6:(c+1)*6])/(6*games) for c in range(4)]
bosses = [strategies[i]/games for i in (5,11,17,23)]
check(novices[0] >= .65*games and strategies[0] >= .92*games, "accessible first level")
check(all(a > b for a, b in zip(ch_avgs, ch_avgs[1:])), f"strictly decreasing chapter averages: {ch_avgs}")
check(all(a > b for a, b in zip(bosses, bosses[1:])), f"strictly decreasing chapter bosses: {bosses}")
for c in range(4):
    slice_s = strategies[c*6:(c+1)*6]
    check(slice_s[0] - slice_s[5] >= .18*games, f"Ch{c+1} opener beats boss by >=18pp")
    check(slice_s[5] < min(slice_s[:5]), f"Ch{c+1} boss is hardest in chapter")
    check(slice_s[4] > slice_s[3], f"Ch{c+1} breather level eases before boss")
check(all(strategies[i] - novices[i] >= .18*games for i in range(2, 24)),
      "M27 strategy advantage >= 18pp on L3-L24")
combat = wolf["combat"]
check(combat == dict(perTileDamage=22, fourCritBonus=65, lineCritBonus=110, mudDamageBonus=20, comboStep=0.4),
      "unchanged combat formula")
damage = dict(perTile=combat["perTileDamage"], fourBonus=combat["fourCritBonus"],
              lineBonus=combat["lineCritBonus"], mudBonus=combat["mudDamageBonus"], comboStep=combat["comboStep"])
windows = {
    "defense": {"normal": (50,72), "rare": (30,55), "hidden": (15,40), "empty": (55,78)},
    "rescue": {"normal": (45,68), "rare": (28,52), "hidden": (15,38)}
}
for kind, tiers in windows.items():
    wins = {}
    for tier, (low, high) in tiers.items():
        spec = wolf[kind + "ByRarity"][tier]
        scores = sorted(simulate(spec, 20260301 + i, damage) for i in range(120))
        wins[tier] = sum(s >= spec["hp"] for s in scores)
        rate = wins[tier]/120
        check(low/100 <= rate <= high/100, f"{kind} {tier}: {wins[tier]}/120 ({rate:.1%}), target {low}-{high}%")
    check(wins["normal"] > wins["rare"] > wins["hidden"], kind + " rarity progression")


def simulate_wolf_chapter(ch, kind, rarity, seed):
    def index(n):
        nonlocal seed
        seed = (1664525*seed + 1013904223) & 0xffffffff
        return seed*n >> 32

    spec = wolf[kind + "ByRarity"][rarity]
    mech = wolf["combatMechanics"]
    R, C = ch["rows"], ch["cols"]
    N = R * C
    sim_rows = [list(range(i, i + C)) for i in range(0, N, C)]
    sim_cols = [list(range(i, N, C)) for i in range(C)]
    sim_triples = [[] for _ in range(N)]
    for line in sim_rows + sim_cols:
        for start in range(len(line) - 2):
            triple = line[start:start + 3]
            for i in triple:
                sim_triples[i].append(tuple(j for j in triple if j != i))

    VOID = -4
    blocked = {C*r+c for r, c in ch["blocked"]}
    voids = {C*r+c for r, c in ch.get("voids", [])}
    crate = {C*r+c: n for r, c, n in ch["defenseCrates" if kind == "defense" else "rescueCrates"]}
    ice = {C*r+c: n for r, c, n in ch["defenseIce" if kind == "defense" else "rescueIce"]}
    mud = {}
    has_shield = (kind == "defense" and ch["shield"] and bool(crate))
    has_cage = (kind == "rescue" and ch["cageRescue"] and bool(crate or ice))
    max_hp = round(spec["hp"] * ch["hpScale"])
    hp = max_hp
    total_moves = spec["moves"] + ch["extraMoves"]
    colors = list(range(ch["tileCount"]))
    cells = [i for i in range(N) if i not in blocked and i not in voids]
    board = [BLOCKED if i in blocked else VOID if i in voids else -3 if i in crate else -9 for i in range(N)]
    special = [None] * N
    pairs = [(a, b) for a in cells for b in (a+C, a+1) if b in cells and (b == a+C or b%C)]

    def swappable(i):
        return board[i] not in (BLOCKED, VOID, -3) and ice.get(i, 0) <= 0

    def is_solid(i):
        return board[i] in (BLOCKED, -3) or ice.get(i, 0) > 0

    def is_movable(i):
        return board[i] is not None and board[i] not in (BLOCKED, VOID, -3) and ice.get(i, 0) <= 0

    def swap(a, b):
        board[a], board[b] = board[b], board[a]
        special[a], special[b] = special[b], special[a]

    def runs_now(preferred=()):
        runs = []
        for axis, group in ((ROW, sim_rows), (COL, sim_cols)):
            for line in group:
                if preferred and preferred[0] not in line and preferred[1] not in line:
                    continue
                L, s = len(line), 0
                while s <= L - 3:
                    e = s + 1
                    col_v = board[line[s]]
                    while e < L and board[line[e]] == col_v:
                        e += 1
                    if col_v >= 0 and e - s >= 3:
                        runs.append((axis, line[s:e]))
                    s = e
        return runs

    def legal_now():
        out = []
        for a, b in pairs:
            if not swappable(a) or not swappable(b):
                continue
            if combines(special[a], special[b]):
                out.append((a, b))
                continue
            x, y = board[a], board[b]
            if x == y:
                continue
            board[a], board[b] = y, x
            if (any(board[i] == y == board[j] for i, j in sim_triples[a]) or
                    any(board[i] == x == board[j] for i, j in sim_triples[b])):
                out.append((a, b))
            board[a], board[b] = x, y
        return out

    def plan_step(preferred=()):
        combo = preferred and swappable(preferred[0]) and swappable(preferred[1]) and combines(special[preferred[0]], special[preferred[1]])
        targets, spawns, ice_hits, crate_hits, activated = set(), {}, set(), set(), set()

        def enq(j):
            if board[j] in (BLOCKED, VOID):
                return
            if board[j] == -3:
                crate_hits.add(j)
            elif ice.get(j, 0) > 0:
                ice_hits.add(j)
            elif j not in spawns:
                targets.add(j)

        def line_fx(j, axis):
            for q in (sim_rows[j//C] if axis == ROW else sim_cols[j%C]):
                enq(q)

        def blast_fx(j, radius):
            r0, c0 = divmod(j, C)
            for rr in range(max(0, r0-radius), min(R, r0+radius+1)):
                for cc in range(max(0, c0-radius), min(C, c0+radius+1)):
                    enq(C*rr+cc)

        def fire_fx(j, knd):
            if knd in (ROW, COL):
                line_fx(j, knd)
            elif knd == RAINBOW:
                cnt = Counter(v for v in board if v >= 0)
                if cnt:
                    clr = max(cnt, key=cnt.get)
                    for q in range(N):
                        if board[q] == clr:
                            enq(q)
            else:
                blast_fx(j, 2 if knd == BIG else 1)

        if not combo:
            runs = runs_now(preferred)
            if not runs:
                return targets, spawns, ice_hits, crate_hits, activated, False
            for grp, gcells in match_groups(runs):
                item = spawn_for(grp, preferred)
                if item and ice.get(item[0], 0) <= 0:
                    spawns[item[0]] = item[1]
                for q in gcells:
                    enq(q)
        else:
            for q in preferred:
                enq(q)
            b, a = preferred
            x, y = special[b], special[a]
            if x == RAINBOW or y == RAINBOW:
                other = a if x == RAINBOW else b
                both = special[other] == RAINBOW
                for q in range(N):
                    if board[q] in (BLOCKED, VOID, -3) or (not both and board[q] != board[other]):
                        continue
                    enq(q)
                    if not both and special[other] and ice.get(q, 0) <= 0:
                        fire_fx(q, special[other])
            elif x in (ROW, COL) or y in (ROW, COL):
                wide = x not in (ROW, COL) or y not in (ROW, COL)
                r0, c0 = divmod(b, C)
                for d in (-1, 0, 1) if wide else (0,):
                    if 0 <= r0+d < R:
                        line_fx(C*(r0+d)+c0, ROW)
                    if 0 <= c0+d < C:
                        line_fx(C*r0+(c0+d), COL)
            else:
                blast_fx(b, 3 if BIG in (x, y) else 2)

        order = list(targets)
        k = 0
        while k < len(order):
            j = order[k]
            k += 1
            if special[j] and j not in activated:
                activated.add(j)
                if not combo or j not in preferred:
                    fire_fx(j, special[j])
                    for q in targets:
                        if q not in order:
                            order.append(q)
        for j in list(targets) + list(ice_hits):
            rr, cc = divmod(j, C)
            for dr, dc in ((1,0),(-1,0),(0,1),(0,-1)):
                nr, nc = rr+dr, cc+dc
                if 0 <= nr < R and 0 <= nc < C and board[C*nr+nc] == -3:
                    crate_hits.add(C*nr+nc)
        return targets, spawns, ice_hits, crate_hits, activated, bool(combo)

    def spawn_at(i, st):
        pool = colors.copy()
        if st >= 24:
            r0, c0 = divmod(i, C)
            if r0 + 2 < R and board[i+C] == board[i+2*C] and board[i+C] in pool:
                pool.remove(board[i+C])
            if c0 >= 2 and board[i-1] == board[i-2] and board[i-1] in pool:
                pool.remove(board[i-1])
        return pool[index(len(pool))], None

    def settle(st):
        for col in range(C):
            s = 0
            while s < R:
                while s < R and is_solid(s*C + col):
                    s += 1
                if s >= R:
                    break
                e = s
                while e + 1 < R and not is_solid((e+1)*C + col):
                    e += 1
                open_idx, live = [], []
                for rr in range(e, s - 1, -1):
                    idx = rr*C + col
                    if board[idx] == VOID:
                        continue
                    open_idx.append(idx)
                    if is_movable(idx):
                        live.append((board[idx], special[idx]))
                for ki, idx in enumerate(open_idx):
                    if ki < len(live):
                        board[idx], special[idx] = live[ki]
                    elif s == 0:
                        board[idx], special[idx] = spawn_at(idx, st)
                    else:
                        board[idx], special[idx] = None, None
                s = e + 1

    def slide(pi):
        moved = False
        for rr in range(1, R):
            for cc in range(C):
                idx = rr*C + cc
                if board[idx] is not None:
                    continue
                for dc in ((-1, 1) if (rr + cc + pi) % 2 == 0 else (1, -1)):
                    nc = cc + dc
                    if 0 <= nc < C and is_movable((rr-1)*C + nc):
                        d_idx = (rr-1)*C + nc
                        board[idx], special[idx] = board[d_idx], special[d_idx]
                        board[d_idx], special[d_idx] = None, None
                        moved = True
                        break
        return moved

    def generate():
        for _ in range(24):
            for i in cells:
                if board[i] == -3:
                    continue
                pool = colors.copy()
                if i%C >= 2 and board[i-1] == board[i-2] and board[i-1] in pool:
                    pool.remove(board[i-1])
                if i >= 2*C and board[i-C] == board[i-2*C] and board[i-C] in pool:
                    pool.remove(board[i-C])
                board[i] = pool[index(len(pool))]
            mvs = legal_now()
            if not runs_now() and mvs:
                return mvs
        for i in cells:
            if board[i] != -3:
                board[i] = (i//C + i%C) % 2
        return legal_now()

    def shuffle():
        free = [i for i in cells if swappable(i)]
        tiles = [(board[i], special[i]) for i in free]
        for _ in range(48):
            for i in range(len(free)-1, 0, -1):
                j = index(i+1)
                tiles[i], tiles[j] = tiles[j], tiles[i]
            for i, tl in zip(free, tiles):
                board[i], special[i] = tl
            if not runs_now():
                mvs = legal_now()
                if mvs:
                    return mvs
        return generate()

    def calc_dmg(targets, spawns, ice_hits, crate_hits, activated, st, weak, shield_active, shield_broken):
        mud_h = sum(1 for j in targets if mud.get(j, 0) > 0)
        base = (len(targets)*combat["perTileDamage"] + len(spawns)*combat["fourCritBonus"] +
                len(activated)*combat["lineCritBonus"] + mud_h*combat["mudDamageBonus"] +
                len(crate_hits)*mech["crateDamageBonus"] + len(ice_hits)*mech["iceDamageBonus"])
        weak_hit = ch["weakness"] and weak is not None and any(board[j] == weak for j in targets)
        sc = mech["shieldDamageScale"] if shield_active else mech["shieldBrokenBonus"] if shield_broken else 1.0
        cb = (sum(1 for j in crate_hits if crate[j] == 1) + sum(1 for j in ice_hits if ice[j] == 1)) if has_cage else 0
        return round(base * (1 + st * combat["comboStep"]) * (mech["weaknessMultiplier"] if weak_hit else 1.0) * sc) + cb * mech["cageBreakDamage"]

    moves = generate()
    weak = index(len(colors)) if ch["weakness"] else None
    weak_left = mech["weaknessRotateMoves"] if ch["weakness"] else 0
    counter_turns = ch["counterInterval"]
    shield_broken = False
    for _ in range(total_moves):
        if not moves:
            break
        def score_move(pair):
            swap(*pair)
            t, sp, ih, chh, act, cmb = plan_step(pair[::-1])
            d = calc_dmg(t, sp, ih, chh, act, 0, weak, has_shield and not shield_broken and bool(crate), shield_broken)
            ob = (len(chh) + len(ih)) * (220 if (has_shield or has_cage) else 0)
            intr = 180 if (ch["counterInterval"] > 0 and counter_turns <= 1 and (sp or act or cmb)) else 0
            swap(*pair)
            return d + ob + intr
        a, b = max(moves, key=score_move)
        swap(a, b)
        p = plan_step((b, a))
        st = 0
        interrupted = False
        while p[0] or p[2] or p[3]:
            t, sp, ih, chh, act, cmb = p
            if st >= 1 or sp or act or cmb:
                interrupted = True
            hp = max(0, hp - calc_dmg(t, sp, ih, chh, act, st, weak, has_shield and not shield_broken and bool(crate), shield_broken))
            for j in t:
                if j in mud:
                    mud[j] -= 1
                    if mud[j] <= 0:
                        del mud[j]
            for j in ih:
                ice[j] -= 1
                if ice[j] <= 0:
                    del ice[j]
            for j in chh:
                crate[j] -= 1
                if crate[j] <= 0:
                    del crate[j]
                    board[j] = None
            if has_shield and not shield_broken and not crate:
                shield_broken = True
            if hp <= 0 and (not has_cage or (not crate and not ice)):
                return True
            for i, knd in sp.items():
                special[i] = knd
                if knd == RAINBOW:
                    board[i] = WILD
            for j in t:
                board[j], special[j] = None, None
            settle(st)
            for pi in range(N):
                if not slide(pi):
                    break
                settle(st)
            for rr in range(R - 1, -1, -1):
                for cc in range(C):
                    idx = rr*C + cc
                    if board[idx] is None:
                        board[idx], special[idx] = spawn_at(idx, st)
            st += 1
            p = plan_step()
        if ch["counterInterval"] > 0:
            if interrupted:
                hp = max(0, hp - mech["interruptBonusDamage"])
                counter_turns = ch["counterInterval"]
                if hp <= 0 and (not has_cage or (not crate and not ice)):
                    return True
            else:
                counter_turns -= 1
                if counter_turns <= 0:
                    act = ch["counterAction"]
                    cands = [i for i in cells if swappable(i) and not special[i] and board[i] >= 0]
                    for i in range(len(cands)-1, 0, -1):
                        j = index(i+1)
                        cands[i], cands[j] = cands[j], cands[i]
                    used = set()
                    def add_mud(cnt):
                        n = 0
                        for idx in cands:
                            if n >= cnt:
                                break
                            if idx not in used and mud.get(idx, 0) < 2:
                                mud[idx] = min(2, mud.get(idx, 0) + 1)
                                used.add(idx)
                                n += 1
                    def add_ice(cnt):
                        n = 0
                        for idx in cands:
                            if n >= cnt:
                                break
                            if idx not in used and ice.get(idx, 0) <= 0:
                                ice[idx] = 1
                                if not legal_now():
                                    del ice[idx]
                                    continue
                                used.add(idx)
                                n += 1
                        if n < cnt:
                            add_mud(cnt - n)
                    if act["kind"] == "mud":
                        add_mud(act["count"])
                    elif act["kind"] == "ice":
                        add_ice(act["count"])
                    else:
                        add_ice(act["iceCount"])
                        add_mud(act["mudCount"])
                        hp = min(max_hp, hp + act["heal"])
                    counter_turns = ch["counterInterval"]
        if ch["weakness"]:
            weak_left -= 1
            if weak_left <= 0:
                pool = [x for x in colors if x != weak]
                weak = pool[index(len(pool))]
                weak_left = mech["weaknessRotateMoves"]
        moves = legal_now() or shuffle()
    return False


print("M29 Wolf Chapters (Defense/Rescue normal/rare/hidden, 120 games each):")
ch_norm_def = []
for ch in wolf["chapters"][1:]:
    row_rates = {}
    for kind in ("defense", "rescue"):
        rates = {}
        for rar in ("normal", "rare", "hidden"):
            w = sum(simulate_wolf_chapter(ch, kind, rar, 20260401 + i) for i in range(120))
            rates[rar] = w / 120
        check(rates["normal"] > rates["rare"] > rates["hidden"],
              f"M29 Ch{ch['chapter']} {kind} rarity order: {rates}")
        row_rates[kind] = rates
    ch_norm_def.append(sum(row_rates["defense"].values()) / 3)
    print(f"  Ch{ch['chapter']} {ch['title']} ({ch['rows']}x{ch['cols']}): "
          f"def {row_rates['defense']['normal']:.1%}/{row_rates['defense']['rare']:.1%}/{row_rates['defense']['hidden']:.1%} | "
          f"res {row_rates['rescue']['normal']:.1%}/{row_rates['rescue']['rare']:.1%}/{row_rates['rescue']['hidden']:.1%}",
          flush=True)
check(ch_norm_def[0] >= 0.35 and ch_norm_def[-1] >= 0.15, f"M29 playable wolf bands: {ch_norm_def}")
print(f"{len(errors)} failed")
raise SystemExit(bool(errors))
