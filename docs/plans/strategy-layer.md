# 戰略層實作計畫

目標：從開局玩到統一或失敗，包含地圖、行動點數、經濟、俘虜、敵方行動、事件和存檔。

規格是 `docs/design/first-playable.md` 的「玩法設計」。這份計畫寫出設計文件沒有寫死的決定，兩者不同時以這份為準。介面在 `source/contracts/strategy.ts` 和 `source/contracts/save.ts`。

這一階段不做：探索、迷宮、道具、商店、許可證、互動和熟悉度。畫面不放不能使用的按鈕。

## 三張工單可同時進行

| 工單 | 負責 | 只能修改 |
| --- | --- | --- |
| 內容與存檔 | Codex | `source/content/`、`source/save/`、`tests/content/`、`tests/save/` |
| 戰略規則 | Codex | `source/rules/strategy/`、`tests/rules/strategy/`、`tools/simulate-campaign.ts`、`package.json` 的一行指令 |
| 戰略畫面 | agy | `source/game/`（`main.ts` 除外）、`public/styles/`、`tests/game/` |

`source/contracts/`、`content/`、`tests/samples/` 和 `docs/` 只有 Claude 可以修改。

## 容易遺漏的情況

每一項都要有測試，由負責的工單撰寫。

1. 玩家結束回合後，第一個敵方勢力攻來。玩家打完防守戰，第二個敵方勢力仍要行動，回合才結束。（規則）
2. 玩家沒有可防守的武將時，領國直接失守，不會卡在選擇武將。（規則）
3. 最後一個領國失守、統一完成或最後一回合（`finalTurn`）結束時立即分出結果，之後任何指令都被拒絕。（規則）
4. 存檔寫到一半失敗、內容被竄改或版本不符時，舊存檔仍可讀取，並說明原因。（存檔）
5. 戰略內容檔案損壞時，練習合戰仍能遊玩。（內容、畫面）
6. 玩家是防守方時，合戰畫面仍把玩家放在左邊，並且不能撤退。（畫面）

---

## 工單一：內容與存檔（Codex）

### 內容

擴充 `loadContent`，多讀 `strategy-settings.json`、`scenario.json` 和 `story-events.json`，放進 `GameContent.campaign`。

- 任一必要檔案（`strategy-settings.json`、`scenario.json`）無法使用時，`campaign` 是 `null`，其他內容照常載入，問題清單說明原因。
- `story-events.json` 無法讀取時，事件視為空陣列。單筆事件有錯時只略過那一筆。
- 沿用現有的欄位檢查方式和繁體中文訊息，指出檔案、哪一筆和哪個欄位。
- `mapImage` 和 `portrait` 用相同的路徑規則。

數值範圍：

- 整數且大於 0：`actionPointsPerTurn`、`finalTurn`、`goldPerPower`、`costAbilityDivisor`、`costTroopDivisor`、`replenishTroopsPerPurchase`、`constructionAbilityDivisor`、`experiencePerLevel`、`maximumLevel`、`enemyFirstAttackTurn`
- 0 到 1：`exceededCostIncomeShare`、`recruitTroopShare`、`captureChance`
- 大於 0 的數字：`enemyAttackStrengthShare`
- 其他是 0 以上的整數
- 地圖座標是 0 到 100

情境檢查，不符合時 `campaign` 是 `null`：

- 領國代號不重複，至少 2 個；鄰接的領國必須存在、不能是自己，而且必須互相鄰接。
- 所有領國必須彼此連通。
- 每個領國剛好屬於一個起始勢力；起始勢力必須存在於 `factions.json` 且不重複；玩家勢力必須在起始勢力中。
- 武將不能同時屬於兩個起始勢力。

以下只略過該筆並回報：

- 起始勢力引用了不存在的武將。
- 無名武將的兵種不存在、所屬不是起始勢力、代號與武將或其他無名武將重複。
- 事件引用不存在的領國、武將或事件。對話的 `characterId` 可以是空字串，代表旁白。

### 存檔

