# 時代用語

內容包的 `wording.json` 存放含有時代用語的整句文字，讓其他時代的作品可以改寫。存檔、取消這類中性文字留在程式。

## 格式

```json
{
  "battle-ended": "合戰結束：{result}（{reason}）。"
}
```

- 每則是一個完整句子，用 `{名稱}` 代入人名、地名和數量。內容包可以調整順序，但不能增減欄位。
- 句子代號與中性文字定義在 `source/content/wording.ts` 的 `neutralWording`。欄位也以這裡的句子為準，型別檢查會確認程式有代入每個欄位。
- 缺少句子或欄位不符時，使用中性文字並回報，不會中止載入。

## 新增句子

1. 在 `neutralWording` 加上代號和中性句子。代號用「畫面-用途」，例如 `battle-ended`。
2. 在 `content/sengoku/wording.json` 和 `tests/samples/content/wording.json` 加上原本的戰國句子，一字不改。
3. 把程式裡的文字改成 `formatWording(content, 代號, { 欄位 })`。沒有欄位時省略最後一項。

規則、存檔與資料檢查的中性句子放在 `source/content/rule-wording.ts`。資料檢查的深層函式拿不到內容包，改用 `worded(代號, { 欄位 })` 回報，由載入流程套用用語。

畫面的中性句子放在 `source/content/screen-wording.ts`。

`npm run check:source` 會擋下寫死在遊戲程式裡的時代用語。`找不到武將：代號` 這類只在程式錯誤時出現、且函式沒有內容包可用的訊息，維持原文，並在 `tools/find-era-terms.ts` 登記例外與理由。

道具、技能、特性和兵種已經有名稱，直接讀取內容包的名稱，再當作欄位代入。

## 文字基準

`tests/samples/screen-texts.json` 是改動前所有畫面文字與規則訊息，`tests/samples/battle-texts.json` 是三場合戰的完整紀錄。測試會確認它們都沒有改變，不要修改或重新產生這兩份檔案。

原句改為代入內容包名稱，或把拼接的片段合併成整句時，在 `tests/samples/replaced-texts.json` 記錄原句與新句型，代入處寫成 `{}`：

```json
{
  "沒有剩餘傷藥": "沒有剩餘{}"
}
```

這類句子要另外寫測試，確認戰國版顯示的文字與原句相同。
