# 探索、個人戰、迷宮、道具與熟悉度實作計畫

目標：在戰略層加入探索、2 座迷宮、個人戰、15 種道具、商店、作戰許可證、熟悉度和織田信長的完整劇情。

規格是 `docs/design/first-playable.md`。這份計畫寫出設計文件沒有寫死的決定，兩者不同時以這份為準。介面在 `source/contracts/adventure.ts`、`source/contracts/duel.ts` 和 `source/contracts/strategy.ts`。

| 工單 | 負責 | 只能修改 | 需要先完成 |
| --- | --- | --- | --- |
| 個人戰與迷宮規則 | Codex | `source/rules/duel/`、`source/rules/dungeon/`、`tests/rules/duel/`、`tests/rules/dungeon/`、`tools/simulate-dungeons.ts`、`package.json` 的一行指令 | 無 |
| 冒險內容與戰略規則擴充 | Codex | `source/content/`、`source/save/`、`source/rules/strategy/`、`tests/content/`、`tests/save/`、`tests/rules/strategy/`、`tools/simulate-campaign.ts` | 戰略層 |
| 冒險畫面 | agy | `source/game/`（`main.ts` 除外）、`public/styles/`、`tests/game/` | 戰略層 |

`source/contracts/`、`content/`、`tests/samples/` 和 `docs/` 只有 Claude 可以修改。

## 容易遺漏的情況

1. 迷宮中使用的傷藥，即使戰敗也要從背包扣除，而且不能用得比擁有的多。（規則）
2. 體力在各層之間保留。倒下的武將不會自動復活，休息只恢復仍站著的武將。（個人戰）
3. 裝上不可卸除的裝備後，不能卸除，也不能用另一件裝備換掉。（規則）
4. 加入裝備後能力超過 9 時以 9 計算，卸除後恢復原本的數值。（規則）
5. 武將被俘虜、所屬改變或仍有劇情時，存檔和讀檔後裝備、熟悉度和選項都不變。（規則、存檔）
6. 冒險內容檔案損壞時，戰略層仍可遊玩，只是不顯示探索、迷宮、道具和商店。（內容、畫面）

---

## 工單一：個人戰與迷宮規則（Codex）

- `source/rules/duel/duel-engine.ts` 匯出 `duelEngine: DuelEngine`
- `source/rules/dungeon/dungeon-engine.ts` 匯出 `createDungeonEngine(duelEngine: DuelEngine): DungeonEngine`

不修改傳入的物件，能經 JSON 轉換後繼續，相同種子和指令得到相同結果。不允許的指令丟出繁體中文 `Error`。數值來自 `content.adventure.settings`；`adventure` 是 `null` 時丟出說明清楚的 `Error`。

### 個人戰

- `nextActionAt` 最小且體力大於 0 的人行動，開始時等於 `wait`，每次行動後再加一次。相同時玩家優先，再依陣列順序。
- 傷害 = 攻擊 × 100 ÷（100 + 防禦 × `duelDefenseWeight`）× 技能倍率 × 亂數。四捨五入，最少 1，最多是剩餘體力。`strike-one` 和 `strike-all` 的倍率是 `power`，普通攻擊是 1。
- 每個目標各自判定落空和爆擊，做法與合戰相同。
- `defend`：下一次受到的傷害乘 `duelDefendShare`，用掉後或自己下次行動開始時解除。`protect-all`：全體存活隊友下一次受到的傷害乘技能的 `power`，用掉才解除。兩者同時存在時一起相乘並一起用掉。落空不會用掉。
- `heal-one`：恢復存活隊友最大體力 × `power`，可以選自己，不超過上限。體力全滿時不能選該目標。
- `strike-all` 和 `protect-all` 的 `targetId` 是 `null`，其他技能必須指定目標。
- 技能使用後 `cooldownLeft` 設為 `cooldown`，之後每次其他行動減 1。`skill` 是 `null` 時沒有技能指令。
- `use-item`：只有玩家可用，恢復存活隊友最大體力 × 道具的 `share`。數量減 1 並記入 `usedItems`。
- 玩家全倒是 `defeat`，敵人全倒是 `victory`。
- `chooseCommand` 供敵方和模擬使用：可擊倒目標時優先擊倒；全體技能的預期總傷害高於單體攻擊時使用；隊友體力低於一半且可治療時治療；否則用預期傷害最高的攻擊，目標選體力最低的，相同時依順序。玩家方的模擬在體力低於四成且有傷藥時使用傷藥。
- `estimateDamage` 傳回沒有爆擊時的範圍，並考慮目標目前的防禦狀態。非傷害指令傳回 `null`。全體技能傳回對單一目標的最小值和最大值範圍。

### 迷宮

