import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StrategyEvent } from '../../source/contracts/strategy.ts';
import {
  advanceStoryQueue,
  appendStoryItems,
  createStoryQueue,
  extractStoryQueueItems,
  getCurrentStoryView,
  resolveStoryChoice,
  skipCurrentStoryDialogue,
} from '../../source/game/story-queue.ts';
import { loadSampleContent } from './support/sample-content.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';

test('劇情佇列依對話、選項、圖片、獎勵順序呈現，且區分旁白與僅名字說話者', () => {
  const content = loadSampleContent();
  const engine = createStrategyEngine(battleEngine);
  const state = engine.createCampaign(content, 11).state;

  const events: StrategyEvent[] = [
    { kind: 'story-started', eventId: 'nobunaga-acquaintance', name: '相識：市集' },
    {
      kind: 'dialogue-shown',
      eventId: 'nobunaga-acquaintance',
      background: 'story-backgrounds/castle-hall.png',
      lines: [
        { characterId: '', speakerName: '', text: '清晨的市集剛開張。' },
        { characterId: '', speakerName: '軍師', text: '主公這身打扮是？' },
        { characterId: 'oda-nobunaga', speakerName: '織田信長', text: '陪我去市集。' },
      ],
    },
    {
      kind: 'choice-offered',
      eventId: 'nobunaga-acquaintance',
      prompt: '你的回答是？',
      choices: [
        {
          id: 'open-roads',
          text: '廢了關所',
          lines: [{ characterId: 'oda-nobunaga', speakerName: '織田信長', text: '很好！' }],
        },
      ],
    },
    { kind: 'picture-unlocked', pictureId: 'nobunaga-market' },
    { kind: 'ability-raised', officerId: 'oda-nobunaga', ability: 'intellect', amount: 1 },
  ];

  const items = extractStoryQueueItems(events, state, content);
  assert.deepEqual(
    items.map((item) => item.kind),
    ['dialogue', 'choice', 'picture', 'reward'],
  );

  let queue = appendStoryItems(createStoryQueue(), items);

  const lineOne = getCurrentStoryView(queue);
  assert.ok(lineOne !== null && lineOne.kind === 'dialogue');
  assert.equal(lineOne.isNarration, true);
  assert.equal(lineOne.hasPortrait, false);
  assert.equal(lineOne.background, 'story-backgrounds/castle-hall.png');

  queue = advanceStoryQueue(queue);
  const lineTwo = getCurrentStoryView(queue);
  assert.ok(lineTwo !== null && lineTwo.kind === 'dialogue');
  assert.equal(lineTwo.isNarration, false);
  assert.equal(lineTwo.hasPortrait, false);
  assert.equal(lineTwo.line.speakerName, '軍師');

  queue = advanceStoryQueue(queue);
  const lineThree = getCurrentStoryView(queue);
  assert.ok(lineThree !== null && lineThree.kind === 'dialogue');
  assert.equal(lineThree.isNarration, false);
  assert.equal(lineThree.hasPortrait, true);
  assert.equal(lineThree.line.characterId, 'oda-nobunaga');

  queue = advanceStoryQueue(queue);
  const choiceView = getCurrentStoryView(queue);
  assert.ok(choiceView !== null && choiceView.kind === 'choice');
  assert.equal(choiceView.prompt, '你的回答是？');
  assert.equal(choiceView.background, 'story-backgrounds/castle-hall.png');

  const unchangedBySkip = skipCurrentStoryDialogue(queue);
  assert.equal(getCurrentStoryView(unchangedBySkip)?.kind, 'choice');
  const unchangedByAdvance = advanceStoryQueue(queue);
  assert.equal(getCurrentStoryView(unchangedByAdvance)?.kind, 'choice');

  queue = resolveStoryChoice(queue, 'open-roads');
  const replyView = getCurrentStoryView(queue);
  assert.ok(replyView !== null && replyView.kind === 'dialogue');
  assert.equal(replyView.line.text, '很好！');

  queue = advanceStoryQueue(queue);
  const pictureView = getCurrentStoryView(queue);
  assert.ok(pictureView !== null && pictureView.kind === 'picture');
  assert.equal(pictureView.pictureId, 'nobunaga-market');

  queue = advanceStoryQueue(queue);
  const rewardView = getCurrentStoryView(queue);
  assert.ok(rewardView !== null && rewardView.kind === 'reward');
  assert.ok(rewardView.lines.some((line) => line.includes('織田信長') && line.includes('知')));

  queue = advanceStoryQueue(queue);
  assert.equal(getCurrentStoryView(queue), null);
});

test('略過對話只跳過當前對話段，不會略過後面的選項', () => {
  const content = loadSampleContent();
  const engine = createStrategyEngine(battleEngine);
  const state = engine.createCampaign(content, 11).state;

  const events: StrategyEvent[] = [
    { kind: 'story-started', eventId: 'nobunaga-trust', name: '信賴：雨夜' },
    {
      kind: 'dialogue-shown',
      eventId: 'nobunaga-trust',
      background: '',
      lines: [
        { characterId: '', speakerName: '', text: '第一句' },
        { characterId: '', speakerName: '', text: '第二句' },
      ],
    },
    {
      kind: 'choice-offered',
      eventId: 'nobunaga-trust',
      prompt: '你說：',
      choices: [{ id: 'see-the-sea', text: '去看海', lines: [] }],
    },
  ];

  let queue = appendStoryItems(createStoryQueue(), extractStoryQueueItems(events, state, content));
  queue = skipCurrentStoryDialogue(queue);
  assert.equal(getCurrentStoryView(queue)?.kind, 'choice');
});
