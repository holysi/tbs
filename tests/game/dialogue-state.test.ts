import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  advanceDialogueQueue,
  createDialogueQueue,
  enqueueDialogueSegment,
  getCurrentDialogueView,
  skipCurrentDialogueSegment,
} from '../../source/game/dialogue-state.ts';

test('對話可逐句前進、辨識旁白與立繪，並可略過整段切換至下一段', () => {
  let queue = createDialogueQueue();
  assert.equal(getCurrentDialogueView(queue), null);

  queue = enqueueDialogueSegment(queue, {
    eventId: 'intro',
    title: '序幕',
    lines: [
      { characterId: '', speakerName: '', text: '亂世之中，群雄並起。' },
      { characterId: 'oda-nobunaga', speakerName: '織田信長', text: '你就是新來的軍師？' },
      { characterId: 'kinoshita-hideyoshi', speakerName: '木下秀吉', text: '請多指教！' },
    ],
  });
  queue = enqueueDialogueSegment(queue, {
    eventId: 'second',
    title: '第二段',
    lines: [{ characterId: 'maeda-toshiie', speakerName: '前田利家', text: '何時出陣？' }],
  });

  const firstView = getCurrentDialogueView(queue);
  assert.ok(firstView !== null);
  assert.equal(firstView.isNarration, true);
  assert.equal(firstView.lineNumber, 1);
  assert.equal(firstView.totalLines, 3);
  assert.equal(firstView.line.text, '亂世之中，群雄並起。');

  queue = advanceDialogueQueue(queue);
  const secondView = getCurrentDialogueView(queue);
  assert.ok(secondView !== null);
  assert.equal(secondView.isNarration, false);
  assert.equal(secondView.lineNumber, 2);
  assert.equal(secondView.line.characterId, 'oda-nobunaga');

  queue = skipCurrentDialogueSegment(queue);
  const nextSegmentView = getCurrentDialogueView(queue);
  assert.ok(nextSegmentView !== null);
  assert.equal(nextSegmentView.eventId, 'second');
  assert.equal(nextSegmentView.lineNumber, 1);
  assert.equal(nextSegmentView.totalLines, 1);

  queue = advanceDialogueQueue(queue);
  assert.equal(getCurrentDialogueView(queue), null);
});
