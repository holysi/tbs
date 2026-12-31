import assert from 'node:assert/strict';
import test from 'node:test';
import type { BattleUnit } from '../../source/contracts/battle.ts';
import type { DuelFighter } from '../../source/contracts/duel.ts';
import { effectKinds } from '../../source/content/effect-kinds.ts';
import { scheduleHits } from '../../source/game/action-timing.ts';
import {
  createEffectItems,
  createSoundCues,
  describeBattleHits,
  describeDuelHits,
} from '../../source/game/battle-effects.ts';
import { createSoundPlayer } from '../../source/game/sound-player.ts';
import { soundRecipes } from '../../source/game/sound-recipes.ts';
import { synthesizedHits } from '../../source/content/synthesized-hits.ts';
import type { EffectBrush } from '../../source/game/effect-brush.ts';
import { paintEffect } from '../../source/game/effect-painters.ts';
import { simulateBattles } from '../../source/rules/battle/battle-simulation.ts';
import { loadSampleContent } from './support/sample-content.ts';
import { sample } from '../rules/duel/sample.ts';

const content = sample();
const units = [
  { unitId: '槍', troopTypeId: 'ashigaru' },
  { unitId: '砲', troopTypeId: 'gunner' },
] as BattleUnit[];
const shot = { kind: 'damage', sourceUnitId: '砲', targetUnitId: '槍', amount: 1,
  isCounter: false, isTrait: false, hasAdvantage: false, isCritical: false } as const;

test('合戰依兵種和特性選擇特效，落空只有落空音效', () => {
  const gunner = content.troopTypes.find((entry) => entry.id === 'gunner')!;
  const ashigaru = content.troopTypes.find((entry) => entry.id === 'ashigaru')!;
  const hits = describeBattleHits([
    shot,
    { ...shot, isTrait: true, isCritical: true },
    { kind: 'missed', sourceUnitId: '槍', targetUnitId: '砲', isCounter: true, isTrait: false },
    { kind: 'guard-prepared', sourceUnitId: '槍', targetUnitId: '砲' },
    { kind: 'waited', sourceUnitId: '槍' },
  ], units, content);
  assert.deepEqual(hits.map((hit) => hit.effect),
    [gunner.attackEffect, gunner.trait.effect, ashigaru.attackEffect, ashigaru.trait.effect]);
  const timed = scheduleHits(hits);
  const items = createEffectItems(timed, 5);
  assert.deepEqual(items.map((item) => [item.id, item.targetId, item.isCritical]),
    [[5, '槍', false], [6, '槍', true], [7, '砲', false]]);
  const sounds = createSoundCues(timed, true).map((cue) => cue.sound);
  assert.deepEqual(sounds, [gunner.attackEffect, gunner.trait.effect, 'critical', 'missed', ashigaru.trait.effect, 'fallen']);
});

test('個人戰依技能選擇特效，全體攻擊只播放一次音效，結界顯示在全隊', () => {
  const fighters = [
    { fighterId: '甲', side: 'player', health: 1 },
    { fighterId: '乙', side: 'player', health: 1 },
    { fighterId: '丙', side: 'player', health: 0 },
    { fighterId: '敵', side: 'enemy', health: 1 },
  ] as DuelFighter[];
  const find = (kind: string) => content.adventure.personalSkills.find((entry) => entry.kind === kind)!;
  const strike = find('strike-all');
  const barrier = find('protect-all');
  const damage = { kind: 'damage', sourceId: '敵', amount: 1, isCritical: false, isReduced: false } as const;
  const all = describeDuelHits([
    { ...damage, targetId: '甲', skillName: strike.name },
    { ...damage, targetId: '乙', skillName: strike.name },
  ], fighters, content);
  assert.deepEqual(all.map((hit) => [hit.targetId, hit.effect]), [['甲', strike.effect], ['乙', strike.effect]]);
  assert.deepEqual(createSoundCues(scheduleHits(all), false), [{ sound: strike.effect, delaySeconds: 0 }]);
  const rest = describeDuelHits([
    { ...damage, targetId: '甲', skillName: null },
    { kind: 'healed', sourceId: '甲', targetId: '乙', amount: 1, sourceName: '傷藥' },
    { kind: 'defending', fighterId: '乙' },
    { kind: 'party-protected', sourceId: '甲', skillName: barrier.name },
  ], fighters, content);
  assert.deepEqual(rest.map((hit) => [hit.targetId, hit.effect]),
    [['甲', 'slash'], ['乙', 'heal'], ['乙', 'guard'], ['甲', barrier.effect], ['乙', barrier.effect]]);
});

test('每種特效都有音效配方，頻率、長度和音量可以播放', () => {
  for (const sound of [...effectKinds, 'critical', 'missed', 'fallen', 'tactic', 'click'] as const) {
    assert.ok(soundRecipes[sound].length > 0, sound);
    for (const layer of soundRecipes[sound]) {
      assert.ok(layer.fromFrequency > 0 && layer.toFrequency > 0);
      assert.ok(layer.volume > 0 && layer.volume <= 2);
      assert.ok(layer.startSeconds >= 0 && layer.startSeconds + layer.durationSeconds <= 1);
    }
  }
});

test('瀏覽器無法建立音訊時只提示一次，不影響遊戲', () => {
  const problems: string[] = [];
  const player = createSoundPlayer({
    settings: { volume: 50, isMuted: false },
    createContext() { throw new Error('不支援'); },
    loadRecording: () => Promise.reject(new Error('沒有檔案')),
    onProblem: (message) => problems.push(message),
  });
  player.play([{ sound: 'slash', delaySeconds: 0 }]);
  player.unlock();
  player.unlock();
  player.play([{ sound: 'slash', delaySeconds: 0 }]);
  assert.equal(problems.length, 1);
});

test('弓箭使用自己的音效與畫面，畫面有箭桿與箭羽而沒有硝煙', () => {
  for (const [arrow, gun] of [['arrow', 'gunshot'], ['arrow-volley', 'volley']] as const) {
    assert.ok(effectKinds.includes(arrow));
    assert.notDeepEqual(soundRecipes[arrow], soundRecipes[gun]);
    const strikes = synthesizedHits[arrow]!.map((entry) => entry - synthesizedHits[arrow]![0]!);
    const used = new Set<string>();
    const count = (name: string) => () => { used.add(name); };
    const brush: EffectBrush = {
      blade: count('blade'), streak: count('streak'), ring: count('ring'), polygon: count('polygon'),
      glow: count('glow'), smoke: count('smoke'), shard: count('shard'),
    };
    for (let time = -0.4; time < 0.8; time += 0.02) paintEffect(brush, arrow, { time, strikes, isCritical: false });
    assert.ok(used.has('polygon'), arrow);
    assert.equal(used.has('smoke'), false, arrow);
  }
});

test('只把兵種效果改成弓箭時，合戰結果完全相同', () => {
  const original = loadSampleContent();
  const changed = structuredClone(original);
  for (const troopType of changed.troopTypes) {
    troopType.attackEffect = 'arrow';
    troopType.trait.effect = 'arrow-volley';
  }
  assert.deepEqual(simulateBattles(changed), simulateBattles(original));
});
