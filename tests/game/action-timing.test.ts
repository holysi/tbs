import assert from 'node:assert/strict';
import test from 'node:test';
import { findImpactMilliseconds, findLastImpact, scheduleHits } from '../../source/game/action-timing.ts';
import { createEffectItems, createSoundCues, type EffectHit } from '../../source/game/battle-effects.ts';
import { loadGameContent } from '../../source/content/load-game-content.ts';
import { effectKinds } from '../../source/content/effect-kinds.ts';
import { synthesizedHits } from '../../source/content/synthesized-hits.ts';
import { readFile } from 'node:fs/promises';

const base: EffectHit = {
  targetId: '乙', effect: 'slash', isCritical: false, isMissed: false, isCounter: false,
};

test('命中時間對齊聲音的主要打擊點，爆擊聲和特效同時到達', () => {
  const soundHits = { slash: [0.37], critical: [0.04] };
  const hits = scheduleHits([{ ...base, isCritical: true }], soundHits);
  assert.equal(findImpactMilliseconds(hits, '乙'), 370);
  assert.equal(createEffectItems(hits, 1)[0]?.impactSeconds, 0.37);
  const cues = createSoundCues(hits, true, soundHits);
  assert.equal(cues[0]?.delaySeconds, 0);
  assert.ok(Math.abs((cues[1]?.delaySeconds ?? 0) - 0.33) < 0.001);
  assert.ok((cues[2]?.delaySeconds ?? 0) > 0.37);
});

test('全體攻擊同時命中，反擊排在後面，多段聲音保留每一次打擊', () => {
  const hits = scheduleHits([
    { ...base, effect: 'volley' },
    { ...base, effect: 'volley', targetId: '丙' },
    { ...base, targetId: '甲', isCounter: true },
  ], { volley: [0.08, 0.2, 0.35], slash: [0.37] });
  assert.equal(hits[0]?.impactSeconds, hits[1]?.impactSeconds);
  assert.deepEqual(hits[0]?.strikes.map((strike) => Math.round(strike * 100)), [0, 12, 27]);
  assert.ok(hits[2]!.impactSeconds >= hits[0]!.impactSeconds + 0.34);
  assert.equal(findLastImpact(hits), hits[2]!.impactSeconds);
});

test('沒有錄音資料時仍有固定的命中時間，沒有攻擊時為零', () => {
  assert.equal(findImpactMilliseconds(scheduleHits([base]), '乙'), 130);
  assert.equal(findImpactMilliseconds(scheduleHits([]), '乙'), 0);
  assert.equal(findLastImpact([]), 0);
});

test('沒有錄音時使用合成音效的打擊點，有錄音時以錄音為準', async () => {
  const read = (path: string) => readFile(`content/sengoku/${path}`, 'utf8');
  const { content } = await loadGameContent(read);
  for (const effect of effectKinds.filter((kind) => kind !== 'heal')) {
    assert.ok((content?.soundHits?.[effect]?.length ?? 0) > 0, effect);
  }
  assert.deepEqual(content?.soundHits, synthesizedHits);
  const recorded = [{ sound: 'slash', name: '測試', file: 'sounds/slash.wav', hitSeconds: [0.37], volume: 1 }];
  const withRecording = await loadGameContent((path) =>
    path === 'sounds.json' ? Promise.resolve(JSON.stringify(recorded)) : read(path));
  assert.deepEqual(withRecording.content?.soundHits, { ...synthesizedHits, slash: [0.37] });
  const broken = await loadGameContent((path) => path === 'sounds.json' ? Promise.reject(new Error()) : read(path));
  assert.ok(broken.content);
  assert.deepEqual(broken.content.soundHits, synthesizedHits);
});
