# 試玩回饋第三階段：統御、勢力武將、偵查、行動點成長

目標：兵力由武將的統御決定；難度主要由各勢力的武將陣容決定，不再有佔位武將；玩家可以花行動點和金錢偵查其他領國；行動點隨國力增加。

介面在 `source/contracts/`。這份計畫與較早的文件不同時，以這份為準。

| 工單 | 負責 | 只能修改 |
| --- | --- | --- |
| 規則、內容檢查與存檔 | Codex | `source/content/`、`source/save/`、`source/rules/`、`tools/`、`tests/content/`、`tests/save/`、`tests/rules/`、`tests/tools/` |
| 畫面與編輯器欄位 | agy | `source/game/`（`main.ts` 除外）、`source/editor/`、`public/styles/`、`tests/game/`、`tests/editor/` |

`source/contracts/`、`content/`、`tests/samples/` 和 `docs/` 只有 Claude 可以修改。兩張工單可以同時進行，介面已經定好。

## 規則

### 統御

- `Character.leadership` 是 1 到 10 的整數，取代 `startingTroopLimit`。
- `calculateTroopLimit(leadership, level, content)` = `baseTroopLimit` + `leadership` × `troopLimitPerLeadership` + （`level` − 1）× `troopLimitPerLevel`。
- 開局時具名武將的 `troopLimit` 由這個公式算出。之後升級和劇情照舊直接加在 `troopLimit` 上。
- `AnonymousOfficer.troopLimit` 不變。功能保留給其他內容包，但戰國內容不再使用，`anonymousOfficers` 是空清單。

### 敵軍兵力加成

- `enemyTroopBonusShare` 的規則不變。主要的難度來自陣容，這個設定只做微調。

### 行動點

- `calculateActionPoints(power, content)` 的 `points` = `baseActionPoints` + 國力 ÷ `powerPerActionPoint`（無條件捨去），最多 `maximumActionPoints`。
- `nextPower` 是下一次增加行動點需要的國力，已達上限時是 `null`。
- 開局和每回合開始時，依我方當時的國力給行動點。回合中國力改變不影響當回合。沒用完的不保留。

### 偵查

- `scout` 花 1 點行動和 `scoutingGold` 金錢，不需要指派武將。一定成功，效果到第 `turn + scoutingTurns - 1` 回合結束，產生 `province-scouted`。
- 目標必須是其他勢力的領國，不必相鄰。以下情況拒絕並說明：不是玩家行動階段、領國不存在、我方領國、情報仍然有效、行動點不足、金錢不足。
- `inspectProvince` 在領國屬於其他勢力而且情報有效時傳回情報，否則傳回 `null`：
  - `power`、`strength`：該領國所屬勢力的國力和戰力，與 `summarizeFaction` 相同。
  - `officers`：該勢力全部在役武將，依兵力由高到低。`isReady` 表示目前能參加防守，判斷方式與防守時相同。守軍由整個勢力派出，所以不分領國。
  - `talentIds`：目前在這個領國的在野武將，包含固定和四處移動的。
- 情報是即時的：有效期間內敵情改變，看到的內容也跟著改變。
- 過期的情報在回合開始時移除。領國被我方佔領時也移除。
- 敵方不會偵查。

### 內容檢查

- `leadership` 是 1 到 10 的整數。`baseActionPoints`、`powerPerActionPoint`、`maximumActionPoints`、`scoutingTurns`、`baseTroopLimit` 是正整數，`scoutingGold`、`troopLimitPerLeadership` 是 0 以上的整數。
- `maximumActionPoints` 不能小於 `baseActionPoints`。

### 存檔

- 存檔格式版本改為 6。版本 1 到 5 都要能讀取。
- 舊存檔沒有 `scoutedProvinces`，補成空清單。
- 舊存檔中的具名武將，不在我方服役的（敵方、俘虜、在野）改用 `calculateTroopLimit` 的上限。在我方服役的，取原本上限和公式結果中較高的，避免玩家已有的武將變弱。取代目前第 5 版的 `removeOldEnemyLimits`。
- 兵力不變，但俘虜、在野武將和我方武將的兵力不能超過新的上限。
- 舊存檔裡的佔位武將保留到該局結束，仍可正常出戰、存檔和讀檔。新開的局不會有佔位武將。
- `scoutedProvinces` 的領國必須存在且不重複。

### 模擬

- `simulate:campaign` 的自動玩家只能用偵查到的戰力決定要不要進攻，沒有情報時先偵查可進攻的領國。輸出增加平均偵查次數和結束時的平均行動點。維持 60 秒內完成。
- 不要修改 `content/`。勝率超出 40% 到 70% 時，在工單寫出建議。

### 必要測試

統御公式與等級、敵軍加成在登用後消失、行動點的每個級距與上限、回合中國力改變不影響行動點、偵查的每一種拒絕原因、情報到期與佔領後移除、敵情改變後情報跟著改變、六種存檔版本、含佔位武將的第 5 版存檔可以繼續玩到結束，以及原有測試全部通過。

## 畫面

### 統御與兵力

- 武將的能力列表增加「統御」，包含我方武將、俘虜、在野情報和標題畫面會列出能力的地方。
- 兵力上限旁說明來源，例如「統御 8，等級 1」。

### 行動點

- 頂部顯示剩餘行動點，並說明下回合的點數和「國力 50 時增加為 5 點」。已達上限時顯示「已達上限」。回合中國力改變不影響當回合，所以不顯示總數，避免誤導。
- 標題畫面的規則說明改用新設定，不能寫死 4 點。

### 偵查

- 選取其他勢力的領國時顯示「偵查」：花費、剩餘行動點與金錢、有效回合數。確認後執行。不能偵查時停用並說明原因。
- 沒有情報時，該勢力的戰力和國力顯示「尚未偵查」，包括領國詳細資料和進攻面板的戰力比較。進攻仍可執行，並提醒「尚未偵查，敵方戰力不明」。
- 有情報時顯示：情報有效到第幾回合、國力、戰力、敵將名單（名稱、兵種、等級、兵力、能否出戰）和在野武將名單。在野武將為空時顯示「目前沒有在野武將」。
- 同一個勢力只要有一個領國的情報有效，該勢力的戰力和國力就都顯示。
- 地圖上標示目前有情報的領國，不能只靠顏色區分。
- 偵查結果要有繁體中文紀錄，不能出現內部代號。
- 敵將名單最多約 7 人，1280×720 時不能擠壓或擋住進攻按鈕。

### 編輯器

- 武將面板以「統御」取代「起始兵力」，並顯示換算後的等級 1 兵力上限。
- 數值面板增加新的設定欄位，移除舊的每回合行動點欄位。

必要測試：沒有情報時畫面不出現敵方戰力數字、有情報時的內容、偵查停用原因、行動點說明的兩種情況、編輯器的統御欄位，以及原有測試全部通過。

## 平衡結果

每種設定模擬 200 局，雙方每場最多 4 名武將。採用敵軍兵力加成 0.3、偵查費用 30 金：勝率 56%，平均第 22 回合結束。費用 50 金時勝率 47.5%。加成 0.25、費用 30 金時勝率 74%。加成 0 時勝率 90.5%。

每場上陣人數改變後要重新模擬。
