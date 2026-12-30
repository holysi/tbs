import type { BattleEvent, BattleUnit } from '../contracts/battle.ts';
import type { GameContent } from '../contracts/content.ts';
import { formatInteger, resolveGuardTraitName } from './battle-formatters.ts';

export const feedbackDurationMilliseconds = 900;

export type UnitFeedbackKind = 'damage' | 'critical' | 'counter' | 'missed' | 'guard' | 'shield';

export type UnitFeedbackItem = {
  id: number;
  unitId: string;
  kind: UnitFeedbackKind;
  text: string;
  delayMilliseconds?: number;
};

export function extractBattleFeedback(
  events: BattleEvent[],
  content: GameContent,
  startingId: number = 1,
  units: BattleUnit[] = [],
): UnitFeedbackItem[] {
  const items: UnitFeedbackItem[] = [];
  let nextId = startingId;
  for (const event of events) {
    if (event.kind === 'guard-triggered') {
      items.push({
        id: nextId,
        unitId: event.sourceUnitId,
        kind: 'guard',
        text: resolveGuardTraitName(content, units, event.sourceUnitId),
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
        kind: event.isCritical ? 'critical' : event.isCounter ? 'counter' : 'damage',
        text: `${event.isCritical ? '爆擊 ' : ''}−${formatInteger(event.amount)}`,
      });
      nextId += 1;
    } else if (event.kind === 'missed') {
      items.push({
        id: nextId,
        unitId: event.targetUnitId,
        kind: 'missed',
        text: '落空',
      });
      nextId += 1;
    }
  }
  return items;
}
