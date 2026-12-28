# 合戰檢查點實作計畫

**目標**：在瀏覽器玩一場完整的 4 對 4 合戰，包含布陣、兵種相剋、特性冷卻和敵方行動。

**架構**：規則是純函式，輸入狀態和指令，輸出新狀態和事件。畫面只透過 `source/contracts/battle.ts` 的 `BattleEngine` 使用規則。內容包先逐筆檢查，再交給兩者使用。

**技術**：TypeScript、Node.js 26 內建測試、瀏覽器內建功能。沒有執行期套件。

**規格**：`docs/design/first-playable.md` 的「合戰」「補充規則」「故障隔離」。

## 共同限制

- `AGENTS.md` 的規則適用於所有任務。
- 整合分支是 `feature/battle-foundation`，各任務從它建立自己的分支。
- 測試檔放在 `tests/`，路徑對應 `source/`。

## 容易遺漏的情況

1. 前排部隊被擊潰，下一支部隊必須立刻能攻擊它正後方的後排部隊。
2. 保護者先被擊潰時，被保護者的護衛必須失效。
3. 雙方次數同時用完且剩餘比例相同時，防守方獲勝。
4. 單一武將資料錯誤時，其他武將仍可載入並出戰。
5. 玩家在敵方行動或動畫期間連續點擊，不可重複下令。

---

## 任務一：合戰規則與數值模擬（Codex）

**檔案**

- 建立 `source/rules/shared/random.ts`
- 建立 `source/rules/battle/` 內的檔案，每檔一個責任，由 `source/rules/battle/battle-engine.ts` 匯出
- 建立 `tools/simulate-battles.ts`
- 測試 `tests/rules/shared/random.test.ts`、`tests/rules/battle/*.test.ts`
- 修改 `package.json`：只加入指令 `"simulate": "node tools/simulate-battles.ts"`

**對外介面**

```ts
export type RandomResult = { value: number; nextState: number };
export function nextRandom(state: number): RandomResult;
export const battleEngine: BattleEngine;
```

`nextRandom` 使用 32 位元 mulberry32，`value` 介於 0（含）與 1（不含）。

**規則**

- 所有函式不修改傳入的物件。`BattleState` 必須能經過 JSON 轉換後繼續使用，結果完全相同。
- `createBattle` 拒絕不合法的布陣，並以繁體中文 `Error` 說明：任一方沒有部隊、超過 `maximumUnitsPerSide`、位置重複或超出 `columnsPerRow`、`unitId` 重複、兵種不存在、兵力不是正整數、能力不是 0 到 9 的整數。
- 加成後的攻或防 = 兵種數值 ×（1 + 能力 × `abilityBonusPerPoint`）。攻擊能力由 `attackAbility` 決定。
- 傷害 = 兵力 × 攻 ÷ 100 × `damageScale` × 100 ÷（100 + `defenseWeight` × 防 ×（1 − `ignoredDefenseShare`））× 特性倍率 × 相剋倍率 × 亂數。四捨五入成整數，最少 1，最多是目標剩餘兵力。
- 實際待機 = `baseWait` − 速 × `waitReductionPerSpeed`，最少 1。開戰時 `nextActionAt` 等於實際待機，每次行動後再加一次。
- `nextActionAt` 最小、仍有兵力且 `actionsLeft` 大於 0 的部隊行動。相同時防守方優先，再依布陣陣列順序。
- 攻擊、特性和待機都消耗 1 次行動。撤退不消耗，只有進攻方可用，防守方立即獲勝，原因是 `retreat`。
- `attackReach` 是 `front` 時，只能攻擊前排，以及正前方（同一 `column`）沒有存活友軍的後排。`charge` 和 `volley` 可攻擊任何存活敵軍。
- 使用特性後 `cooldownLeft` 設為 `cooldown`。之後該部隊每完成一次其他行動就減 1，為 0 時可再使用。
- `guard-ally` 的目標是尚未被護衛的其他友軍。該友軍下一次被攻擊時，改由護衛者承受，傷害和相剋依護衛者重新計算，然後護衛解除。護衛者被擊潰時護衛立即解除。
- `shield-ally` 的目標是尚未有式神的其他友軍。式神完全抵擋一次攻擊，抵擋時不造成傷害也不反擊。先處理護衛，再處理承受者的式神。
- 每次攻擊和反擊各判定一次：`missChance` 落空、`criticalChance` 爆擊，爆擊傷害再乘 `criticalMultiplier`。攻擊落空時仍會被反擊。被式神抵擋時不判定。
- 反擊條件：攻擊方兵種 `provokesCounter`、承受者 `canCounter`、承受者仍存活。反擊以承受攻擊後的兵力計算，再乘 `counterMultiplier`，不觸發護衛、式神或另一次反擊。
- 一方全滅時立即結束，原因是 `all-routed`。沒有部隊能行動時，比較雙方剩餘兵力總和 ÷ 開戰兵力總和，較高者獲勝，相同時防守方獲勝，原因是 `remaining-troops`。
- `applyCommand` 收到不在 `listCommands` 內的指令，或合戰已結束時，丟出繁體中文 `Error`。
- `listCommands` 在合戰結束後回傳空陣列。`waited`、`retreat` 等事件依契約輸出，`battle-ended` 永遠是最後一個事件。
- `previewTurnOrder` 假設沒有部隊被擊潰，從目前行動的部隊開始列出最多 `count` 個 `unitId`。
- `estimateDamage` 使用亂數的最小和最大值，不考慮護衛與式神，並以目標剩餘兵力為上限。非攻擊指令回傳 `null`。
- `chooseCommand` 不使用亂數，也不選撤退。攻擊的分數是預期傷害減去預期反擊；能擊潰時乘 1.5；承受者有式神時只算 0.3。式神的分數是該友軍面臨的最大預期傷害；護衛的分數是護衛者代為承受後減少的傷害，加上預期反擊。選分數最高的指令，相同時選清單中的第一個。整合時由原本的優先順序改成這個方式，因為原本會浪費攻擊在有式神的目標上。

