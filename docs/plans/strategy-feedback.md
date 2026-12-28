# 試玩回饋第一階段：緊急防守、尋才、養兵負擔

目標：玩家出征後不會因為沒有人防守而立刻結束，並能在自己的領國找到新武將。

介面在 `source/contracts/strategy.ts`。這份計畫與 `docs/design/first-playable.md` 不同時，以這份為準。

| 工單 | 負責 | 只能修改 |
| --- | --- | --- |
| 戰略規則、內容檢查與存檔 | Codex | `source/content/`、`source/save/`、`source/rules/strategy/`、`tools/editor/`、`tools/simulate-campaign.ts`、`tests/content/`、`tests/save/`、`tests/rules/`、`tests/tools/` |
| 戰略畫面與編輯器欄位 | agy | `source/game/`（`main.ts` 除外）、`source/editor/`、`public/styles/`、`tests/game/`、`tests/editor/` |

`source/contracts/`、`content/`、`tests/samples/` 和 `docs/` 只有 Claude 可以修改。兩張工單可以同時進行，介面已經定好。

## 規則

### 緊急防守

- `listDefenderChoices` 傳回在役、兵力大於 0、`availableFromTurn` 不晚於本回合的武將。本回合已行動的是 `isTired: true`，其餘是 `false`。沒有行動的排在前面。
- `choose-defenders` 接受這份清單中的武將，包括疲勞的武將。進攻和其他指令仍然只接受 `listAvailableOfficerIds`。
- 疲勞的武將參加防守後，不論勝負，`availableFromTurn` 至少是目前回合加 2，也就是下回合休息。同一回合不能再防守第二次。
- 沒有行動過的武將防守後與現在相同。
- 合戰結算時要分辨誰是疲勞出戰。防守方的 `hasActed` 在結算前不能先被改掉。
- 敵方挑選進攻目標時，玩家的戰力要把疲勞的武將算進去。
- 玩家在敵方回合失去一個領國，但仍有其他領國時，其餘勢力本回合不再行動。因此每回合最多失去一個領國。
- 失去所有領國才結束遊戲，這條規則不變。新增測試：失去開局領國但仍有其他領國時，遊戲繼續，收入、探索和進攻都正常。

### 在野武將

- `scenario.talentPools.settled` 是固定在一個領國的人才，`roamingCharacterIds` 是四處移動的人才。
- 開局時兩者的 `status` 都是 `free`，`factionId` 和 `originalFactionId` 是空字串。固定人才的 `locationProvinceId` 是所在領國，`isRoaming` 是 `false`。流動人才的 `isRoaming` 是 `true`，開局位置由種子隨機決定。
- 不在任何勢力和人才庫的武將維持 `absent`，例如由劇情加入的明智光秀。所有非 `free` 的武將，`locationProvinceId` 是空字串，`isRoaming` 是 `false`。
- 每次進入新回合時，每名流動人才以 `roamingMoveChance` 的機率移到隨機的相鄰領國，不受所屬勢力影響。
- `countTalents` 傳回目前在該領國的固定和流動人才數量。

### 尋才

- `search-talent` 花 1 點行動，不花金錢，指派一名可用武將，領國必須是我方的。執行的武將標記為已行動。
- 該領國沒有任何人才時拒絕，原因是「這裡目前沒有在野人才。」
- 登用機率 = `talentBaseChance` + 交涉 × `talentChancePerNegotiation`，上限 1。
- 先判定固定人才：有固定人才時判定一次，成功就從中隨機登用一人。沒有固定人才或判定失敗時，再對目前在該領國的流動人才判定一次。兩次都沒有成功時產生 `talent-not-recruited`。每次最多登用一人。
- 登用後：`status` 變成 `serving`，所屬是我方，兵力是上限 × `recruitTroopShare`（無條件捨去），本回合視為已行動，產生 `talent-recruited`。不另外產生 `officer-joined`。登用後檢查劇情。
- 劇情的 `character-joins` 遇到 `free` 的武將時也要正常加入。

### 養兵負擔

