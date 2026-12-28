import type { GameContent } from '../source/contracts/content.ts';
import type { StrategyCommand, StrategyEngine, StrategyState } from '../source/contracts/strategy.ts';
import { redeploy } from '../source/rules/strategy/enemy-stationing.ts';
import { describeGarrison } from '../source/rules/strategy/garrison.ts';
import { available, calculateStrength, sumStrength } from '../source/rules/strategy/forces.ts';

export const playStyles = {
  eager: '一有勝算就進攻',
  patient: '先內政後收割',
  massed: '全軍集中在一座城進攻',
} as const;

export type PlayStyle = keyof typeof playStyles;

const acceptableIncomeShare = 0.8;
const enoughAdvantage = 1.05;
const patientRivalCount = 2;
const patientWaitingTurns = 20;
const wantedOfficerCount = 20;
const wantedPowerShare = 1;
const hopelessShare = 0.5;

export function createCampaignPlayer(engine: StrategyEngine, content: GameContent, style: PlayStyle) {
  const { scenario } = content.campaign!;
  const { cityDefenseShare } = content.campaign!.settings;
  const player = scenario.playerFactionId;
  const teamSize = content.battleSettings.maximumUnitsPerSide;
  const isAllowed = (state: StrategyState, command: StrategyCommand) => engine.checkCommand(state, command, content).isAllowed;
  const measure = (state: StrategyState, ids: string[]) =>
    sumStrength(state.officers.filter(entry => ids.includes(entry.officerId)), content);

  const measureGarrison = (state: StrategyState, provinceId: string) =>
    calculateStrength(describeGarrison(state, provinceId, content), content);

  function defend(state: StrategyState): StrategyCommand {
    const choices = engine.listDefenderChoices(state, content).map(entry => entry.officerId);
    const [wounded] = engine.planReplenishment(state, content, choices).items;
    if (wounded) return { kind: 'replenish', officerId: wounded.officerId, troops: wounded.troops };
    const able = engine.listDefenderChoices(state, content).filter(entry => !entry.needsTroops).map(entry => entry.officerId);
    return able.length ? { kind: 'choose-defenders', teams: engine.suggestTeams(state, able, content) } : { kind: 'abandon-province' };
  }

  function continueSiege(state: StrategyState): StrategyCommand {
    const { ownTeams, enemyTeams, playerSide } = engine.viewSiege(state, content);
    const count = (teams: typeof ownTeams) => teams.reduce((sum, team) => sum + (team.troops ?? 0), 0);
    if (playerSide === 'attacker' && count(ownTeams) < count(enemyTeams) * hopelessShare) return { kind: 'withdraw' };
    return { kind: 'send-team', teamIndex: ownTeams.findIndex(team => team.isNext), isDelegated: true };
  }

  function equip(state: StrategyState): StrategyCommand | undefined {
    const items = content.adventure?.items ?? [];
    for (const item of items.filter(entry => ['equipment', 'army-equipment', 'permit'].includes(entry.category))) {
      const slot = item.category === 'equipment' ? 'singleItemId' : 'specialItemId';
      const wearer = state.officers.find(entry => !entry.equipment[slot] && isAllowed(
        { ...state, inventory: [{ itemId: item.id, count: 1 }] }, { kind: 'equip', itemId: item.id, officerId: entry.officerId }));
      if (!wearer) continue;
      if (state.inventory.some(entry => entry.itemId === item.id)) {
        return { kind: 'equip', itemId: item.id, officerId: wearer.officerId };
      }
      const isTemporary = item.effect.kind === 'equip-abilities' && !item.effect.isPermanent;
      const purchase = { kind: 'buy-item', itemId: item.id, currency: 'spirit-stone' } as const;
      if (isTemporary && isAllowed(state, purchase)) return purchase;
    }
    return undefined;
  }

  function strengthenEconomy(state: StrategyState): StrategyCommand | undefined {
    const { power, totalCost } = engine.summarizeFaction(state, player, content);
    if (power >= totalCost * wantedPowerShare) return undefined;
    return available(state, player).sort((first, second) => second.strategy.construction - first.strategy.construction)
      .map(entry => ({ kind: 'construct', officerId: entry.officerId } as const)).find(command => isAllowed(state, command));
  }

  function canSpend(state: StrategyState, gold: number) {
    const { isCostExceeded } = engine.summarizeFaction(state, player, content);
    const savings = isCostExceeded ? content.campaign!.settings.constructionGold : 0;
    return state.factions.find(entry => entry.factionId === player)!.gold - gold >= savings;
  }

  function isWaiting(state: StrategyState) {
    const rivals = state.factions.filter(entry => entry.factionId !== player && !entry.isDefeated).length;
    return style === 'patient' && rivals > patientRivalCount && state.turn < patientWaitingTurns;
  }

  function assault(state: StrategyState): StrategyCommand | undefined {
    if (isWaiting(state) || state.siegesThisTurn >= engine.calculateSiegeLimit(state, content)) return undefined;
    const prospects = engine.listAttackableProvinceIds(state, content).map(provinceId => {
      const ids = engine.listAttackerIds(state, provinceId, content);
      const guards = style === 'massed' ? new Set<string>() : chooseGuards(state, ids);
      const teams = engine.suggestTeams(state, ids.filter(id => !guards.has(id)), content).slice(0, state.actionPoints);
      return { provinceId, teams, strength: measure(state, teams.flat()), report: engine.inspectProvince(state, provinceId, content) };
    }).filter(entry => entry.teams.length);
    const unseen = prospects.sort((first, second) => second.strength - first.strength).find(entry => !entry.report);
    if (unseen && state.actionPoints > 2 && isAllowed(state, { kind: 'scout', provinceId: unseen.provinceId })) {
      return { kind: 'scout', provinceId: unseen.provinceId };
    }
    const [best] = prospects.flatMap(({ report, provinceId, ...entry }) => report ?
      [{ ...entry, provinceId, defence: (report.strength + measureGarrison(state, provinceId)) / (1 - cityDefenseShare) }] : [])
      .filter(entry => entry.strength >= entry.defence * enoughAdvantage)
      .sort((first, second) => first.defence / first.strength - second.defence / second.strength);
    if (!best) return undefined;
    const teams = [...best.teams];
    while (teams.length > 1 && measure(state, teams.slice(0, -1).flat()) >= best.defence * 2) teams.pop();
    return { kind: 'attack', provinceId: best.provinceId, teams };
  }

  function chooseGuards(state: StrategyState, attackerIds: string[]) {
    const guards = new Set<string>();
    const attackers = state.officers.filter(entry => attackerIds.includes(entry.officerId));
    for (const provinceId of new Set(attackers.map(entry => entry.locationProvinceId))) {
      const local = attackers.filter(entry => entry.locationProvinceId === provinceId).sort((first, second) => first.troops - second.troops);
      if (local.length > teamSize / 2) guards.add(local[0]!.officerId);
    }
    return guards;
  }

  function relocate(state: StrategyState): StrategyCommand | undefined {
    const next = structuredClone(state);
    if (style === 'massed') return gatherAll(state);
    redeploy(next, player, available(next, player), content);
    for (const { officerId, destinationProvinceId } of next.officers) {
      const command: StrategyCommand = { kind: 'station', provinceId: destinationProvinceId, officerIds: [officerId] };
      if (destinationProvinceId && isAllowed(state, command)) return command;
    }
    return undefined;
  }

  function gatherAll(state: StrategyState): StrategyCommand | undefined {
    const attackable = engine.listAttackableProvinceIds(state, content);
    const [base] = state.provinces.filter(entry => entry.factionId === player)
      .map(entry => engine.summarizeProvince(state, entry.provinceId, content))
      .filter(entry => scenario.provinces.find(({ id }) => id === entry.provinceId)!.neighborIds.some(id => attackable.includes(id)))
      .sort((first, second) => second.officerIds.length + second.arrivingOfficerIds.length -
        first.officerIds.length - first.arrivingOfficerIds.length || second.officerSeats - first.officerSeats);
    if (!base) return undefined;
    return available(state, player).map((entry): StrategyCommand => ({ kind: 'station', provinceId: base.provinceId, officerIds: [entry.officerId] }))
      .find(command => isAllowed(state, command));
  }

  function develop(state: StrategyState): StrategyCommand | undefined {
    const idle = available(state, player).sort((first, second) => second.troops - first.troops);
    if (!idle.length) return undefined;
    const { isCostExceeded, incomeShare } = engine.summarizeFaction(state, player, content);
    const builders = [...idle].sort((first, second) => second.strategy.construction - first.strategy.construction);
    const negotiators = [...idle].sort((first, second) => second.strategy.negotiation - first.strategy.negotiation);
    const serving = state.officers.filter(entry => entry.factionId === player && entry.status === 'serving').length;
    const isRecruiting = incomeShare > acceptableIncomeShare && serving < wantedOfficerCount;
    const constructions = builders.map(entry => ({ kind: 'construct', officerId: entry.officerId } as const));
    const captives = state.officers.filter(entry => entry.status === 'captive').map(entry => entry.officerId);
    const partyIds = idle.slice(0, 3).map(entry => entry.officerId);
    const isRested = idle.length > state.officers.filter(entry => entry.factionId === player && entry.status === 'serving').length / 2;
    const parties = (isRested ? content.adventure?.dungeons ?? [] : []).map(dungeon =>
      ({ kind: 'enter-dungeon', dungeonId: dungeon.id, officerIds: partyIds } as const));
    const explorations = idle.flatMap(({ officerId, locationProvinceId: provinceId }) => {
      const found = state.discoveryProgress.find(entry => entry.provinceId === provinceId)?.foundCount ?? 0;
      const group = content.adventure?.discoveries.find(entry => entry.provinceId === provinceId);
      return group?.discoveries[found] ? [{ kind: 'explore', officerId, provinceId } as const] : [];
    });
    const commands: StrategyCommand[] = [
      ...(isRecruiting ? captives.map(captiveId => ({ kind: 'persuade', officerId: negotiators[0]!.officerId, captiveId } as const)) : []),
      ...(isRecruiting ? negotiators.map(entry => ({ kind: 'search-talent', officerId: entry.officerId, provinceId: entry.locationProvinceId } as const)) : []),
      ...(isCostExceeded ? constructions : []),
      ...parties,
      ...explorations,
      ...idle.map(entry => ({ kind: 'train', officerId: entry.officerId } as const)),
      ...constructions,
      ...state.officers.map(entry => ({ kind: 'interact', officerId: entry.officerId } as const)),
    ];
    return commands.find(command => isAllowed(state, command));
  }

  return function chooseAction(state: StrategyState): StrategyCommand {
    if (state.phase === 'choosing-defenders') return defend(state);
    if (state.phase === 'choosing-team') return continueSiege(state);
    if (state.phase === 'choosing-retreat') return { kind: 'retreat', choices: engine.suggestRetreat(state, content) };
    const equipment = equip(state);
    if (equipment) return equipment;
    const construction = strengthenEconomy(state);
    if (construction) return construction;
    const [wounded] = engine.planReplenishment(state, content).items;
    if (wounded && canSpend(state, wounded.gold)) return { kind: 'replenish', officerId: wounded.officerId, troops: wounded.troops };
    return assault(state) ?? relocate(state) ?? develop(state) ?? { kind: 'end-turn' };
  };
}
