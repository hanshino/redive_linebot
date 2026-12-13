# 布丁屋插圖規範（AI 產圖用）

前端所有插圖位定義在 `frontend/src/art.js`。產好的檔案放進 `frontend/public/art/<name>.webp`（短片用 `.webm`），再把 `art.js` 對應的 `src` 填上 `/art/<name>.webp`。

## 一、統一畫風（每一張都要帶）

**風格**：日系手遊 UI 插畫，帶一點繪本質感。粗細一致的深焦糖色描邊（不用純黑）、平塗加兩階柔和陰影、少量紙張顆粒。光線是溫暖的午後店內光，從左上方打進來。不寫實、不 3D、不用霓虹光或玻璃擬態。

**色票**（提示詞裡直接寫 hex）：

| 用途 | 色 |
|---|---|
| 主色・卡士達 | #F4C542 |
| 描邊・深焦糖 | #4A2410 |
| 次焦糖 | #B98A5E |
| 奶油底 | #FFF9EE / #FFF1C9 |
| 點綴・櫻桃紅（每張只放一小處） | #C81E3A |
| 角色色・青綠（只用在看板娘身上） | #0F7C88 |
| 舞台深色（對戰類背景） | #3B1E0C |

**構圖規則**
- 主體置中偏下，四周留 8% 安全邊：介面會裁圓角、壓文字。
- 菜單小圖（1:1）**只放一個主體**，背景單純，縮到 120px 還認得出來。
- 對戰三張（猜拳、世界王、賽馬）用深焦糖舞台底加一道卡士達聚光；其他日常類用奶油底。
- 畫面裡不放文字、logo、浮水印、UI 框。

**看板娘**：原創角色，不畫任何現有遊戲角色。設定：愛吃布丁的幽靈少女店員，白色短髮、青綠色眼睛（#0F7C88）、半透明的裙襬下緣、卡士達色圍裙、頭上別一顆小布丁髮飾。先產「角色設定圖」，之後每張有她出場的圖都把設定圖當參考圖餵進去，才能維持同一張臉。

## 二、共用提示詞

把下面兩段接在每張圖的主體描述後面。

**Style suffix**
```
Japanese mobile game UI illustration with a picture-book feel. Consistent dark caramel (#4A2410) outlines, never black. Flat colors with two soft shading steps, subtle paper grain. Warm afternoon light from the upper left. Palette limited to custard yellow #F4C542, caramel #B98A5E, cream #FFF9EE, one small cherry red accent #C81E3A. Centered subject with generous safe margins.
```

**Negative**
```
text, letters, logo, watermark, UI frame, photorealistic, 3D render, neon, glassmorphism, gradient mesh, black outlines, cluttered background, existing anime characters
```

## 三、產圖順序

1. `shopkeeper-sheet`：看板娘角色設定圖（不上線，當參考圖用）
2. `shopkeeper`：用設定圖當參考
3. `heroShop`：用設定圖當參考，這張定下整體色調
4. 其餘各張都用 `heroShop` 當風格參考圖

## 四、各張提示詞

| name | 比例・尺寸 | 主體描述（接在 Style suffix 前面） |
|---|---|---|
| shopkeeper-sheet | 3:2・1536×1024 | Character turnaround sheet of an original ghost girl shopkeeper who loves pudding: short white hair, teal eyes #0F7C88, custard-yellow apron, tiny pudding hair clip, translucent fading skirt hem. Front, three-quarter and back views plus three expressions (smile, wink, surprised), plain cream background. |
| shopkeeper | 1:1・512×512 | Bust portrait of the same ghost girl shopkeeper holding a round red stamp, cheerful wink, transparent background. |
| heroShop | 16:9・1920×1080 | A cozy pudding shop front seen from the street: custard-yellow striped awning with scalloped edge, glass display case lined with caramel puddings, the ghost girl shopkeeper waving behind the counter, a chalkboard menu without text, potted plants. Key subjects inside the middle 3:1 band so a desktop crop keeps them. |
| janken | 1:1・512×512 | Two cartoon hands mid rock-paper-scissors duel, one rock one scissors, on a dark caramel stage #3B1E0C with a custard spotlight, small motion lines. |
| worldboss | 1:1・512×512 | Silhouette of a huge horned beast looming over a small stage, dark caramel background #3B1E0C, custard rim light, a few embers. Menacing but cute-proportioned. |
| race | 1:1・512×512 | A small chibi runner sprinting toward a checkered finish flag, speed lines, dark caramel stage #3B1E0C with custard spotlight. |
| gacha | 1:1・512×512 | A capsule toy machine shaped like a pudding, filled with colorful capsules, one capsule popping out, cream background. |
| bag | 1:1・512×512 | An open adventurer's satchel spilling out a few character cards and glowing gem stones, cream background. |
| achievements | 1:1・512×512 | Three shiny medals pinned on a caramel ribbon, the middle one bigger with a pudding emblem, cream background. |
| prestige | 1:1・512×512 | A glowing pudding rising out of a ring of sparkles, soft light rays, cream background. |
| market | 1:1・512×512 | A small market stall with a striped custard awning, character cards clipped on a string, a blank price tag, cream background. |
| manual | 1:1・512×512 | An open menu booklet with a ribbon bookmark and a pudding doodle on the page, no readable text, cream background. |
| hubGames | 3:1・1500×500 | A small arena stage with three spotlights and an empty podium, banners without text, dark caramel tones with custard light. |
| hubMe | 3:1・1500×500 | A wooden desk seen from above: an open stamp card with red stamps, medals, a satchel and a pudding cup, cream tones. |
| hubTrading | 3:1・1500×500 | A row of market stalls with striped custard awnings, character cards and gem stones on display, cream tones. |
| hubCommunity | 3:1・1500×500 | A group of chibi adventurers chatting around a table with a giant pudding in the middle, the ghost girl shopkeeper serving, cream tones. |

## 五、短片（選用）

只有 `heroShop` 值得做成短片：用定稿的靜態圖當第一格，做 4 秒無縫循環，只動遮雨棚輕晃、布丁 Q 彈、看板娘眨眼。輸出 webm（VP9）在 1.5 MB 以內，另外存一張第一格的 webp 當備用。

## 六、驗收

- 縮到實際顯示尺寸（菜單格約 120px、主視覺手機寬 360px）還看得出主體。
- 跟 `heroShop` 並排時，描邊粗細、陰影階數、色溫一致。
- 深色模式下對戰三張不會融進背景（舞台格邊框是卡士達色，圖本身要有亮部）。
