# 試玩回饋第二階段：經驗值、鍛鍊、迷宮委任、多個個人技能

目標：內政、鍛鍊和重複攻略迷宮都能讓武將成長，重複的迷宮可以交給電腦，熟悉的武將在迷宮裡有更多技能可用。

介面在 `source/contracts/`。這份計畫與 `docs/design/first-playable.md`、`docs/plans/strategy-feedback.md` 不同時，以這份為準。

| 工單 | 負責 | 只能修改 |
| --- | --- | --- |
| 規則、內容檢查與存檔 | Codex | `source/content/`、`source/save/`、`source/rules/`、`tools/`、`tests/content/`、`tests/save/`、`tests/rules/`、`tests/tools/` |
| 畫面與編輯器欄位 | agy | `source/game/`（`main.ts` 除外）、`source/editor/`、`public/styles/`、`tests/game/`、`tests/editor/` |

`source/contracts/`、`content/`、`tests/samples/` 和 `docs/` 只有 Claude 可以修改。兩張工單可以同時進行，介面已經定好。

## 規則

### 內政經驗值

- `construct`、`persuade`、`explore`、`search-talent` 執行後，執行的武將得到 `civilExperience`，不論成功或失敗都一樣。沿用 `gainExperience`，道具加成和升級規則不變。
- 敵方不受影響。

### 鍛鍊

- `train` 花 1 點行動和 `trainingGold` 金錢，指派一名可用武將。執行後標記為已行動，產生 `officer-trained`，再得到 `trainingExperience`。
- 等級已達上限時拒絕，原因是「武將已達等級上限。」金錢或行動點數不足時也要拒絕並說明。

### 迷宮經驗值

- 迷宮經驗值只看打敗的敵人。每名敵人給「體力 × 攻擊 ÷ `dungeonStrengthPerExperience`」，四捨五入，至少 1。參加的武將各得到總和，倒下的也一樣，不平分。
- 通關、離開和戰敗都用同一套算法。戰敗的那一場中已經倒下的敵人也算。寶物和休息房間沒有經驗值。
- `DungeonRunState.defeatedEnemyIds` 記錄打敗的敵人，每場個人戰結束時更新，結算時一次發給。
- `cleared` 時參加的武將各加 `dungeonFamiliarity` 熟悉度。
- 首次通關直接升 1 級的規則保留，先升級再給經驗值。

### 委任電腦

- `listDelegableDungeonIds` 傳回已通關、已發現，而且所在領國目前屬於我方的迷宮。
- `dungeonEngine.runAutomatically` 從任何尚未結束的狀態自動進行到結束，傳回最後狀態和依序的全部事件。個人戰使用 `duelEngine.chooseCommand`。
- 選房間：隊伍平均體力比例低於 0.6 且有休息房間時選休息，其次選戰鬥或首領，再選寶物。
- 完成一層後，仍能戰鬥的武將平均體力比例低於 `delegationRetreatHealthShare` 時撤退，保留戰利品，否則繼續深入。
- 相同種子結果相同。委任不改變行動點數、獎勵和經驗值，與手動完全一樣。
- 進入迷宮的指令不變。能不能委任由畫面依 `listDelegableDungeonIds` 判斷。

### 多個個人技能

- `Character.personalSkills` 最多三個，每個有解鎖需要的熟悉度。`OfficerState.learnedSkillIds` 是劇情學會的技能。
- `listPersonalSkills` 依熟悉度由低到高傳回武將的技能，接著是劇情學會的技能（`requiredFamiliarity` 是 0、已解鎖）。武將熟悉度大於等於需求時是已解鎖。找不到的技能略過。同一個技能不能重複。無名武將傳回空清單。
- 熟悉度提高而跨過門檻時，每個新解鎖的技能產生一個 `skill-unlocked`。不論熟悉度從互動、勝利、迷宮還是道具來的都一樣。
- 劇情 `learn-skill` 把技能加入 `learnedSkillIds`，不再取代原本的技能。已經會的技能不重複加入，也不產生事件。
- `createDungeonSetup` 的 `skills` 只放已解鎖的技能。迷宮敵人的 `skills` 是零或一個。
- 個人戰中每個技能有自己的冷卻時間，規則與原本相同。`DuelFighter.cooldowns` 對每個技能都有一筆，可用時 `turnsLeft` 是 0。`skill` 指令以 `skillId` 指定技能，沒有這個技能或仍在冷卻時拒絕。
- `chooseCommand` 要考慮所有可用技能：能擊倒時優先，再選預期傷害最高的攻擊，有人體力低於一半時使用恢復最多的治療。隊友平均體力低於 0.7 且沒有人受到保護時，可以使用保護技能。只有一個技能時，行為除了保護技能以外要與現在相同。

### 內容檢查

