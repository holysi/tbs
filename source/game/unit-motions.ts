import type { BattleEvent } from '../contracts/battle.ts';
import { findImpactMilliseconds, type TimedHit } from './action-timing.ts';

export type UnitMotionKind = 'lunge' | 'empower' | 'shake' | 'heavy-shake' | 'dodge';

export type UnitMotionItem = {
  id: number;
  unitId: string;
  kind: UnitMotionKind;
  delayMilliseconds: number;
};

const lungeMilliseconds = 130;

export function describeUnitMotions(
  events: BattleEvent[],
  hits: TimedHit[],
  startingId: number,
): UnitMotionItem[] {
  const items: UnitMotionItem[] = [];
  function add(unitId: string, kind: UnitMotionKind, delayMilliseconds: number): void {
    const isRepeated = items.some(
      (item) =>
        item.unitId === unitId &&
        item.kind === kind &&
        item.delayMilliseconds === delayMilliseconds,
    );
    if (isRepeated) return;
    items.push({ id: startingId + items.length, unitId, kind, delayMilliseconds });
  }
  for (const event of events) {
    if (event.kind === 'damage' || event.kind === 'missed') {
      const impactAt = findImpactMilliseconds(hits, event.targetUnitId);
      add(event.sourceUnitId, 'lunge', Math.max(0, impactAt - lungeMilliseconds));
      const reaction =
        event.kind === 'missed' ? 'dodge' : event.isCritical ? 'heavy-shake' : 'shake';
      add(event.targetUnitId, reaction, impactAt);
    } else if (event.kind === 'guard-prepared' || event.kind === 'shield-prepared') {
      add(event.sourceUnitId, 'empower', 0);
    }
  }
  return items;
}