`source/save/save-store.ts` 匯出 `createSaveStore(storage: SaveStorage, readTime: () => string): SaveStore`。

- 欄位是 `automatic` 和 `manual-1` 到 `manual-10`，`listSlots` 固定依此順序傳回 11 筆。
- 存檔文字包含格式版本 1、內容包代號與格式版本、儲存時間、備註和完整 `StrategyState`，並附上內容的檢查碼，用來發現損壞。檢查碼自己寫，使用 32 位元 FNV-1a 即可，不是安全用途。
- `save` 的步驟：寫入暫存名稱、讀回並比對、把目前的存檔複製到備份名稱、寫入正式名稱、移除暫存。任何一步丟出錯誤時傳回原因，正式存檔和備份至少有一份可讀。
- `load` 先讀正式存檔，不能使用時改讀備份並回報 `isBackup: true`。兩份都不能用時說明正式存檔的問題。
- 讀取時檢查：JSON、檢查碼、格式版本、內容包代號與版本、`StrategyState` 每個欄位的型別，以及引用的領國、勢力、兵種是否仍存在於內容包。
- `campaign` 是 `null` 時，`save`、`load` 和 `importText` 都傳回說明，不丟出錯誤。
- 備註去除頭尾空白，最多 60 字。`exportText` 傳回可直接給 `importText` 使用的文字。匯入也走 `save` 的安全步驟，並保留原本的時間和備註。
- 不可直接使用 `localStorage`，一律透過 `SaveStorage`。

必要測試：所有內容檢查、合法情境可載入、`campaign` 為 `null` 時其他內容仍在、存讀後狀態完全相同、寫入各步驟失敗、正式檔損壞改讀備份、竄改一個數字會被發現、內容包不同時被拒絕、匯出再匯入。

---

## 工單二：戰略規則（Codex）

`source/rules/strategy/strategy-engine.ts` 匯出 `createStrategyEngine(battleEngine: BattleEngine): StrategyEngine`。每個檔案一個責任，例如經濟、出戰、敵方行動、俘虜、事件和升級。

測試使用 `tests/samples/content/` 的內容，自行組成 `GameContent`，不要等工單一。

### 基本

- 不修改傳入的物件。狀態能經 JSON 轉換後繼續使用，相同種子和指令得到相同結果。亂數只用 `source/rules/shared/random.ts`。
- `checkCommand` 用繁體中文說明不能執行的原因，畫面會直接顯示。`applyCommand` 遇到不允許的指令時丟出相同文字的 `Error`。
- `campaign` 是 `null` 時，`createCampaign` 丟出說明清楚的 `Error`。

### 開局

- 起始勢力的武將是 `serving`。沒有列入任何起始勢力的武將是 `absent`，`factionId` 是空字串。
- 武將的 `originalFactionId` 取自起始勢力；`absent` 的武將是空字串。能力、策略能力、成長能力和兵力上限取自角色資料，無名武將的策略能力都是 0、成長能力是空陣列。
- 起始兵力等於上限，等級 1，經驗 0，`availableFromTurn` 是 1。
- 第 1 回合不發收入。觸發符合條件的事件後，進入 `player-actions`。

### 可用的武將

`listAvailableOfficerIds` 傳回屬於該勢力、`serving`、兵力大於 0、`availableFromTurn` 不晚於目前回合，且 `hasActed` 是 `false` 的武將。敵方武將不使用 `hasActed`，永遠是 `false`。

### 玩家行動

`attack`、`construct`、`persuade` 各花 1 點行動，並把指派的武將設為 `hasActed`。`replenish` 不花行動，已行動或休息中的武將也能補兵。

- `attack`：目標是與我方任一領國相鄰的敵方領國，指派 1 到 4 名可用武將，不可重複。
  - 防守方派出戰力最高的最多 4 名可用武將。沒有可用武將時直接佔領，仍算出戰但不算勝利經驗。
  - 有守軍時設定 `pendingBattle`，進入 `battle`。
