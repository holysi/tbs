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
| `npm run simulate` | 模擬各種編隊的勝率 |

## 修改內容

武將、兵種和數值都在 `content/sengoku/`，改完重新整理頁面就會生效，不需要重新建置。

| 檔案 | 內容 |
| --- | --- |
| `characters.json` | 武將能力、兵種和兵力 |
| `troop-types.json` | 兵種數值、相剋和特性 |
| `battle-settings.json` | 傷害公式的係數和行動次數 |
| `practice-battle.json` | 試玩合戰的雙方名單和敵方兵力 |
