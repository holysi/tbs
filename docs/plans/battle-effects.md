# 戰法與技能的音效和特效

合戰的兵種攻擊、兵種特性，以及個人戰的技能，各自有對應的音效和畫面特效。

## 內容

- `EffectKind` 共 12 種：`slash` 斬擊、`thrust` 突刺、`heavy` 重擊、`gunshot` 射擊、`volley` 齊射、`throw` 投擲、`charge` 突擊、`flame` 火焰、`spirit` 靈氣、`heal` 治療、`barrier` 結界、`guard` 護衛。
- `TroopType.attackEffect` 是普通攻擊的特效，`TroopTrait.effect` 是特性的特效，`PersonalSkill.effect` 是個人技能的特效。編輯器可以選擇。
- 個人戰的普通攻擊用斬擊，防禦用護衛，傷藥用治療。

## 畫面

- `battle-effects.ts` 把規則事件轉成特效：打在哪個部隊、哪一種、是否爆擊。落空不顯示特效。準備護衛和式神時，特效顯示在被保護的部隊上。
- 特效只用 CSS 繪製，在卡片上播放 900 毫秒。系統設定減少動態效果時不播放。

## 戰法演出

- 合戰發動特性時，全畫面先顯示發動武將的立繪和戰法名稱，播完才結算傷害。標準速度 1 秒，加速時 0.65 秒，點一下可以略過。
- `tactic-show.ts` 決定內容和長度，`battle-session.ts` 控制先後，`render-tactic-show.ts` 建立畫面。
- 我方從左側進場、藍色背景，敵方從右側進場、紅色背景。立繪邊緣的形狀在 `public/images/torn-edge.svg`。

## 部隊動作

- `unit-motions.ts` 把規則事件轉成動作：攻擊前衝、受擊抖動、爆擊加重抖動、落空閃避、施放護衛和式神時放大。反擊接在攻擊後面。
- `play-unit-motion.ts` 播放動作。系統設定減少動態效果時，演出改為靜止畫面，部隊不移動。

## 音效

- `content/sengoku/sounds.json` 列出使用中的錄音：檔案、打擊時間點、音量、原始檔案的取用區段和授權。錄音來自 Sonniss GameAudioGDC 2026，可用於商業遊戲，不能單獨散布音效檔，也不能用來訓練 AI。
- `sound-candidates.json` 是還在挑選的版本，只有試聽頁會讀取，格式相同。
- 沒有錄音或讀取失敗時，改用 `sound-recipes.ts` 的合成音效。治療固定用合成音效。
- 點擊任何按鈕時播放 `click`，戰法演出開始時播放 `tactic`。
- 爆擊、落空和退場另有音效。同一次行動的全體攻擊只播放一次，反擊接在後面播放。
- `sound-player.ts` 有自己的音訊環境，音效故障不影響音樂和遊戲。
- 音效的開關和音量與音樂分開保存，鍵盤 N 開關。控制項只在合戰和迷宮畫面顯示。
