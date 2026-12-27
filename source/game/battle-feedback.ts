import type { BattleEvent } from '../contracts/battle.ts';
import { formatInteger } from './battle-formatters.ts';

export const feedbackDurationMilliseconds = 900;

export type UnitFeedbackKind = 'damage' | 'counter' | 'guard' | 'shield';

export type UnitFeedbackItem = {
  id: number;
  unitId: string;
  kind: UnitFeedbackKind;
  text: string;
};

export function extractBattleFeedback(
  events: BattleEvent[],
  startingId: number = 1,
): UnitFeedbackItem[] {
  const items: UnitFeedbackItem[] = [];
  let nextId = startingId;
  for (const event of events) {
    if (event.kind === 'guard-triggered') {
      items.push({
        id: nextId,
        unitId: event.sourceUnitId,
        kind: 'guard',
        text: '護衛',
      });
      nextId += 1;
    } else if (event.kind === 'shield-triggered') {
      items.push({
        id: nextId,
        unitId: event.targetUnitId,
        kind: 'shield',
        text: '抵擋',
      });
      nextId += 1;
    } else if (event.kind === 'damage') {
      items.push({
        id: nextId,
        unitId: event.targetUnitId,
        kind: event.isCounter ? 'counter' : 'damage',
        text: `−${formatInteger(event.amount)}`,
      });
      nextId += 1;
    }
  }
  return items;
}