- 移除登用和勸誘的負擔上限，超過國力也可以加入。
- `excessCost` = 總負擔超過國力的數值，沒有超過時是 0。
- `incomeShare` = 1 − `excessCost` × `incomeLossPerExcessCost`，最低是 `minimumIncomeShare`。避免浮點誤差影響收入。
- 收入 = 國力 × `goldPerPower` × `incomeShare`，再加上道具加成，無條件捨去。敵方不受影響。

### 內容檢查

- `talentPools` 的欄位都必須存在，清單可以是空的。
- 領國或武將不存在、同一領國重複、武將重複或已屬於某個勢力時，略過該筆並回報，其餘照常。
- 三個機率和兩個比例都是 0 到 1。
- 編輯器的刪除保護要包含人才庫引用的武將。

### 存檔

- 存檔格式版本改為 3。版本 1 和 2 都要能讀取。
- 舊存檔的武將補上 `locationProvinceId: ''` 和 `isRoaming: false`。內容包中有、存檔中沒有的武將也要補進去，狀態與新局相同，流動人才的位置由存檔的 `randomState` 決定。
- 檢查新欄位：`free` 的武將必須有存在的領國，也不能有所屬；其他狀態的領國必須是空字串。

### 模擬

`simulate:campaign` 的自動玩家要會尋才，並在防守時使用疲勞的武將。輸出增加平均登用人數，以及第 10 回合前失敗的比例。維持 60 秒內完成。

### 必要測試

每一條規則的成功與拒絕、疲勞武將防守勝利和失敗、同一回合遭到兩次進攻、兩個人才庫的判定順序、流動人才移動、相同種子結果相同、三種存檔版本，以及原有測試全部通過。

### 調整後的數值

人才變多後玩家明顯變強，勝率一度到 96%。敵方 `enemyAttackStrengthShare` 由 0.25 改為 0.9，`enemyFirstAttackTurn` 由 5 改為 8，自動玩家改成收入比例高於 0.8 才繼續尋才。200 局的結果是勝率 57%、失去所有領國 6.5%、超過回合限制 36.5%、第 10 回合前失敗 2.5%。

## 畫面

### 防守

- 選擇防守武將時使用 `listDefenderChoices`。疲勞的武將用文字標籤標示「疲勞」，並說明「參加防守後，下回合必須休息」。
- 只有疲勞武將可用時也能防守。

### 尋才

- 選取我方領國時顯示「尋才」區塊，位置在探索旁邊。顯示固定人才還有幾名、目前有幾名流動人才，但不顯示名字。
- 選擇執行的武將時顯示各自的登用機率，確認後執行。沒有人才時停用，並說明原因。
- 登用成功時顯示武將的立繪、名字、兵種和能力，並說明是固定還是流動人才。圖片讀不到時沿用現有的替代文字。
- 事件紀錄要有成功和失敗的文字，不能出現內部代號。

### 養兵負擔

- 所有畫面和編輯器的「總 COST」和「COST」（包含 `render-captive-detail.ts`）都改成「養兵負擔」。上方顯示「養兵負擔 31／國力 35」，滑鼠移上去或取得焦點時說明用途：「武將越多、越強，負擔越高。超過國力時，每超過 1 點，收入就減少 5%。建設和佔領可以提高國力。」百分比要從設定讀取。
- 超過時顯示目前收入減少的比例。勸誘俘虜時顯示加入後的負擔和收入變化，不再阻擋。

### 武將清單

- 我方武將可能超過 20 名。清單要能依「可行動」「兵種」「戰力」排序，並能只看可行動的武將。選擇出戰和執行武將的清單也要能捲動。
- 1280×720 時不能擠壓地圖或擋住按鈕。

### 編輯器

- 戰略設定的欄位換成新的五個欄位，移除 `exceededCostIncomeShare`。
- 武將面板顯示該武將屬於哪個人才庫。這一版只顯示，不提供編輯。

必要測試：疲勞標籤、尋才的機率文字與停用原因、事件文字、負擔說明從設定讀取、排序和篩選、原有測試全部通過。
