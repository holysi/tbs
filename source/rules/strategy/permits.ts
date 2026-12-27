import type { GameContent } from '../../contracts/content.ts';
import type { StrategyStep } from '../../contracts/strategy.ts';
import { available, campaign, officer, strongest, targets } from './forces.ts';
import { gainExperience } from './experience.ts';
import { itemEffect } from './inventory.ts';

export function triggerPermits(step: StrategyStep, content: GameContent) {
  if (!content.adventure) return;
  const { state, events } = step;
  const { settings } = content.adventure;
  const player = campaign(content).scenario.playerFactionId;
  const enemies = new Set(targets(state, player, content).map(entry => entry.factionId));
  for (const entry of available(state, player)) {
    const effect = itemEffect(content, entry.equipment.specialItemId);
    if (!entry.equipment.isPermitEnabled || entry.troops <= settings.permitMinimumTroops ||
        effect?.kind !== 'battle-permit' || effect.troopTypeId !== entry.troopTypeId) continue;
    const best = [...enemies].flatMap(enemy => strongest(state, enemy, content, 1))
      .sort((first, second) => second.strength - first.strength)[0];
    if (!best) continue;
    const target = officer(state, best.officerId);
    const targetTroopsLost = Math.floor(target.troops * settings.permitEnemyLossShare);
    const ownTroopsLost = Math.floor(entry.troops * settings.permitOwnLossShare);
    target.troops -= targetTroopsLost;
    entry.troops -= ownTroopsLost;
    entry.hasActed = true;
    events.push({ kind: 'permit-triggered', officerId: entry.officerId,
      targetOfficerId: target.officerId, targetTroopsLost, ownTroopsLost });
    gainExperience(step, entry, settings.permitExperience, content);
  }
}
