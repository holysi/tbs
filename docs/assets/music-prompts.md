# 音樂 prompt

用 [Google AI Studio 的 Lyria](https://aistudio.google.com/models/lyria) 生成。每首都是純器樂，用於循環播放。

- 模型選 **Lyria 4**，格式選 WAV。它只在付費方案提供，每次生成 0.10 美元；[官方說明](https://aistudio.google.com/docs/music-generation)（2026-12-28 查閱）。只想先試聽可用 Lyria 3 Clip 生成 30 秒片段。
- 每首建議生成 2 到 3 次，挑最好的一次。
- 檔名和位置照下表。把 WAV 放進資料夾後，由 Claude 轉檔、調整音量和接好循環點。
- 循環接點寫在 `content/sengoku/music.json`：`startSeconds` 是開始位置，`loopSeconds` 是一輪的長度，`tailSeconds` 是餘音淡出的時間。換音樂時要一起調整。
- 請記下使用的模型和日期，Steam 上架時要揭露 AI 生成內容。

| 用途 | 檔案 |
| --- | --- |
| 戰略地圖 | `content/sengoku/music/strategy-map.mp3` |
| 合戰 | `content/sengoku/music/battle.mp3` |
| 迷宮與個人戰 | `content/sengoku/music/dungeon.mp3` |
| 劇情 | `content/sengoku/music/story.mp3` |

## 戰略地圖

```text
Create a 2-minute instrumental loop for the campaign map of a turn-based strategy game set in a fictional Sengoku-era Japan. No vocals, no humming, no choir. Mood: calm, thoughtful, quietly ambitious, like a strategist studying a map at dawn. Tempo 76 BPM, D minor pentatonic with the In scale colour. Lead: solo koto playing a simple, memorable four-bar motif. Support: soft shakuhachi answering phrases, low cello drone, sparse shamisen plucks, a very light taiko pulse and small wooden clicks. Wide, natural room sound, unhurried, plenty of space, never busy, so players can think. Keep the volume and density even from start to end, with no big climax, no intro build and no fade-out. End on the same chord and texture as the opening so it loops seamlessly.
```

## 合戰

```text
Create a 2-minute instrumental loop for a turn-based army battle in a fictional Sengoku-era Japan. No vocals, no shouts, no choir. Mood: tense, determined and heroic, but controlled, because players are choosing orders between actions. Tempo 118 BPM, E minor. Driving layered taiko ensemble with clear accents, aggressive tsugaru shamisen riff as the main hook, low strings ostinato, short brass swells, occasional sharp shinobue flute calls. Structure: 16 bars main riff, 16 bars variation with rising strings, 16 bars sparser percussion section with shamisen alone, 16 bars full return. Punchy, dry percussion, modern cinematic mix. No fade-in and no fade-out; the last bar must lead straight back into the first bar.
```

## 迷宮與個人戰

```text
Create a 2-minute instrumental loop for exploring a haunted mine and an abandoned fox shrine in a fictional Sengoku-era Japan, also used during small duels. No vocals, no whispers, no choir. Mood: mysterious, uneasy, slightly playful, never horror. Tempo 92 BPM, A minor with chromatic half-steps. Low biwa plucks and muted taiko heartbeat, breathy shakuhachi with bends, bowed metal and small temple bells, a quiet plucked bass groove that gives forward motion, distant wooden percussion like dripping water. Leave space between phrases. Keep the energy level steady, no jump scares, no sudden loud hits, no fade-out. Finish on the opening groove so it loops seamlessly.
```

## 劇情

```text
Create a 2-minute instrumental loop for quiet character conversations in a fictional Sengoku-era Japan, between a young warlord and a trusted strategist on a rainy night. No vocals, no humming, no choir. Mood: intimate, sincere, warm with a little loneliness, hopeful at the end of each phrase. Tempo 66 BPM, G major leaning to E minor. Solo koto and soft felt piano share a gentle melody, with a warm string quartet pad and a single shakuhachi phrase in the second half. Close, soft recording with very light room reverb. No percussion. Keep dynamics low and even under dialogue, no dramatic climax and no fade-out. End on the opening harmony so it loops seamlessly.
```

## 生成紀錄

四首都由使用者以 Lyria 4 生成，日期是 2026-12-28（台灣時間）。使用者已試聽並確認循環接點順暢。
