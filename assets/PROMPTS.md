# 晴晴牧场美术素材生成指南（统一绘本风）

当前已完成并上线 **3 张原画**：
- `assets/sheep/cloud.png`（云朵羊）
- `assets/sheep/wool.png`（卷毛羊）
- `assets/tiles/bell.png`（铃铛棋子）

其余 **11 张素材** 可以等生图配额恢复后由助手继续生成，也可以直接用你已开通的 **Gemini / ChatGPT 会员** 复制下面的提示词生成，保存进 `assets/raw/` 后运行一行命令自动抠透明底并缩放：

```powershell
python E:\workspace\sheep-match3\scripts\process_assets.py
```

（提示：建议把已生成的 `assets/sheep/cloud.png` 作为风格参考图一起发给 Gemini / ChatGPT，一致性会更高！）

---

## 一、剩余 3 只小羊（放入 `assets/raw/`，支持 `.jpg`/`.png`/`.webp`）

### `sheep-bell.png` → 铃铛羊
```
Generate 1 square (1:1) sticker-style game character illustration. Style: Cozy Japanese storybook kawaii hand-drawn watercolor-plush illustration, soft cream pastel palette, gentle soft 3D shading, COMPLETE CLOSED warm rounded dark-brown outline (#5a4033) around the entire character silhouette, centered full-body standing chibi character with generous empty margin on all four sides, isolated on a completely pure flat solid white (#FFFFFF) background. NO text, NO watermark, NO frame, NO floor shadow, NO floating sparkles outside the outline. Character: Bell Sheep — adorable chubby chibi soft ivory-cream fluffy sheep with big sparkling dark eyes, soft pink rosy cheeks, sweet happy grin, wearing a bright coral-red ribbon bow tied around its neck with a shiny plump golden pasture bell hanging in front.
```

### `sheep-golden.png` → 金羊毛（隐藏）
```
Generate 1 square (1:1) sticker-style game character illustration. Style: Cozy Japanese storybook kawaii hand-drawn watercolor-plush illustration, soft cream pastel palette, gentle soft 3D shading, COMPLETE CLOSED warm rounded dark-brown outline (#5a4033) around the entire character silhouette, centered full-body standing chibi character with generous empty margin on all four sides, isolated on a completely pure flat solid white (#FFFFFF) background. NO text, NO watermark, NO frame, NO floor shadow, NO floating sparkles outside the outline. Character: Golden Sheep — adorable chubby chibi rare royal sheep with radiant warm honey-gold and butter-cream fluffy wool, big sparkling dark eyes, soft peach rosy cheeks, wearing a cute tiny golden mini-crown with a small pearl jewel on top of its head.
```

### `sheep-night.png` → 星空羊（隐藏）
```
Generate 1 square (1:1) sticker-style game character illustration. Style: Cozy Japanese storybook kawaii hand-drawn watercolor-plush illustration, soft cream pastel palette, gentle soft 3D shading, COMPLETE CLOSED warm rounded dark-brown outline (#5a4033) around the entire character silhouette, centered full-body standing chibi character with generous empty margin on all four sides, isolated on a completely pure flat solid white (#FFFFFF) background. NO text, NO watermark, NO frame, NO floor shadow, NO floating sparkles outside the outline. Character: Night Sheep — adorable chubby chibi dreamy twilight sheep with soft indigo-lavender and pastel-blue fluffy wool flecked with tiny printed golden star patterns inside its wool, big sparkling dark eyes, rosy cheeks, wearing a cute tiny golden crescent moon hairclip on its fluffy bangs.
```

---

## 二、2 张大灰狼表情

### `wolf-normal.png` → 小狼（常态）
```
Generate 1 square (1:1) sticker-style game character illustration. Style: Cozy Japanese storybook kawaii hand-drawn watercolor-plush illustration, soft cream pastel palette, gentle soft 3D shading, COMPLETE CLOSED warm rounded dark-brown outline (#5a4033) around the entire character silhouette, centered full-body chibi character portrait with generous empty margin on all four sides, isolated on a completely pure flat solid white (#FFFFFF) background. NO text, NO watermark, NO frame, NO floor shadow, NO floating elements outside the outline. Character: Mischievous Little Wolf — cute playful chibi soft slate-gray storybook wolf wearing a little coral-red explorer bandana around its neck, fluffy pointed ears, bushy tail peeking behind, cheeky grinning casual-game boss expression (friendly and funny, NOT scary).
```

### `wolf-hurt.png` → 小狼（受伤 / 眩晕）
```
Generate 1 square (1:1) sticker-style game character illustration. Style: Cozy Japanese storybook kawaii hand-drawn watercolor-plush illustration, soft cream pastel palette, gentle soft 3D shading, COMPLETE CLOSED warm rounded dark-brown outline (#5a4033) around the entire character silhouette, centered full-body chibi character portrait with generous empty margin on all four sides, isolated on a completely pure flat solid white (#FFFFFF) background. NO text, NO watermark, NO frame, NO floor shadow, NO floating elements outside the outline. Character: Same cute chibi soft slate-gray storybook wolf wearing a coral-red bandana, now flustered and dizzy with cute cartoon spiral/swirly squinting eyes, a tiny cute pink cartoon bump with a small cream band-aid stuck on top of its head, ears drooping slightly, funny defeated expression (NOT violent or bloody, kid-friendly).
```