**必要測試**

以下傷害都用兵力 1,000、所有能力 5 和 `tests/samples/content` 的固定數值，檢查 `estimateDamage`：

| 指令 | 最小 | 最大 | 相剋 |
| --- | --- | --- | --- |
| 鐵砲攻擊騎馬 | 154 | 189 | 是 |
| 鐵砲攻擊足輕 | 129 | 157 | 否 |
| 陰陽師攻擊鐵砲 | 135 | 165 | 是 |
| 騎馬突擊足輕 | 127 | 156 | 是 |

另外至少測試：四組相剋和反方向沒有加成、每種特性的效果與冷卻次數、待機與同時行動順序、反擊條件、護衛後遇到式神、「容易遺漏的情況」1 到 3、撤退、不合法指令、不合法布陣、相同種子重播結果相同、中途 JSON 轉換後結果相同、1,000 場隨機合戰都能結束且兵力不為負。

**模擬工具**

`npm run simulate` 讀取 `content/sengoku`，所有能力設 5、兵力 1,000，前排放足輕和騎馬、後排放鐵砲和陰陽師，超過 3 支時放到另一排。列出 35 種 4 支部隊的編隊對其他編隊的平均勝率、各兵種編隊的平均勝率，以及同兵種對上被剋制兵種的勝率。攻守各半，種子固定，一分鐘內完成。這裡只回報結果，不修改數值。

---

## 任務二：內容包載入與檢查（Codex）

**檔案**

- 建立 `source/content/` 內的檔案，由 `source/content/load-content.ts` 匯出
- 測試 `tests/content/*.test.ts`

**對外介面**

```ts
export type ReadText = (path: string) => Promise<string>;
export function loadContent(readText: ReadText): Promise<ContentLoadResult>;
```

`readText` 收到 `content.json`、`battle-settings.json`、`factions.json`、`troop-types.json`、`characters.json` 這類相對路徑。瀏覽器和 Node.js 各自提供實作。

**規則**

- `content.json`、`battle-settings.json` 讀不到、不是合法 JSON 或欄位錯誤時，`content` 是 `null`。`formatVersion` 只接受 1。
- 其他檔案逐筆檢查。錯誤的單筆不載入，其他照常。整個檔案壞掉時視為空清單。
- 每個問題都放進 `problems`，寫明檔案、項目代號、欄位和繁體中文說明。沒有代號時用「第 N 筆」。
- 代號只接受小寫英文、數字和連字號，同一檔案內不可重複；重複時保留第一筆。
- 能力是 0 到 9 的整數。兵力、待機、行動次數等是正整數；倍率和比例是有限數字，並有合理的上下限。冷卻是 0 以上整數。
- `portrait` 是相對路徑，不可包含 `..`、反斜線、冒號，也不可用 `/` 開頭。
- `strongAgainst` 指向不存在的兵種時記錄問題，保留該兵種並把欄位設為空字串。武將引用不存在的兵種或勢力時，不載入該武將。
- 沒有任何可用兵種或武將時，`content` 是 `null`。
- 未知欄位記錄問題，但不影響載入。結果物件只含契約定義的欄位。

