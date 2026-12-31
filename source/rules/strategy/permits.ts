import type { GameContent } from '../../contracts/content.ts';
import type { StrategyState, StrategyStep } from '../../contracts/strategy.ts';
import { available, campaign, defendersOf, officer, rank } from './forces.ts';
import { gainExperience } from './experience.ts';
import { itemEffect } from './inventory.ts';
import { neighbors, owns } from './provinces.ts';
import { formatWording } from '../../content/wording.ts';

const format = (value: number) => value.toLocaleString('zh-TW');

function findPermitTarget(state: StrategyState, officerId: string, content: GameContent) {
  const { factionId, locationProvinceId } = officer(state, officerId);
  const enemies = neighbors(locationProvinceId, content).filter(id => !owns(state, factionId, id))
    .flatMap(id => defendersOf(state, id));
  return rank(enemies, content, 1)[0];
}

export function listPermitObstacles(state: StrategyState, officerId: string, content: GameContent) {
  const entry = officer(state, officerId);
  const effect = itemEffect(content, entry.equipment.specialItemId);
  if (!content.adventure || effect?.kind !== 'battle-permit') return ['未裝備作戰許可證'];
  const { permitMinimumTroops } = content.adventure.settings;
  const obstacles: string[] = [];
  if (!entry.equipment.isPermitEnabled) obstacles.push('目前已停用');
  if (entry.availableFromTurn > state.turn) obstacles.push(formatWording(content, 'rule-officer-resting', { turn: String(entry.availableFromTurn) }));
  if (entry.hasActed) obstacles.push('本回合已行動');
  if (entry.troops <= permitMinimumTroops) {
    obstacles.push(`兵力需超過 ${format(permitMinimumTroops)} 人（目前 ${format(entry.troops)} 人）`);
  }
  if (effect.troopTypeId !== entry.troopTypeId) {
    const required = content.troopTypes.find(type => type.id === effect.troopTypeId)?.name ?? effect.troopTypeId;
    obstacles.push(`兵種不相符（需${required}）`);
  }
  if (!findPermitTarget(state, officerId, content)) obstacles.push(formatWording(content, 'rule-no-permit-target'));
  return obstacles;
}

export function triggerPermits(step: StrategyStep, content: GameContent) {
  if (!content.adventure) return;
  const { state, events } = step;
  const { settings } = content.adventure;
  const player = campaign(content).scenario.playerFactionId;
  for (const entry of available(state, player)) {
    if (listPermitObstacles(state, entry.officerId, content).length) continue;
    const target = officer(state, findPermitTarget(state, entry.officerId, content)!.officerId);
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