- `construct`：花 `constructionGold`，國力增加 `constructionBasePower` + 建設能力 ÷ `constructionAbilityDivisor`（無條件捨去）。
- `persuade`：花費是 `persuasionGold` − 交涉 × `persuasionDiscountPerNegotiation`，最少 0。目標必須是我方俘虜。目前總 COST 已超過國力，或加入後會超過國力時不能勸誘。加入後兵力是上限 × `recruitTroopShare`（無條件捨去），當回合視為已行動。
- `replenish`：`troops` 必須是正整數，不能超過缺額。花費是兵數 ÷ `replenishTroopsPerPurchase`（無條件進位）× `replenishGoldPerPurchase`。
- `end-turn`：進入敵方行動。

COST = 四項能力總和 ÷ `costAbilityDivisor`（無條件進位）+ 兵力上限 ÷ `costTroopDivisor`（無條件捨去）。總 COST 只計算 `serving` 的武將，包括休息中的。只有玩家勢力受 COST 影響。

`strength` 是該勢力目前可用武將中，戰力最高的最多 4 名的合計。單一武將的戰力 = 兵力 ×（加成後的攻 + 加成後的防），加成算法與合戰相同。

### 合戰

- `playerSide` 說明玩家是進攻方或防守方。
- `suggestPlacements` 依兵種排陣：`attackReach` 為 `front` 的放前排，其他放後排；一排滿了就放另一排。
- `createBattleSetup` 使用玩家的布陣，另一方用 `suggestPlacements`。玩家布陣的武將必須與 `pendingBattle` 完全一致。部隊的 `unitId` 和 `characterId` 都使用 `officerId`，種子由 `randomState` 產生，但不改變狀態；重新整理後再開戰會得到相同的種子。
- `finishBattle` 只接受已結束且部隊名單相符的合戰。它推進 `randomState`、寫回兵力、處理下列結果並清除 `pendingBattle`。

合戰後：

- 出戰的我方武將得到 `sortieExperience`，獲勝方再得到 `victoryExperience`。只有玩家勢力的武將獲得經驗。
- 玩家出戰的武將都設為 `hasActed`，防守也一樣。
- 兵力為 0 的 `serving` 武將：`availableFromTurn` = 目前回合 + 1 + `restTurns`。
- 被擊潰的敵方具名武將，在玩家獲勝後有 `captureChance` 的機率成為俘虜：`status` 是 `captive`，`factionId` 是玩家勢力。沒被俘虜的 `availableFromTurn` = 目前回合 + `returnDelayTurns`。無名武將只依一般規則休息。
- 進攻方獲勝時佔領領國，雙方國力各加減 `powerPerProvince`，國力最少 0。
- 敵方休息結束時兵力仍可能是 0，由敵方行動補滿。玩家武將休息結束後不會自動補兵。

等級：每累積 `experiencePerLevel` 升 1 級，保留多餘經驗，直到 `maximumLevel`，滿級後經驗固定為 0。每級兵力上限 + `troopLimitPerLevel`，目前兵力不變。升到雙數等級時，依 `growthAbilities` 輪流提升一項能力 1 點；已經是 9 就換下一項，全部是 9 時 `ability` 為 `null`。

勢力滅亡：失去最後一個領國時 `isDefeated`。玩家消滅它時，剩下的具名武將都成為俘虜；敵方消滅它時，具名武將加入勝方。無名武將從 `officers` 移除。

### 敵方行動

本節和「只有玩家勢力的武將獲得經驗」已由 [敵方勢力成長](enemy-growth.md) 取代；進攻目標的選法和防守流程不變。

`end-turn` 後，未滅亡的敵方勢力依情境順序各做一件事。`waitingEnemyFactionIds` 記錄還沒行動的勢力。

1. 目前回合不早於 `enemyFirstAttackTurn`，且自己的 `strength` 大於 0 時，找出相鄰的其他勢力領國。目標勢力的 `strength` 低於自己的 `enemyAttackStrengthShare` 倍時可以進攻。選 `strength` 最低的，相同時選情境中較前面的領國。
2. 否則，有任何未滅亡勢力的 `serving` 武將兵力未滿，就全部補滿，包括休息中的。不花金錢。
3. 否則國力增加 `enemyConstructionPower`。