---

## 三、剩余 5 个消除图块

### `tile-leaf.png` → 绿叶
```
Generate 1 square (1:1) casual match-3 game icon illustration. Style: Cozy Japanese storybook kawaii hand-drawn watercolor-glossy illustration, soft cream pastel palette, gentle soft 3D sheen, COMPLETE CLOSED warm rounded dark-brown outline (#5a4033) around the entire object, centered with generous empty margin, isolated on a completely pure flat solid white (#FFFFFF) background. NO text, NO shadow, NO sparkles outside outline. Object: adorable plump glossy twin mint-emerald sprout leaves curving upward with a tiny sparkling cyan dewdrop resting on one leaf.
```

### `tile-apple.png` → 苹果
```
Generate 1 square (1:1) casual match-3 game icon illustration. Style: Cozy Japanese storybook kawaii hand-drawn watercolor-glossy illustration, soft cream pastel palette, gentle soft 3D sheen, COMPLETE CLOSED warm rounded dark-brown outline (#5a4033) around the entire object, centered with generous empty margin, isolated on a completely pure flat solid white (#FFFFFF) background. NO text, NO shadow, NO sparkles outside outline. Object: adorable plump shiny warm coral-red apple with a cute curved brown stem, one bright green leaf, and a soft creamy highlight shine.
```

### `tile-yarn.png` → 毛线
```
Generate 1 square (1:1) casual match-3 game icon illustration. Style: Cozy Japanese storybook kawaii hand-drawn watercolor-glossy illustration, soft cream pastel palette, gentle soft 3D sheen, COMPLETE CLOSED warm rounded dark-brown outline (#5a4033) around the entire object, centered with generous empty margin, isolated on a completely pure flat solid white (#FFFFFF) background. NO text, NO shadow, NO sparkles outside outline. Object: adorable plump cozy pastel lavender-violet knitted yarn ball with soft layered yarn strands and two tiny cream wooden knitting needles tucked neatly inside its silhouette.
```

### `tile-star.png` → 星星
```
Generate 1 square (1:1) casual match-3 game icon illustration. Style: Cozy Japanese storybook kawaii hand-drawn watercolor-glossy illustration, soft cream pastel palette, gentle soft 3D sheen, COMPLETE CLOSED warm rounded dark-brown outline (#5a4033) around the entire object, centered with generous empty margin, isolated on a completely pure flat solid white (#FFFFFF) background. NO text, NO shadow, NO sparkles outside outline. Object: adorable plump rounded five-point sky-blue and warm cream-gold crystal lucky star with soft glossy bevel highlight.
```

### `tile-berry.png` → 草莓
```
Generate 1 square (1:1) casual match-3 game icon illustration. Style: Cozy Japanese storybook kawaii hand-drawn watercolor-glossy illustration, soft cream pastel palette, gentle soft 3D sheen, COMPLETE CLOSED warm rounded dark-brown outline (#5a4033) around the entire object, centered with generous empty margin, isolated on a completely pure flat solid white (#FFFFFF) background. NO text, NO shadow, NO sparkles outside outline. Object: adorable plump shiny rose-pink strawberry with cute creamy tear-drop seeds, a fresh scalloped green leaf crown on top, and a glossy highlight.
```

---

## 四、晴晴牧场大厅背景

### `bg-pasture.png` → 牧场背景（横构图 ~4:3）
```
Generate 1 cozy horizontal landscape game background illustration (aspect ratio 4:3). Style: Cozy Japanese storybook kawaii hand-drawn watercolor illustration, soft sunlit cream pastel palette, warm rounded painting edges, peaceful healing pasture atmosphere. Scene: Soft pastel sky-blue gradient with fluffy creamy clouds and a glowing warm morning sun in the upper right corner; gentle layered rolling mint-green and sage-green hills across the background; charming low cream-white wooden fences lining the mid-ground hilltops; a cute tiny distant red-roofed barn cottage and small wooden windmill sitting softly on the far right hill; wide, open, uncluttered soft sunlit spring-green meadow lawn across the entire lower-center foreground dotted with sparse tiny white daisies and soft clover tufts. STRICTLY NO animals, NO sheep, NO wolves, NO people, NO text, NO watermark.
```

---

## 处理完成后接入 `data.js`

把生成好的图片按上面文件名放进 `E:\workspace\sheep-match3\assets\raw\`，运行 `python scripts/process_assets.py`，然后在 `data.js` 中把对应的 `null` 改为：
- `avatarUrl`: `'assets/sheep/bell.png'` / `'assets/sheep/golden.png'` / `'assets/sheep/night.png'`
- `iconUrl`: `'assets/tiles/leaf.png'` / `'assets/tiles/apple.png'` / `'assets/tiles/yarn.png'` / `'assets/tiles/star.png'` / `'assets/tiles/berry.png'`
- `ART`: `pastureBg: 'assets/bg/pasture-bg.png'`, `wolfNormal: 'assets/wolf/wolf-normal.png'`, `wolfHurt: 'assets/wolf/wolf-hurt.png'`