**必要測試**：目前的 `content/sengoku` 載入後沒有問題，並有 4 個兵種和 8 名武將；以上每條規則各有一個錯誤案例；「容易遺漏的情況」4；`__proto__` 等特殊欄位不影響其他物件。

---

## 任務三：布陣與合戰畫面（agy）

**檔案**

- 建立 `source/game/` 內的檔案，由 `source/game/start-game.ts` 匯出
- 修改 `public/styles/game.css`，可在 `public/styles/` 新增檔案
- 測試 `tests/game/**/*.test.ts`；測試用的假規則放在 `tests/game/support/practice-battle-engine.ts`
- 不修改 `source/game/main.ts` 和 `public/index.html`，由 Claude 整合

**對外介面**

```ts
export type GameServices = {
  battleEngine: BattleEngine;
  loadContent: () => Promise<ContentLoadResult>;
  createSeed: () => number;
  contentAddress: string;
};
export function startGame(gameArea: HTMLElement, services: GameServices): Promise<void>;
```

**流程**

1. 載入內容。失敗時顯示原因和「重新載入」。有部分問題時照常開始，並可展開查看問題清單。
2. 布陣：玩家是進攻方。預設出戰 `oda-nobunaga`、`kinoshita-hideyoshi`、`maeda-toshiie`、`akechi-mitsuhide`，敵方是其他 4 名。這份名單放在 `content/sengoku/practice-battle.json`，由畫面讀取，不寫在程式裡；缺少的武將略過，名單壞掉時依內容順序各取 4 名。玩家可先點武將、再點格子來調整位置。
3. 合戰：玩家逐一下令，敵方由 `chooseCommand` 決定。
4. 結果：顯示勝負、原因、雙方剩餘兵力，可「再戰一場」或「調整布陣」。

**合戰畫面**

- 左邊是我方，右邊是敵方。雙方前排相對，後排在外側。
- 上方顯示接下來 8 次行動的順序。目前行動的部隊要明顯標示。
- 部隊顯示姓名、兵種、目前兵力、兵力條、剩餘行動、特性冷卻、護衛和式神狀態。
- 指令有攻擊、特性、待機和撤退。特性冷卻中時不能按，並寫出還要幾次行動。
- 選擇指令後只能點合法目標。目標上顯示預估傷害範圍，相剋時顯示「相剋 +20%」，百分比由內容計算。可以取消選擇。
- 撤退前要再確認一次。
- 戰況紀錄用繁體中文說明每個事件，最新的在最前面。
- 敵方每次行動間隔 700 毫秒，可切換成 200 毫秒。
- 立繪讀不到時顯示姓氏第一個字，不影響遊戲。

**品質**

- 1280×720 和 1920×1080 都不需要捲動就能看到全部合戰資訊。
- 所有操作都能用鍵盤完成，焦點清楚可見。狀態不只靠顏色辨識。尊重減少動態效果的系統設定。
- 風格是和紙、墨色、金色與家紋般的簡單幾何，使用系統字型。不使用外部資源。
- 內容文字一律用 `textContent` 放入畫面，不用 `innerHTML`。
- 規則丟出錯誤時，顯示說明並可回到布陣畫面。
- 畫面計算和 DOM 分開：部隊顯示內容、事件文字、可選目標、操作狀態用純函式處理，並在 Node.js 測試。
- 用狀態避免重複下令，涵蓋「容易遺漏的情況」5。離開合戰畫面時取消尚未執行的敵方行動。

**必要測試**：每種事件的文字、部隊顯示內容、冷卻說明、可選目標與傷害文字、布陣交換位置、名單缺人或壞掉、敵方行動時拒絕玩家指令、連點只送出一次。

---

## 整合（Claude）

- 審查並合併三個分支。
- `source/game/main.ts` 接上真正的規則、內容載入和亂數種子。
- 執行 `npm run check`、`npm run build`、`npm run simulate`，並在瀏覽器完成至少一場合戰。
- 依模擬結果調整 `content/sengoku` 的數值，直到符合設計文件的完成標準。