- `startRun` 從第一層的 `choosing-room` 開始。內容不存在、沒有武將或超過 3 名時丟出錯誤。
- `enter-room`：`duel` 和 `boss` 房間建立個人戰，敵人依 `duelEnemies` 建立，待機 = `duelBaseWait` − 速 × `duelWaitPerSpeed`。同名敵人的 `fighterId` 要不同，名稱加上「甲、乙、丙」。
- 倒下的武將不參加之後的個人戰。
- `treasure` 立刻取得戰利品。`rest` 依 `healShare` 恢復最大體力的比例。兩者完成後進入 `floor-cleared`。
- 個人戰勝利後結算 `loot`，每一項各自判定機率。最後一層完成時直接以 `cleared` 結束。
- `floor-cleared` 時可以 `go-deeper` 或 `leave`。`choosing-room` 也可以 `leave`；個人戰中不行。
- 戰敗時 `result` 是 `defeated`，`loot` 清空，`usedItems` 保留。
- 個人戰結束時，把體力、`healingItems` 和 `usedItems` 寫回迷宮狀態。

`tools/simulate-dungeons.ts`，指令 `npm run simulate:dungeons`：讀取 `content/sengoku`，用固定種子模擬每座迷宮各 500 次，武將是等級 1、2、4、6 的織田信長、木下秀吉、前田利家，帶 1 個傷藥，優先走個人戰的路。輸出各等級的通關率、平均剩餘體力比例和平均行動次數。武將的數值依設計文件的「個人戰」計算：體力 = `duelBaseHealth` + 等級 × `duelHealthPerLevel`；攻擊 = `duelBaseAttack` + 等級 × `duelAttackPerLevel` + 攻擊能力 × `duelAttackPerAbility`；防禦 = `duelBaseDefense` + 等級 + 防。

必要測試：每個指令和每一種技能、冷卻、防禦與結界相乘、落空不消耗防禦、同時行動的順序、傷藥數量、「容易遺漏的情況」1 和 2、每種房間、中途離開、戰敗失去戰利品、相同種子重播相同、JSON 轉換後繼續、500 次隨機迷宮都能結束且體力不為負。

---

## 工單二：冒險內容與戰略規則擴充（Codex）

### 內容

多讀 `adventure-settings.json`、`items.json`、`personal-skills.json`、`duel-enemies.json`、`dungeons.json`、`discoveries.json` 和 `pictures.json`，放進 `GameContent.adventure`。沿用現有的檢查方式。

- `adventure-settings.json`、`items.json` 或 `personal-skills.json` 無法使用時，`adventure` 是 `null`，戰略層照常運作。
- 其他檔案無法讀取時視為空清單。單筆有錯時只略過那一筆，引用它的內容也一併略過並回報。
- 檢查所有引用：武將的技能、敵人的技能、迷宮的領國、敵人和道具、發現的迷宮和道具、許可證的兵種、事件的武將、道具、圖片、技能、選項。武將的技能不存在時保留武將並回報，個人戰中沒有技能。
- 機率和比例是 0 到 1，數量和價格是正整數或 `null`。迷宮至少 1 層，每層 1 到 3 個房間。同一領國最多一筆發現清單。
- `adventure` 是 `null` 時，只略過用到道具、圖片或技能的事件結果，事件其餘部分照常。

### 存檔

`StrategyState` 的新欄位都要檢查型別和引用。存檔格式版本改為 2；讀到版本 1 時補上預設值，不能直接拒絕。預設值和新局相同：空背包、沒有熟悉度和裝備、`background` 不受影響。

### 戰略規則

`createStrategyEngine` 的簽名不變。新欄位的起始值：熟悉度 0、`lastInteractionTurn` 0、沒有裝備、許可證啟用、空背包。無名武將的 `personalSkillId` 是空字串。

- `calculateAbilities`：原本的能力加上裝備，上限 9。合戰、戰力和個人戰都使用它；COST 使用原本的能力。
- `explore`：花 1 點行動並指派武將，領國必須是我方的。成功率 = `explorationBaseChance` + 探索 × `explorationChancePerAbility`，上限 1。成功時依序取得發現，用完後得到 `explorationExhaustedGold`；失敗得到 `explorationFailureGold`。發現迷宮時加入 `knownDungeonIds`。
- `enter-dungeon`：花 1 點行動，指派 1 到 3 名可用武將。迷宮必須已發現，而且所在領國是我方的。設定 `pendingDungeon` 並進入 `dungeon`。兵力是 0 但沒有在休息的武將也可以參加，因為個人戰與兵力無關。
- `createDungeonSetup`：依工單一的公式建立武將，`healingItems` 是背包中所有 `heal-in-duel` 道具。種子由 `randomState` 產生，不改變狀態。
- `finishDungeon`：只接受已結束、迷宮和武將相符的結果。扣除 `usedItems`，加入 `loot`，推進 `randomState`。使用量超過背包時拒絕。首次 `cleared` 時，參加的武將都升 1 級並記入 `clearedDungeonIds`。
- `interact`：花 1 點行動，每名武將每回合限一次。不算武將行動，已行動或休息中的武將也可以，俘虜不行。熟悉度增加 `interactionFamiliarity`。
- 合戰獲勝後，參戰的我方武將熟悉度增加 `victoryFamiliarity`。熟悉度上限是 `maximumFamiliarity`；到上限後不再增加，也不能互動。
- `use-item`、`equip`、`unequip`、`set-permit-enabled`、`buy-item` 不花行動，只能在 `player-actions` 使用。
  - `fill-troops`：目標是兵力未滿的我方武將。`raise-ability`：必須指定能力，能力上限 9，`abilityItemUses` 不能超過 `usesPerOfficer`。`raise-all-familiarity`：不指定武將。`heal-in-duel` 只能在個人戰使用。
  - 裝備放入對應的欄位，`equipment` 用單體欄位，`army-equipment` 和 `permit` 用特殊欄位。原有的裝備放回背包。許可證的兵種必須相符。
  - `army-bonus` 同一種加成只計算一次。
  - 價格是 `null` 的幣別不能購買。
