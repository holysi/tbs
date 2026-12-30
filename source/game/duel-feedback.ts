import type { GameContent } from '../contracts/content.ts';
import type { DuelEvent } from '../contracts/duel.ts';
import { formatWording } from '../content/wording.ts';
import { formatInteger } from './battle-formatters.ts';

export type DuelFeedbackKind =
  | 'damage'
  | 'critical'
  | 'reduced'
  | 'missed'
  | 'healed'
  | 'defend'
  | 'protect';

export type DuelFeedbackItem = {
  id: number;
  fighterId: string;
  kind: DuelFeedbackKind;
  text: string;
  delayMilliseconds?: number;
};

export function extractDuelFeedback(
  events: DuelEvent[],
  content: Pick<GameContent, 'wording'>,
  startingId: number = 1,
): DuelFeedbackItem[] {
  const items: DuelFeedbackItem[] = [];
  let nextId = startingId;
  for (const event of events) {
    if (event.kind === 'damage') {
      const kind: DuelFeedbackKind = event.isCritical
        ? 'critical'
        : event.isReduced
          ? 'reduced'
          : 'damage';
      const prefix = event.isCritical ? '爆擊 ' : event.isReduced ? '減傷 ' : '';
      items.push({
        id: nextId,
        fighterId: event.targetId,
        kind,
        text: `${prefix}−${formatInteger(event.amount)}`,
      });
      nextId += 1;
    } else if (event.kind === 'missed') {
      items.push({
        id: nextId,
        fighterId: event.targetId,
        kind: 'missed',
        text: '落空',
      });
      nextId += 1;
    } else if (event.kind === 'healed') {
      items.push({
        id: nextId,
        fighterId: event.targetId,
        kind: 'healed',
        text: `+${formatInteger(event.amount)}`,
      });
      nextId += 1;
    } else if (event.kind === 'defending') {
      items.push({
        id: nextId,
        fighterId: event.fighterId,
        kind: 'defend',
        text: '防禦',
      });
      nextId += 1;
    } else if (event.kind === 'party-protected') {
      items.push({
        id: nextId,
        fighterId: event.sourceId,
        kind: 'protect',
        text: formatWording(content, 'duel-protect-feedback', {}),
      });
      nextId += 1;
    }
  }
  return items;
}