進攻時派出戰力最高的最多 4 名可用武將。

- 攻擊玩家：玩家有可用武將時進入 `choosing-defenders`，`defenderIds` 先是空的。`choose-defenders` 指派 1 到 4 名後進入 `battle`；空陣列代表放棄，領國直接失守。玩家沒有可用武將時直接失守並繼續。
- 攻擊其他敵方勢力：雙方都用 `chooseCommand` 自動打完，`isAutomatic` 是 `true`。

防守戰結束後繼續處理剩下的敵方勢力，同一個 `StrategyStep` 傳回後續所有事件。

### 新回合

全部敵方行動完後：目前是 `finalTurn` 時以 `time-limit` 戰敗。否則回合 +1、行動點補滿、玩家武將的 `hasActed` 清除、敵方到期武將產生 `officer-returned`、發收入，再觸發事件。

收入 = 國力 × `goldPerPower`。總 COST 超過國力時乘上 `exceededCostIncomeShare`（無條件捨去）。

### 事件

- 新回合開始時，以及玩家佔領領國後，依內容順序檢查。所有條件都符合且尚未完成的事件觸發一次，記入 `finishedEventIds`。一個事件完成後可讓後面的事件在同一次檢查中觸發。
- `character-joins` 只對 `absent` 的武將有效：加入玩家勢力、兵力全滿、當回合可以行動。其他情況略過該結果，不影響其餘結果。
- 遊戲已結束時不觸發事件。

### 模擬

`tools/simulate-campaign.ts`，指令 `npm run simulate:campaign`，讀取 `content/sengoku`，用固定種子玩 200 局並輸出勝率、平均結束回合、各失敗原因的比例和耗時。必須在 60 秒內完成。

自動玩家每回合：先為所有武將補兵（錢夠時）；有可勸誘的俘虜就勸誘；找出守軍最弱的可攻領國，我方 `strength` 達到對方 1 倍以上就用全部可用武將進攻；否則錢夠就建設；沒有可做的事就結束回合。被攻擊時派出全部可用武將。合戰雙方都用 `chooseCommand`。

必要測試：每個指令的成功與每一種拒絕原因、「容易遺漏的情況」1 到 3、COST 與收入、俘虜與返回、升級與滿級、勢力滅亡的兩種情況、敵方三種行動、事件連鎖且不重複、結束合戰時名單不符被拒絕、相同種子重播相同、JSON 轉換後繼續、100 局隨機指令不出錯且兵力、金錢和國力都不為負。

---

## 工單三：戰略畫面（agy）

### 對外介面

```ts
export type GameServices = {
  battleEngine: BattleEngine;
  strategyEngine: StrategyEngine;
  saveStore: SaveStore;
  loadContent: () => Promise<ContentLoadResult>;
  createSeed: () => number;
  contentAddress: string;
};
```

`startGame` 的簽名不變。測試用的假戰略規則和假存檔放在 `tests/game/support/`，用 `tests/samples/content/` 的內容。`main.ts` 由 Claude 在整合時接上，所以你的分支只有 `main.ts` 的型別檢查可以暫時不通過；其餘都必須通過，並在交接說明。

### 流程

1. **標題畫面**：「繼續遊戲」（有自動存檔才可按）、「開始新局」、「讀取存檔」、「練習合戰」。`campaign` 是 `null` 時，只有「練習合戰」可用，並說明原因。練習合戰沿用現有流程，並可回到標題。
2. **新局**：先顯示情境名稱和介紹，再進入戰略畫面。
3. **戰略畫面**：主要操作都在同一頁。
4. **出戰**：選武將、布陣、合戰、結果，再回到戰略畫面。
5. **結局**：顯示統一或失敗、原因、回合數，可回到標題。

### 戰略畫面

