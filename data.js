(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  game.DATA = {
    DEV_MODE: true,
    PROFILE_CONFIG: { maxNicknameLength: 8, bestFriendBadgeLevel: 5, bestFriendBadgeIcon: '👑', bestFriendBadgeLabel: '挚友纪念徽章' },
    BOOSTERS: {
      hammer: { id: 'hammer', name: '小木锤', icon: '🔨', desc: '敲除任意 1 格并剥 1 层泥（不耗步）', coins: 45, wool: 1, maxPerGame: 2, starter: 1 },
      extraMoves: { id: 'extraMoves', name: '+3 步', icon: '🍬', desc: '本局立即增加 3 步', coins: 60, wool: 2, maxPerGame: 2, starter: 1 }
    },
    DAILY_QUESTS: [
      { id: 'pet', name: '温柔问候', desc: '在牧场摸摸小羊 3 次', target: 3, coins: 40, wool: 1, boosters: {} },
      { id: 'harvest', name: '丰收羊毛', desc: '收取 2 次羊毛泡泡', target: 2, coins: 50, wool: 0, boosters: { hammer: 1 } },
      { id: 'clear', name: '牧场小试', desc: '通关任意普通关卡 1 次', target: 1, coins: 60, wool: 2, boosters: { extraMoves: 1 } }
    ],
    DAILY_BONUS: { coins: 80, wool: 3, boosters: {} },
    ONBOARDING_CONFIG: { starterLevelId: 1, starterSkillType: 'extra_moves', rewardCoins: 60, rewardWool: 3 },
    ECONOMY: { levelWinCoins: [0, 30, 50, 80], repeatThreeStarCoins: 25, fullAlbumCoins: 60, defenseWinCoins: 60, rescueWinCoins: 80, woolCooldownMs: 45000, woolPerHarvest: 1 },
    SHEEP_MOODS: {
      excited: { id: 'excited', icon: '🎉', label: '兴奋', fx: '🎉', lines: ['太好了！{name}终于回来啦！', '欢迎回家！刚刚可担心死你了！', '大家一起转圈庆祝吧，咩！'] },
      scared: { id: 'scared', icon: '😨', label: '害怕', fx: '💦', lines: ['大灰狼就在那边……我们快靠在一起！', '快点把{name}救回来呀！', '大家靠紧一点，别靠近右上角……'] },
      missing: { id: 'missing', icon: '😢', label: '想念', fx: '💭', lines: ['{name}怎么还没回来呀……', '我把最嫩的草留给{name}了，快去找到它吧。', '没有{name}的牧场有点安静呢……'] },
      sleepy: { id: 'sleepy', icon: '😴', label: '困倦', fx: '💤', lines: ['好催眠呀……眼皮快睁不开了，咩……', '找块软软的草地打个盹吧～', '微风轻轻的，最适合睡一觉啦。'] },
      affectionate: { id: 'affectionate', icon: '🥰', label: '亲密', fx: '💕', lines: ['只要你一招手，我马上就跑过来！', '今天也最喜欢待在你身边啦～', '有你在牧场里，心里暖洋洋的！'] },
      happy: { id: 'happy', icon: '😊', label: '开心', fx: '✨', lines: ['今天天气真好！一起追蝴蝶去吧！', '阳光暖烘烘的，忍不住想蹦两下！', '大家一起在牧场撒欢最开心啦！'] }
    },
    PASTURE_STAGE: { bounds: { minX: 0.08, maxX: 0.92, minY: 0.50, maxY: 0.90 }, socialDistance: 0.115, socialCooldownMs: 6500 },
    DECORATIONS: [
      { id: 'picnic', name: '野餐垫', icon: '🧺', imageUrl: 'assets/decor/picnic.png', cost: { coins: 80, wool: 0 }, fx: '🍓', desc: '摆在草地上，小羊会跑来野餐吃草莓', ground: true },
      { id: 'flower', name: '雏菊花圃', icon: '🌼', imageUrl: 'assets/decor/flower.png', cost: { coins: 100, wool: 3 }, fx: '🌼', desc: '甜甜的雏菊花丛，吸引小羊停下闻花', ground: true },
      { id: 'hay', name: '暖暖干草垛', icon: '🌾', imageUrl: 'assets/decor/hay.png', cost: { coins: 120, wool: 5 }, fx: '💤', desc: '软乎乎的干草垛，小羊最爱靠着打盹' },
      { id: 'chime', name: '晴空风铃架', icon: '🎐', imageUrl: 'assets/decor/chime.png', cost: { coins: 160, wool: 8 }, fx: '🎵', desc: '微风吹过叮咚作响，小羊会凑近听歌' },
      { id: 'house', name: '温馨小羊舍', icon: '🏠', imageUrl: 'assets/decor/house.png', cost: { coins: 220, wool: 12 }, fx: '✨', desc: '温暖的绘本小木屋，牧场的治愈地标' },
      { id: 'lantern', name: '星光露营灯', icon: '🏮', imageUrl: 'assets/decor/lantern.png', cost: { coins: 420, wool: 24 }, fx: '✨', desc: '神秘牧羊人带来的星光灯，夜里格外温暖', hidden: true, glowNight: true },
      { id: 'swing', name: '彩虹木秋千', icon: '🌈', imageUrl: 'assets/decor/swing.png', cost: { coins: 480, wool: 28 }, fx: '🎵', desc: '缠满野花的限定秋千，小羊最爱凑过来听风', hidden: true },
      { id: 'fountain', name: '月光小喷泉', icon: '⛲', imageUrl: 'assets/decor/fountain.png', cost: { coins: 560, wool: 34 }, fx: '💧', desc: '映着月光的石雕小泉，牧场里的稀世珍宝', hidden: true }
    ],
    SHOP_CONFIG: { refreshIntervalMs: 1800000, manualRefreshCoins: 30, decorSlots: 3, sheepSlots: 2 },
    SHEPHERD_CONFIG: {
      visitChance: 0.25, cooldownGames: 2, stayDurationMs: 900000, discounts: [0.85, 0.9, 1],
      greetings: ['刚从星光山谷赶路过来，背囊里藏了几件稀罕物，天黑前就得动身啦！', '好暖和的牧场呀～来看看我这次捎来的隐藏小宝贝吧。', '每次路过带的东西都不太一样，有缘的话别错过哟！', '听说这里的小羊都被照顾得很好，特意留了点好货给你。']
    },
    ART: { mapMeadow: 'assets/bg/map-meadow.png', mapOrchard: 'assets/bg/map-orchard.png',
      shepherd: 'assets/npc/shepherd.png', brandSheep: 'assets/sheep/cloud.png', pastureBg: 'assets/bg/pasture-bg.png', orchardBg: 'assets/bg/orchard-bg.png', wolfNormal: 'assets/wolf/wolf-normal.png', wolfHurt: 'assets/wolf/wolf-hurt.png',
      wolfPaw: 'assets/wolf/wolf-paw.png', wolfLoom: 'assets/wolf/wolf-loom.png',
      wolfSmug: 'assets/wolf/wolf-smug.png', wolfPalms: 'assets/wolf/wolf-palms.png',
      wolfFlee: 'assets/wolf/wolf-flee.png', wolfWalkaway: 'assets/wolf/wolf-walkaway.png',
      wolfPasture: 'assets/wolf/wolf-pasture.png' },
    PASTURES: [
      { id: 'meadow', name: '晴晴草地', icon: '🌿', bgUrl: 'assets/bg/pasture-bg.png', unlockLevel: 1 },
      { id: 'orchard', name: '蜜果果园', icon: '🍎', bgUrl: 'assets/bg/orchard-bg.png', unlockLevel: 7 }
    ],
    PASTURE_WEATHERS: [
      { id: 'clear', name: '晴朗', icon: '☀️' },
      { id: 'rain', name: '细雨', icon: '🌦️' },
      { id: 'leaves', name: '落叶', icon: '🍂' },
      { id: 'snow', name: '飘雪', icon: '❄️' }
    ],
    PASTURE_TIMES: [
      { id: 'morning', name: '晨光', icon: '☀️' },
      { id: 'dusk', name: '黄昏', icon: '🌇' },
      { id: 'night', name: '星夜', icon: '🌙' }
    ],
    GIFT_BOX_CONFIG: {
      weights: { coins: 48, wool: 32, sheepNormalRare: 16, sheepHidden: 4 },
      coinsReward: 120, woolReward: 8, bundleCoins: 100, bundleWool: 6
    },
    SHEEP_EXCHANGE_COST: {
      normal: { coins: 240, wool: 12 },
      rare: { coins: 380, wool: 22 },
      hidden: { coins: 600, wool: 36 }
    },
    STAR_MILESTONES: [
      { stars: 6, coins: 80, wool: 4, label: '6★ 牧场补给' },
      { stars: 15, coins: 140, wool: 8, label: '15★ 果园行囊' },
      { stars: 24, coins: 200, wool: 12, label: '24★ 丰收礼袋' },
      { stars: 36, coins: 180, wool: 12, guaranteedSheep: true, label: '36★ 满星小羊礼盒' }
    ],
    TILES: [
      { id: 'leaf', icon: '🌿', tint: '#e1f5d9', iconUrl: 'assets/tiles/leaf.png' },
      { id: 'apple', icon: '🍎', tint: '#ffe3dc', iconUrl: 'assets/tiles/apple.png' },
      { id: 'bell', icon: '🔔', tint: '#fff1bd', iconUrl: 'assets/tiles/bell.png' },
      { id: 'yarn', icon: '🧶', tint: '#ede1ff', iconUrl: 'assets/tiles/yarn.png' },
      { id: 'star', icon: '⭐', tint: '#d8f2ff', iconUrl: 'assets/tiles/star.png' },
      { id: 'berry', icon: '🍓', tint: '#ffdced', iconUrl: 'assets/tiles/berry.png' }
    ],
    TAG_LABELS: { meadow: '青草系', orchard: '果园系', starlight: '星光系', treasure: '珍宝系' },
    PERSONALITIES: {
      clingy: { name: '温柔黏人', preferredDecor: ['picnic'], speedMul: 1.0, callPriority: 2.0, idleFx: '💕', rainBehavior: 'comfort', wolfBehavior: 'comfort',
        lines: ['靠过来呀，我的毛毛很暖。', '不着急，我陪你慢慢走。', '小耳朵借给你，想说什么都可以。', '挨着你坐，风就吹不到啦。'] },
      sleepy: { name: '慵懒贪吃', preferredDecor: ['hay'], speedMul: 0.78, callPriority: 0.85, idleFx: '💤', rainBehavior: 'nap', wolfBehavior: 'startled',
        lines: ['把干草拍松，枕头就做好啦。', '我闭着眼也能闻出嫩草在哪儿。', '等我嚼完这一口就睡……', '梦里的苹果也好脆呀。'] },
      lively: { name: '活泼好奇', preferredDecor: ['chime', 'picnic'], speedMul: 1.28, callPriority: 1.4, idleFx: '♪', rainBehavior: 'splash', wolfBehavior: 'dart',
        lines: ['猜猜我一跳能跨几朵花？', '快看，我的影子也在跑！', '谁先跑到木栏那里谁赢！', '嘘，草里藏着一只小蚂蚱！'] },
      elegant: { name: '爱美优雅', preferredDecor: ['flower', 'chime'], speedMul: 0.92, callPriority: 1.0, idleFx: '✨', rainBehavior: 'shelter', wolfBehavior: 'huddle',
        lines: ['白雏菊别在耳边刚刚好。', '轻轻踩，别碰掉花瓣上的水珠。', '小水洼是我的梳妆镜。', '风一吹，卷毛就有了花香。'] },
      mystic: { name: '安静神秘', preferredDecor: ['house', 'chime'], speedMul: 0.86, callPriority: 0.95, idleFx: '⭐', rainBehavior: 'observe', wolfBehavior: 'watch',
        lines: ['每颗星星都有自己的小名。', '听，远处有一颗星打了个喷嚏。', '月亮走过的地方，草尖会发光。', '我把愿望悄悄系在了风铃上。'] },
      timid: { name: '胆小害羞', preferredDecor: ['house'], speedMul: 0.9, callPriority: 0.9, idleFx: '🍀', rainBehavior: 'shelter', wolfBehavior: 'hide',
        lines: ['那个……我能跟你一起走吗？', '草丛响了一下，是小兔子吗？', '我练习了好久才敢大声咩。', '这朵小花给你，别笑我脸红呀。'] },
      brave: { name: '勇敢热心', preferredDecor: ['picnic', 'chime'], speedMul: 1.12, callPriority: 1.3, idleFx: '☀️', rainBehavior: 'normal', wolfBehavior: 'guard',
        lines: ['我走前面，大家跟紧啦！', '谁还没回来？我去接它。', '木栏边交给我来巡逻。', '害怕就喊我，我跑得可快了！'] }
    },
    PASTURE_DIALOGUES: {
      weatherLines: {
        clear: ['晒过的草有饼干味！', '蓝天上飘着一团大羊毛。', '阳光把小路照得亮闪闪。', '今天的影子格外清楚呢。'],
        rain: ['雨点在屋顶敲小鼓。', '水洼里开了一圈圈小花。', '雨后的青草最鲜嫩啦。', '耳朵尖挂住了一滴雨！'],
        leaves: ['落叶在脚底沙沙唱歌。', '这片红叶像一颗小爱心。', '我想收集一整篮金叶子。', '叶子转了三圈才落地呢！'],
        snow: ['我的蹄印排成了一串小花。', '雪地和我的毛谁更白？', '呼一口气，变出一朵小云。', '雪花落在鼻尖就不见啦！']
      },
      timeLines: {
        morning: ['早呀，草尖还挂着露水呢。', '太阳刚探头，我就醒啦！', '先伸个大懒腰，再吃早饭。', '清晨的风把耳朵吹醒了。'],
        dusk: ['晚霞像一层草莓酱。', '我的影子都伸到木栏外啦。', '再玩一小会儿就回家。', '第一颗星星在哪里呢？'],
        night: ['月亮给小路镶了银边。', '轻一点，花儿都睡啦。', '听得见草丛里的虫鸣吗？', '今晚想做个甜甜的梦。']
      },
      affectionLines: {
        low: ['你也喜欢这片草地吗？', '我还在记你的脚步声。', '下次也来找我玩吧！', '可以摸摸我的耳朵哦。'],
        mid: ['一听脚步就知道是你！', '我们又见面啦，咩！', '来，我带你看我的秘密角落。', '今天也给你留了位置。'],
        high: ['最好的那颗苹果一直给你留着。', '你一笑，我的尾巴就摇个不停。', '跟你在一起，去哪儿都像回家。', '明天也一起看日出，好吗？']
      },
      conversations: [
        { id: 'starlight_friends', speakers: ['cloud', 'night'], time: 'night', wolfPresent: false, turns: [
          { speaker: 0, text: '今晚的星星好多呀！' }, { speaker: 1, text: '那是我的朋友们哦！' }, { speaker: 0, text: '那你也会飞到天上去吗？' }] },
        { id: 'play_or_nap', personalities: ['lively', 'sleepy'], turns: [
          { speaker: 0, text: '起来玩捉迷藏吧！' }, { speaker: 1, text: '好，我藏在梦里，你来找我。' }] },
        { id: 'stand_by_me', personalities: ['brave', 'timid'], wolfPresent: true, turns: [
          { speaker: 0, text: '躲到我身后，我盯着大灰狼！' }, { speaker: 1, text: '嗯……我也帮你看着后面。' }] },
        { id: 'warm_rain', personalities: ['clingy', 'timid'], weather: 'rain', turns: [
          { speaker: 0, text: '挤一挤，咱们一起挡雨。' }, { speaker: 1, text: '好暖呀，耳朵都不抖了。' }] },
        { id: 'puddle', personalities: ['lively', 'elegant'], weather: 'rain', turns: [
          { speaker: 0, text: '看我的水花跳！' }, { speaker: 1, text: '等等，我的卷毛才刚吹干呀！' }] },
        { id: 'night_watch', personalities: ['mystic', 'brave'], wolfPresent: true, turns: [
          { speaker: 0, text: '狼的耳朵动了一下。' }, { speaker: 1, text: '你看左边，我守右边！' }] },
        { id: 'butterflies', personalities: ['clingy', 'lively'], weather: 'clear', turns: [
          { speaker: 0, text: '小蝴蝶飞走啦，等等我！' }, { speaker: 1, text: '别动！它落在你头上啦！' }] },
        { id: 'snow_catch', personalities: ['sleepy', 'lively'], weather: 'snow', turns: [
          { speaker: 0, text: '张开嘴就能接到雪花吗？' }, { speaker: 1, text: '能呀！我已经吃了七片！' }] },
        { id: 'sunset', personalities: ['elegant', 'mystic'], time: 'dusk', turns: [
          { speaker: 0, text: '晚霞这颜色，做发带真好看。' }, { speaker: 1, text: '等星星出来，再缀几颗亮钻。' }] },
        { id: 'promise', personalities: ['brave', 'clingy'], wolfPresent: false, turns: [
          { speaker: 0, text: '我会一直守护这片牧场！' }, { speaker: 1, text: '那我就负责守护你。' }] }
      ]
    },
    AFFECTION_LEVELS: [
      { level: 1, min: 0, name: '初次见面', icon: '🌱', aura: null },
      { level: 2, min: 20, name: '渐渐熟悉', icon: '🍀', aura: null },
      { level: 3, min: 60, name: '亲密伙伴', icon: '🌸', aura: 'petals' },
      { level: 4, min: 150, name: '心有灵犀', icon: '✨', aura: 'glow' },
      { level: 5, min: 300, name: '最好的朋友', icon: '👑', aura: 'starlight' }
    ],
    AFFECTION_CONFIG: { petPoints: 2, petCooldownMs: 30000, levelWinPoints: 6, rescueWinPoints: 15, woolHarvestPoints: 1 },
    SHEEP_CATALOG: [
      { id: 'cloud', name: '云朵羊', icon: '🐑', rarity: 'normal', rarityLabel: '普通', wolfWeight: 1, quote: '咩～今天草地真暖和！', avatarUrl: 'assets/sheep/cloud.png',
        favoriteFood: '草莓蛋糕', bestFriendId: 'night', stories: [
          { level: 1, title: '一小朵云', text: '初来那天，风把我的白毛吹得好高。你伸手替我摘下一片樱花。' },
          { level: 3, title: '两把小叉子', text: '草莓蛋糕切歪了。我偷偷把草莓多的那一块，推到了你面前。' },
          { level: 5, title: '云朵的家', text: '星空羊问我，云最后飘去哪里。我指了指你亮着灯的窗。' }
        ],
        personality: 'clingy', quotes: ['给你留了野餐垫上最暖的角落。', '走慢一点嘛，我想挨着你。', '你回来啦！我认得你的脚步声。', '摸摸左边，右边也要！', '刚才那朵云，长得像我们俩。', '摘颗草莓，一人一半好不好？'],
        tags: ['meadow'], skill: { type: 'extra_moves', name: '云朵祝福', desc: '开局额外 +1 步', params: { moves: 1 } } },
      { id: 'wool', name: '卷毛羊', icon: '🐏', rarity: 'normal', rarityLabel: '普通', wolfWeight: 1, quote: '蓬松卷毛准备迎战！', avatarUrl: 'assets/sheep/wool.png',
        favoriteFood: '烤苹果派', bestFriendId: 'golden', stories: [
          { level: 1, title: '干草枕头', text: '第一晚，枕头里有根草挠鼻子。我打了个喷嚏，连月亮都醒了。' },
          { level: 3, title: '午睡的香气', text: '梦里有只苹果派追着我跑。醒来时，你正端着烤盘站在门口。' },
          { level: 5, title: '冬日围巾', text: '金羊毛帮我把第一缕卷毛织进围巾。绕在你脖子上，刚好够我也钻进去。' }
        ],
        personality: 'sleepy', quotes: ['干草垛晒得正好，借我躺一会儿。', '刚才梦见一整座苹果山！', '再睡五分钟，咩……', '这口青草有太阳的味道。', '你摸得我耳朵都软啦。', '打个哈欠，也分你一半困意。'],
        tags: ['meadow'], skill: { type: 'clear_line', name: '毛线冲击', desc: '每消 18 格充能，点击清 1 行（限 2 次）', params: { charge: 18, axis: 'row', maxUses: 2 } } },
      { id: 'bell', name: '铃铛羊', icon: '🔔🐑', rarity: 'rare', rarityLabel: '稀有', wolfWeight: 2.5, quote: '叮当叮当，连消加倍！', avatarUrl: 'assets/sheep/bell.png',
        favoriteFood: '蜂蜜小饼干', bestFriendId: 'berry', stories: [
          { level: 1, title: '迟到的铃声', text: '我踮着脚走进木门，想给你一个惊喜。脖子上的铃铛先说了你好。' },
          { level: 3, title: '饼干暗号', text: '草莓羊和我约好了，响两声就开饭。你一来，我们就多响一声。' },
          { level: 5, title: '雨夜归途', text: '雾里看不清小路，我在门边摇了好久的铃。终于，你的脚步声跟上了拍子。' }
        ],
        personality: 'lively', quotes: ['听！风铃在跟我的铃铛打招呼！', '刚才那只蝴蝶飞去哪儿啦？', '数到三，一起跑！', '我发现了野餐垫下的小秘密。', '再碰一下耳朵，叮！', '今天能不能再闯一关呀？'],
        tags: ['meadow', 'orchard'], skill: { type: 'boost_goal_tile', name: '幸运铃声', desc: '目标图块掉率 ×1.25；非收集关加泥潭分/狼伤', params: { factor: 1.25, maxFactor: 1.6, fallbackMudBonus: 15, fallbackWolfRatio: 0.08 } } },
      { id: 'golden', name: '金羊毛', icon: '✨🐑', rarity: 'hidden', rarityLabel: '隐藏', wolfWeight: 5, quote: '闪闪发光，小心大灰狼！', avatarUrl: 'assets/sheep/golden.png',
        favoriteFood: '雏菊花茶', bestFriendId: 'wool', stories: [
          { level: 1, title: '一颗金扣子', text: '清晨的露珠挂在胸前，你说像一颗金扣子。我走得很慢，怕它掉下来。' },
          { level: 3, title: '茶杯里的花', text: '你往杯里放了一朵雏菊。等它慢慢舒展开，我也敢把心事说给你听了。' },
          { level: 5, title: '补丁上的太阳', text: '卷毛羊教我缝了一枚小太阳。你那只旧口袋，又能装满春天了。' }
        ],
        personality: 'elegant', quotes: ['雏菊上还挂着一颗小露珠。', '帮我看看，花环戴正了吗？', '风铃的影子也会跳舞呢。', '这缕阳光正好配我的卷毛。', '谢谢你把我的刘海理顺。', '想送你一朵刚开的花。'],
        tags: ['starlight', 'treasure'], skill: { type: 'score_boost', name: '黄金时刻', desc: '闯关得分 +15%，狼战伤害 +10%', params: { ratio: 0.15, wolfDamageRatio: 0.10 } } },
      { id: 'night', name: '星空羊', icon: '🌙🐑', rarity: 'hidden', rarityLabel: '隐藏', wolfWeight: 5, quote: '星光护体，三消高手！', avatarUrl: 'assets/sheep/night.png',
        favoriteFood: '蓝莓星光塔', bestFriendId: 'cloud', stories: [
          { level: 1, title: '屋檐下的星星', text: '小羊舍的屋檐遮住半边天。我往旁边挪了挪，给你也留出一颗星。' },
          { level: 3, title: '蓝莓星座', text: '云朵羊把蓝莓排成北斗七星。你吃掉一颗，我们就发明了新的星座。' },
          { level: 5, title: '第八颗星', text: '回家的路上，我数到第八颗星。原来是你提着灯，来接我啦。' }
        ],
        personality: 'mystic', quotes: ['小羊舍的屋顶，最适合数星星。', '白天的月亮藏在我耳朵后面。', '听，风铃把梦摇醒了。', '你掌心好暖，像一颗小星星。', '等天黑了，一起找北斗七星吧。', '我替你收好了一颗流星。'],
        tags: ['starlight'], skill: { type: 'clear_color', name: '星光降临', desc: '每消 24 格充能，点击清 1 种颜色（限 1 次）', params: { charge: 24, maxUses: 1 } } },
      { id: 'berry', name: '草莓羊', icon: '🍓🐑', rarity: 'normal', rarityLabel: '普通', wolfWeight: 1, quote: '酸甜草莓最配晴天啦！', avatarUrl: 'assets/sheep/berry.png',
        favoriteFood: '鲜奶油草莓卷', bestFriendId: 'bell', stories: [
          { level: 1, title: '红鼻尖', text: '躲在叶子后面偷吃草莓，鼻尖沾了果汁。你递来一方格子手帕。' },
          { level: 3, title: '卷起春天', text: '铃铛羊负责打拍子，我负责卷蛋糕。卷到最后，奶油都跑到耳朵上了。' },
          { level: 5, title: '留种的小信封', text: '我把最甜那颗草莓的种子封好。信封上写着，明年也和你一起种。' }
        ],
        personality: 'lively', quotes: ['鼻尖上有草莓汁吗？','第一颗红果子留给你！','树下的野餐垫铺好啦。','跟我去找最大的草莓！','今天的风是果酱味的。','偷偷尝一口，嘘！'],
        tags: ['orchard','meadow'], skill: { type: 'boost_goal_tile', name: '果香呼唤', desc: '目标图块掉率 ×1.20；非收集关加泥潭分/狼伤', params: { factor: 1.2, maxFactor: 1.55, fallbackMudBonus: 12, fallbackWolfRatio: 0.06 } } },
      { id: 'clover', name: '四叶草羊', icon: '🍀🐑', rarity: 'rare', rarityLabel: '稀有', wolfWeight: 2.5, quote: '把好运分你一半！', avatarUrl: 'assets/sheep/clover.png',
        favoriteFood: '抹茶三叶饼', bestFriendId: 'sun', stories: [
          { level: 1, title: '叶子后面', text: '初次见面，我躲在三片叶子后面。你坐下来等，等到我自己探出头。' },
          { level: 3, title: '第四片叶子', text: '暖阳羊烤了三叶饼。你把一颗小糖心放在缺口，四叶草就长齐了。' },
          { level: 5, title: '小小的勇气', text: '今天我先开口喊了你的名字。声音很轻，你却隔着整片草地朝我挥手。' }
        ],
        personality: 'timid', quotes: ['第四片叶子在你手心！','一起许愿吧，咩。','你一来，好运就跟来啦。','这片嫩叶给你当书签。','风把我的刘海吹歪啦！','再陪我走一小段嘛。'],
        tags: ['meadow','orchard'], skill: { type: 'clear_line', name: '风拂草浪', desc: '每消 19 格充能，点击清 1 列（限 2 次）', params: { charge: 19, axis: 'col', maxUses: 2 } } },
      { id: 'sun', name: '暖阳羊', icon: '☀️🐑', rarity: 'hidden', rarityLabel: '隐藏', wolfWeight: 5, quote: '晒暖毛毛，心情放晴！', avatarUrl: 'assets/sheep/sun.png',
        favoriteFood: '焦糖布丁', bestFriendId: 'clover', stories: [
          { level: 1, title: '早安值日生', text: '我抢在太阳前面起床，沿着围栏走了一圈。第一声早安，留给开门的你。' },
          { level: 3, title: '摇晃的布丁', text: '雷声响了，四叶草羊有点怕。我们一起看布丁晃呀晃，笑得忘了打雷。' },
          { level: 5, title: '换我守夜', text: '你靠着我睡着了。我一动也没动，直到晚霞把我们的影子缝在了一起。' }
        ],
        personality: 'brave', quotes: ['耳朵尖藏了一束光。','给你晒了条小毯子。','朝霞把苹果染红啦。','来暖暖手吧！','花瓣上的露珠亮晶晶。','把今天的阳光装进口袋。'],
        tags: ['orchard','treasure'], skill: { type: 'score_boost', name: '晨曦耀斑', desc: '闯关得分 +12%，狼战伤害 +12%', params: { ratio: 0.12, wolfDamageRatio: 0.12 } } }
    ],
    PASTURE_CONFIG: {
      scoreBonusPerSheep: 0.04, battlePointsPerSheep: 0.03, maxBonusSheep: 5,
      synergies: [
        { id: 'meadow_chorus', name: '青草合唱', tag: 'meadow', minCount: 2, desc: '闯关得分额外 +5%', effect: { scoreBonus: 0.05 } },
        { id: 'starlight_guard', name: '星夜共鸣', tag: 'starlight', minCount: 2, desc: '狼战额外 +1 步', effect: { wolfExtraMoves: 1 } },
        { id: 'orchard_feast', name: '果园丰收', tag: 'orchard', minCount: 2, desc: '闯关得分额外 +5%', effect: { scoreBonus: 0.05 } }
      ]
    },
    CHAPTERS: [
      { id: 1, name: '第一章 · 晴晴牧场', theme: 'meadow', bgUrl: 'assets/bg/map-meadow.png', range: [1, 6], desc: '晨光草地与泥潭小径' },
      { id: 2, name: '第二章 · 蜜果果园', theme: 'orchard', bgUrl: 'assets/bg/map-orchard.png', range: [7, 12], desc: '木栏果林与厚泥挑战' }
    ],
    LEVELS: [
      { id: 1, chapter: 1, mapPos: [16,78], name: '新手草地', rows: 7, cols: 7, tileCount: 4, moves: 12, minInitialMoves: 3,
        blocked: [], mud: [], goals: [{ type: 'collect', tile: 'leaf', count: 14 }],
        difficultyLabel: '入门 · 4色收集', targetScore: 1000, stars: [1000, 1850, 2200] },
      { id: 2, chapter: 1, mapPos: [49,77], name: '阳光果园', rows: 7, cols: 7, tileCount: 5, moves: 15, minInitialMoves: 3,
        blocked: [], mud: [], goals: [{ type: 'collect', tile: 'apple', count: 16 }, { type: 'collect', tile: 'star', count: 16 }],
        difficultyLabel: '进阶 · 双色收集', targetScore: 1000, stars: [1000, 2000, 2500] },
      { id: 3, chapter: 1, mapPos: [78,63], name: '木栏小径', rows: 7, cols: 7, tileCount: 5, moves: 18, minInitialMoves: 2,
        blocked: [[2,2],[2,4],[4,2],[4,4]], mud: [[1,2,1],[1,3,1],[1,4,1],[3,2,1],[3,3,1],[3,4,1]],
        goals: [{ type: 'mud' }], difficultyLabel: '地形 · 清泥绕栏', targetScore: 900, stars: [900, 1800, 2450] },
      { id: 4, chapter: 1, mapPos: [72,42], name: '露珠泥潭', rows: 7, cols: 7, tileCount: 5, moves: 12, minInitialMoves: 1,
        blocked: [[3,1],[3,5]], mud: [[2,2,1],[2,3,2],[2,4,1],[3,2,2],[3,4,2],[4,2,1],[4,3,2],[4,4,1]],
        goals: [{ type: 'mud' }], difficultyLabel: '挑战 · 双层厚泥', targetScore: 1200, stars: [1200, 1850, 2250] },
      { id: 5, chapter: 1, mapPos: [64,24], name: '星空牧场', rows: 7, cols: 7, tileCount: 6, moves: 16, minInitialMoves: 1,
        blocked: [[1,1],[1,5],[5,1],[5,5]], mud: [[2,2,1],[2,3,2],[3,2,1],[3,3,2],[3,4,1],[4,3,1]],
        goals: [{ type: 'mud' }, { type: 'collect', tile: 'berry', count: 14 }],
        difficultyLabel: '大师 · 6色混合', targetScore: 1000, stars: [1000, 1900, 2400] },
      { id: 6, chapter: 1, mapPos: [22,36], name: '风车山丘', rows: 7, cols: 7, tileCount: 5, moves: 15, minInitialMoves: 1,
        blocked: [[2,1],[2,5],[4,1],[4,5]], mud: [[2,2,1],[2,3,2],[2,4,1],[3,2,2],[3,4,2],[4,2,1],[4,3,2],[4,4,1]],
        goals: [{ type: 'mud' }, { type: 'collect', tile: 'leaf', count: 12 }],
        difficultyLabel: '章末 · 牧场守卫', targetScore: 1200, stars: [1200, 2050, 2750] },
      { id: 7, chapter: 2, mapPos: [26,76], name: '果园入口', rows: 7, cols: 7, tileCount: 5, moves: 16, minInitialMoves: 1,
        blocked: [[3,2],[3,4]], mud: [],
        goals: [{ type: 'collect', tile: 'apple', count: 18 }, { type: 'collect', tile: 'bell', count: 18 }],
        difficultyLabel: '果园 · 双色采摘', targetScore: 1200, stars: [1200, 1500, 2000] },
      { id: 8, chapter: 2, mapPos: [51,83], name: '铃铛果林', rows: 7, cols: 7, tileCount: 5, moves: 16, minInitialMoves: 1,
        blocked: [[1,3],[3,1],[3,5],[5,3]], mud: [[2,2,1],[2,3,1],[2,4,1],[4,2,1],[4,3,1],[4,4,1]],
        goals: [{ type: 'mud' }, { type: 'collect', tile: 'bell', count: 16 }],
        difficultyLabel: '果园 · 铃声清泥', targetScore: 1200, stars: [1200, 1750, 2300] },
      { id: 9, chapter: 2, mapPos: [74,72], name: '毛线工坊', rows: 7, cols: 7, tileCount: 5, moves: 23, minInitialMoves: 1,
        blocked: [[2,2],[2,4],[4,2],[4,4]], mud: [[1,3,1],[2,3,2],[3,1,1],[3,2,2],[3,4,2],[3,5,1],[4,3,2],[5,3,1]],
        goals: [{ type: 'mud' }],
        difficultyLabel: '果园 · 厚泥穿行', targetScore: 1200, stars: [1200, 2550, 3400] },
      { id: 10, chapter: 2, mapPos: [72,38], name: '蜂蜜小径', rows: 7, cols: 7, tileCount: 6, moves: 20, minInitialMoves: 1,
        blocked: [[1,1],[1,5],[5,1],[5,5]], mud: [[2,2,1],[2,3,2],[3,2,1],[3,3,2],[3,4,1],[4,3,1]],
        goals: [{ type: 'mud' }, { type: 'collect', tile: 'apple', count: 16 }],
        difficultyLabel: '进阶 · 6色果泥', targetScore: 1200, stars: [1200, 2000, 2650] },
      { id: 11, chapter: 2, mapPos: [54,25], name: '星露果园', rows: 7, cols: 7, tileCount: 6, moves: 21, minInitialMoves: 1,
        blocked: [[2,1],[2,5],[4,1],[4,5]], mud: [[2,2,1],[2,3,2],[2,4,1],[3,2,2],[3,4,2],[4,2,1],[4,3,2],[4,4,1]],
        goals: [{ type: 'mud' }, { type: 'collect', tile: 'star', count: 16 }],
        difficultyLabel: '挑战 · 星露双泥', targetScore: 1200, stars: [1200, 2150, 2850] },
      { id: 12, chapter: 2, mapPos: [24,41], name: '丰收盛典', rows: 7, cols: 7, tileCount: 6, moves: 23, minInitialMoves: 1,
        blocked: [[1,2],[1,4],[5,2],[5,4]], mud: [[2,2,1],[2,3,2],[2,4,1],[3,2,2],[3,4,2],[4,2,1],[4,3,2],[4,4,1]],
        goals: [{ type: 'mud' }, { type: 'collect', tile: 'berry', count: 16 }],
        difficultyLabel: '终章 · 果园大师', targetScore: 1200, stars: [1200, 2500, 3300] }
    ],
    SCORING: { perTile: 15, fourBonus: 45, lineBonus: 70, mudBonus: 35, comboStep: 0.35, bonusPoints: 300, moveBonus: 150, repeatThreeStarBonus: 150 },
    PITY_CONFIG: { failStreakThreshold: 2, goalTileBoost: 1.35 },
    WOLF_CONFIG: {
      trackGoal: 3,
      locationMultiplier: { pasture: 2.0, warehouse: 0.5 },
      raidChance: { pasture: 0.1, warehouse: 0.04, emptyPasture: 0.4 },
      raidCooldownGames: 1,
      captureRescueChances: 5,
      defendBonusRescueChances: 5,
      defenseRewardPoints: 150,
      rescueRewardPoints: 200,
      combat: { perTileDamage: 22, fourCritBonus: 65, lineCritBonus: 110, mudDamageBonus: 20, comboStep: 0.4 },
      defenseByRarity: {
        normal: { hp: 2100, moves: 13, tileCount: 5, blocked: [[3,2],[3,4]] },
        rare: { hp: 2600, moves: 13, tileCount: 5, blocked: [[3,2],[3,4]] },
        hidden: { hp: 3100, moves: 13, tileCount: 5, blocked: [[3,2],[3,4]] },
        empty: { hp: 1900, moves: 13, tileCount: 5, blocked: [[3,2],[3,4]] }
      },
      rescueByRarity: {
        normal: { hp: 2250, moves: 13, tileCount: 5, blocked: [[3,2],[3,4]] },
        rare: { hp: 2750, moves: 13, tileCount: 5, blocked: [[3,2],[3,4]] },
        hidden: { hp: 3250, moves: 13, tileCount: 5, blocked: [[3,2],[3,4]] }
      }
    }
  };
})();
