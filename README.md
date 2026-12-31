# tbs

架空日本戰國的回合制戰略遊戲。設計見 [docs/design/first-playable.md](docs/design/first-playable.md)，開發規則見 [AGENTS.md](AGENTS.md)。

## 開始遊玩

需要 Node.js 26。第一次先安裝開發工具：

```sh
npm ci --ignore-scripts
```

建置並啟動，然後開啟 <http://localhost:5170>：

```sh
npm run play
```

## 常用指令

| 指令 | 用途 |
| --- | --- |
| `npm run check` | 檢查型別、程式規則並執行測試 |
| `npm run edit` | 開啟角色與數值編輯器：<http://localhost:5171> |
| `npm run play` 後開啟 <http://localhost:5170/effects.html> | 逐一試聽音效、特效、戰法演出和部隊動作，只供開發使用，不隨遊戲發行 |
| `npm run simulate` | 模擬各種編隊的勝率 |
| `npm run simulate:campaign` | 模擬整場戰役的勝率和回合數，後面可加打法（eager、patient、massed）和局數 |
| `npm run simulate:dungeons` | 模擬各等級隊伍的迷宮通關率 |

## 修改內容

角色和數值可以用編輯器修改，執行 `npm run edit` 後開啟 <http://localhost:5171>。編輯器會先檢查內容才存檔，並把原檔備份到 `.editor-backups/`（保留最近 20 份）。

`content.json` 的 `usesAdventure` 設為 `false` 時，遊戲不使用探索、迷宮、道具、商店、熟悉度、個人技能和劇情圖。沒有寫這個欄位時照常使用。

一款作品可以有多個劇本。原本的劇本留在內容包最外層；其他劇本放在 `scenarios/<劇本代號>/`，各有 `scenario.json`、`story-events.json` 和 `discoveries.json`，再把代號列在 `content.json` 的 `scenarios`。武將、兵種、道具、技能、迷宮、平衡設定、用語與素材由所有劇本共用。模擬時用環境變數 `TBS_SCENARIO` 指定劇本。

畫面樣式寫在 `theme.json`：`colors` 是六位色碼，`fonts` 是字型名稱清單，`images` 是內容包內的標誌與標題背景圖路徑。圖片留空會使用內建圖樣；缺少或寫錯的項目會改用中性樣式並顯示提醒。可用的顏色名稱見 `source/content/theme-colors.ts`。

所有內容都在 `content/sengoku/`，也可以直接修改檔案。改完重新整理頁面就會生效，不需要重新建置。

| 檔案 | 內容 |
| --- | --- |
| `characters.json` | 武將能力、兵種和兵力 |
| `troop-types.json` | 兵種數值、相剋和特性 |
| `battle-settings.json` | 傷害公式的係數和行動次數 |
| `scenario.json` | 地圖、勢力起始配置、無名武將和勝敗條件 |
| `strategy-settings.json` | 行動點數、收入、經驗和敵軍進攻條件 |
| `adventure-settings.json` | 探索、熟悉度、許可證和個人戰的係數 |
| `items.json`、`personal-skills.json` | 道具和個人技能 |
| `dungeons.json`、`duel-enemies.json`、`discoveries.json` | 迷宮、迷宮敵人和探索發現 |
| `story-events.json`、`pictures.json` | 劇情事件和獎勵圖片 |
| `image-records.json` | 每張圖片的生成紀錄 |
| `music.json` | 各場景的音樂、循環接點和音量 |
| `sounds.json`、`sound-candidates.json` | 使用中的音效和候選版本，含打擊時間點、來源和授權 |
| `practice-battle.json` | 試玩合戰的雙方名單和敵方兵力 |