- 上方：回合 / 最後回合、剩餘行動點、金錢、國力、總 COST、預計收入。COST 超過國力時用文字警告收入減半。
- 中間：地圖。背景是 `mapImage`，讀不到時用和紙底色。領國依 `mapPosition` 的百分比放置，用按鈕顯示名稱和勢力，並用線連接相鄰領國。可進攻的領國除了顏色還要有文字標示。
- 左側：我方武將。顯示立繪、姓名、兵種、等級、經驗、兵力 / 上限，以及「可行動」「已行動」「第 N 回合恢復」。另一個分頁顯示俘虜。
- 右側：選取的領國或武將的詳細資料，以及可用的行動。領國顯示所屬、說明、勢力戰力；武將顯示全部能力和 COST。
- 下方：最近的事件紀錄，以及「存檔」「讀檔」「結束回合」。
- 每個行動先顯示花費和效果，再讓玩家確認。不能執行時顯示 `checkCommand` 的原因。
- 進攻：選擇 1 到 4 名武將，並顯示我方所選武將和敵方的戰力比較。
- 補兵：可補 100、補滿，或輸入數量，並即時顯示花費。另有「全部補滿」，錢不夠時依名單順序補到用完為止。
- 還有行動點時，結束回合前先確認。
- 事件中的對話用對話框逐句顯示，有立繪和說話者。`characterId` 是空字串時只顯示文字。可用 Enter、空白鍵或點擊前進，並可略過整段。
- 敵方行動的結果在回合開始時用一個摘要視窗列出，讓玩家知道發生什麼事。
- 被攻擊時先說明誰攻擊哪裡、雙方戰力，再選擇防守武將或放棄領國；放棄要再確認一次。

### 合戰畫面的調整

- 合戰場次要能指定 `playerSide`。玩家永遠顯示在左邊，敵方在右邊，「我方」和「敵方」的文字依此判斷。敵方行動由 `chooseCommand` 決定。
- 玩家是防守方時不顯示撤退。勝負文字以玩家的角度說明，不可寫死進攻方是我方。
- 布陣畫面用 `suggestPlacements` 的結果當預設，玩家可調整自己的部隊。
- 戰略合戰的結果只有「返回地圖」，沒有「再戰一場」。返回時呼叫 `finishBattle` 剛好一次。
- 無名武將沒有角色資料，立繪用姓名第一個字代替。

### 存檔

- 進入每個新回合的玩家行動階段時自動存檔。失敗時顯示原因，遊戲繼續。
- 讀檔和存檔用同一個對話框，列出自動存檔和 10 個欄位的回合、領國數、時間和備註。覆蓋和讀檔前都要確認。損壞的欄位顯示原因。
- 只有 `player-actions` 階段可以存檔。
- 可匯出成 `.json` 檔案，也可選擇檔案匯入到指定欄位。

### 品質

沿用現有畫面的風格、文字安全、鍵盤操作、焦點和減少動態效果的規則。1280×720 和 1920×1080 的整頁都不需要捲動；武將清單和事件紀錄可在自己的區域內捲動。對話框開啟時焦點留在裡面，Esc 可以關閉，關閉後焦點回到原來的按鈕。

任何規則錯誤都顯示說明並保留目前狀態，不可讓畫面空白。

`start-game.ts` 不可繼續變大。把標題、戰略、出戰和存檔流程分成各自的檔案。

必要測試：頂部資訊與警告文字、武將狀態文字、每種事件的文字、進攻與補兵的花費、全部補滿的分配、存檔欄位文字、對話前進與略過、「容易遺漏的情況」5 和 6、防守方視角的勝負文字、`finishBattle` 只呼叫一次、連點只送出一次指令。

---

## 整合（Claude）

- 審查並合併三個分支，在 `main.ts` 接上真正的規則和瀏覽器存檔。
- 依 `simulate:campaign` 調整情境，讓自動玩家的勝率在 40% 到 70% 之間。
- 在瀏覽器從開局玩到結束，並測試存檔、讀檔和重新整理。