- `personalSkills` 可以是空的，最多三個。技能不存在或重複時略過並回報，第四個以後也略過。`familiarity` 是 0 以上的整數。
- `civilExperience`、`trainingGold`、`trainingExperience`、`dungeonFamiliarity` 是 0 以上的整數，`dungeonStrengthPerExperience` 是 1 以上的整數，`delegationRetreatHealthShare` 是 0 到 1。
- 編輯器的刪除保護要能找到 `personalSkills` 裡的引用。

### 存檔

- 存檔格式版本改為 4。版本 1 到 3 都要能讀取。
- 舊存檔的 `personalSkillId` 移除。如果它不是空字串，也不在該武將內容的 `personalSkills` 裡，就放進 `learnedSkillIds`，否則是空清單。
- `learnedSkillIds` 的技能必須存在且不重複。

### 模擬

- `simulate:campaign` 的自動玩家會在金錢充足又沒有更好的行動時鍛鍊，並會用委任重複攻略迷宮。輸出增加我方在役武將結束時的平均等級，以及平均委任次數。維持 60 秒內完成。
- `simulate:dungeons` 增加熟悉度 0、30、60 的比較，並改用 `runAutomatically`。
- 不要修改 `content/`。勝率超出 40% 到 70% 時，在工單寫出建議。

### 必要測試

每一條規則的成功與拒絕、四種內政各自的經驗值、鍛鍊到滿級、三種迷宮結果、跨過一個和兩個熟悉度門檻、劇情學會重複技能、兩個技能各自冷卻、委任撤退與通關、委任與手動給相同獎勵、四種存檔版本，以及原有測試全部通過。

### 調整後的數值

武將能從更多途徑成長後，勝率一度到 87%，平均第 8 回合就統一。減少經驗值的效果很小，所以改為提高敵軍：無名武將兵力 1250、具名武將 1550，`enemyAttackStrengthShare` 0.85，`enemyFirstAttackTurn` 10。200 局的結果是勝率 63.5%，平均第 12 回合結束，第 10 回合前沒有失敗。合戰改成逐排掩護後勝率升到 70%，所以再把 `enemyAttackStrengthShare` 調到 0.9，勝率回到 63.5%。

### 敵軍兵力加成

把難度寫進敵將的兵力上限，會讓玩家登用後得到 1 級就有 1550 兵力的武將，所以改為獨立設定。

- 四名敵將的 `startingTroopLimit` 改為 1000，敵方無名武將改為 850。
- `enemyTroopBonusShare`（0.5）只對在敵方服役的武將有效：開局兵力和補滿的兵力 = 兵力上限 × (1 + 加成)。`troopLimit` 本身不變，被俘或登用後就沒有加成。
- 存檔格式升為 5。讀取舊存檔時，尚未登用的敵將改用新的上限加上等級成長；已登用的武將保留原本的上限。
- 200 局的模擬勝率是 66.5%，平均第 12 回合結束，第 10 回合前沒有失敗。

## 畫面

### 鍛鍊與內政

- 選取我方武將時顯示「鍛鍊」：花費、可得到的經驗值、目前經驗值和升級所需。確認後執行。不能鍛鍊時停用並說明原因。
- 建設、探索、尋才、勸誘的說明都加上「執行武將得到 30 經驗值」，數字從設定讀取。
- 鍛鍊、升級、解鎖技能的事件都要有繁體中文文字，不能出現內部代號。

### 迷宮委任

- 迷宮的隊伍選擇畫面，已通關的迷宮除了「親自攻略」再顯示「委任電腦」。未通關時顯示「通關一次後可以委任」。
- 委任後直接顯示結算：結果、戰利品、用掉的道具、每名武將得到的經驗值、升級和熟悉度。說明委任會自動使用傷藥，體力太低時會自動撤退。
- 手動攻略結束時也要顯示同樣的經驗值和升級。

### 多個技能

- 武將詳細資料列出全部技能：名稱、效果、冷卻，未解鎖的顯示「熟悉度 60 解鎖（目前 35）」。
- 選擇迷宮隊伍時顯示每名武將目前可用的技能數量。
- 個人戰中每個可用技能各有一個按鈕，冷卻中的顯示剩餘回合並停用。數字鍵可以選擇技能。先選技能，再選目標。
- 解鎖技能時要有明顯提示。
- 1280×720 時不能擠壓或擋住按鈕。

### 編輯器

- 武將面板可以增加、移除和調整個人技能，最多三個，並設定解鎖需要的熟悉度。技能用選單選擇，不能手動輸入代號。
- 數值面板增加新的設定欄位。

必要測試：鍛鍊的停用原因、未解鎖技能的文字、三個技能的按鈕與冷卻、委任按鈕的出現條件、委任結算內容、編輯器增加第四個技能時停用、原有測試全部通過。