- 武將成為俘虜或離開我方勢力時，保留身上的裝備。
- 作戰許可證在 `end-turn` 開始、敵方行動之前觸發。條件：武將可用、兵力超過 `permitMinimumTroops`、兵種相符、已啟用，而且有相鄰的敵方領國。目標是相鄰敵方勢力中戰力最高的一名可用武將。目標失去兵力 × `permitEnemyLossShare`，我方失去兵力 × `permitOwnLossShare`，都無條件捨去，我方得到 `permitExperience`。該武將標記為已行動。沒有目標時不觸發也不標記。
- 事件的新條件和結果依介面名稱實作。`offer-choice` 產生事件，畫面再用 `record-choice` 記錄；每個事件只能記錄一次，選項必須存在。`record-choice` 在任何未結束的階段都可以使用。
- 事件檢查的時機增加：互動後、合戰後、迷宮後、使用道具後、記錄選項後。
- 達到熟悉度門檻的事件，即使武將已行動或休息也會觸發。

`simulate:campaign` 的自動玩家加上：背包有可用的裝備就裝上，行動點用不完時探索或互動。維持 60 秒內完成。

必要測試：每個新指令的成功與每一種拒絕原因、「容易遺漏的情況」1、3、4、5、6、許可證的每個條件、事件的每種條件和結果、版本 1 存檔可讀取、內容引用檢查，以及原有測試全部通過。

---

## 工單三：冒險畫面（agy）

`GameServices` 增加 `dungeonEngine: DungeonEngine` 和 `duelEngine: DuelEngine`。測試用的假規則放在 `tests/game/support/`。

### 戰略畫面

- 選取我方領國時，可以「探索」，並顯示已發現的迷宮和「進入迷宮」。探索先選武將，並顯示各武將的成功率。
- 選取我方武將時，可以「互動」。顯示熟悉度、目前階段（25 相識、60 信賴、100 羈絆）、下一個門檻，以及目前裝備和個人技能。
- 上方增加靈石數量。下方增加「道具」「商店」「鑑賞」。
- `adventure` 是 `null` 時不顯示這些功能，其餘照常。

### 道具與商店

- 道具依類別用不同底色，同時標示類別文字：特殊紅、消耗藍、單體裝備綠、全體裝備金、作戰許可證紫。底色要淡，不影響閱讀。
- 顯示圖示、名稱、數量、說明。圖示讀不到時用名稱第一個字。
- 使用和裝備時先選武將，並顯示使用前後的數值差異。不可卸除的裝備要再次確認。
- 許可證可以啟用和停用，並說明目前能否觸發，以及不能觸發的原因。
- 商店列出價格和持有的金錢、靈石，買不起時說明還差多少。

### 迷宮與個人戰

- 迷宮畫面用迷宮的背景，顯示第幾層、可選的房間（用文字標示戰鬥、寶箱、休息、頭目）、隊伍體力和目前戰利品。
- 通過一層後選擇「繼續深入」或「帶著戰利品離開」，並提醒戰敗會失去戰利品。
- 個人戰左邊是玩家、右邊是敵人，顯示立繪、體力、防禦狀態、技能冷卻和接下來 6 次行動的順序。
- 指令有攻擊、個人技能、防禦、道具。目標上顯示預估傷害或恢復量。沿用合戰的傷害、落空和爆擊效果，以及敵方速度設定。
- 結束後顯示結果、戰利品和升級，再回到地圖。`finishDungeon` 只呼叫一次。

### 劇情與鑑賞

- 對話框支援背景圖、旁白、說話者立繪和選項。`speakerName` 是空字串時是旁白。`characterId` 是空字串但有 `speakerName` 時，只顯示名字。
- 選擇後立即呼叫 `record-choice`，再顯示該選項的對話。有選項時不能略過選項本身。
- 取得圖片時全畫面顯示一次，附上名稱和說明。
- 鑑賞畫面列出所有圖片，沒解鎖的顯示剪影和「尚未解鎖」，不顯示名稱。鑑賞已改為跨存檔共用的圖鑑，見 `docs/plans/gallery.md`。
- 同一步驟有多個事件時依順序顯示：對話、選項、圖片、獎勵。

### 品質

與戰略畫面的品質要求相同。必要測試：熟悉度階段、能力差異文字、道具類別、許可證狀態說明、商店差額、房間標示、個人戰事件文字、劇情佇列的順序與選項、`finishDungeon` 只呼叫一次、「容易遺漏的情況」6。
