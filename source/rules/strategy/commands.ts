import { activeReport } from './scouting.ts';
import { adventureRejection } from './adventure-commands.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { StrategyCheck, StrategyCommand, StrategyState } from '../../contracts/strategy.ts';
import { attackersOf, available, campaign, faction, targets } from './forces.ts';
import { calculatePersuasionGold } from './economy.ts';
import { freeSeats, owns } from './provinces.ts';
import { quoteReplenishment } from './replenishment.ts';
import { retreatRejection } from './retreat.ts';
import { calculateSiegeLimit, isGarrison, listAbleDefenders } from './siege.ts';
import { listStationable } from './stationing.ts';
import { formatWording } from '../../content/wording.ts';

const siegePhases = {
  'choose-defenders': 'choosing-defenders', 'abandon-province': 'choosing-defenders',
  'send-team': 'choosing-team', withdraw: 'choosing-team', retreat: 'choosing-retreat',
} as const;

type SiegeCommand = Extract<StrategyCommand, { kind: keyof typeof siegePhases }>;

function isSiegeCommand(command: StrategyCommand): command is SiegeCommand {
  return Object.hasOwn(siegePhases, command.kind);
}

function teamRejection(teams: string[][], content: GameContent) {
  const size = content.battleSettings.maximumUnitsPerSide;
  const { maximumSiegeTeams } = campaign(content).settings;
  if (teams.length > maximumSiegeTeams) return '最多只能編成 ' + maximumSiegeTeams + ' 隊。';
  if (teams.some(team => !team.length || team.length > size)) return formatWording(content, 'rule-team-size', { size: String(size) });
  const officerIds = teams.flat();
  if (new Set(officerIds).size !== officerIds.length) return formatWording(content, 'rule-officer-repeated');
}

function siegeRejection(state: StrategyState, command: SiegeCommand, content: GameContent) {
  const siege = state.pendingBattle!;
  const player = campaign(content).scenario.playerFactionId;
  if (command.kind === 'retreat') return retreatRejection(state, command.choices, content);
  if (command.kind === 'withdraw') return siege.attackerFactionId === player ? undefined : formatWording(content, 'rule-defender-cannot-withdraw');
  if (command.kind === 'send-team') {
    const teams = siege.playerSide === 'attacker' ? siege.attackerTeams : siege.defenderTeams;
    const team = teams[command.teamIndex];
    if (team && isGarrison(team) && teams.some(entry => !entry.isDefeated && entry !== team)) return formatWording(content, 'rule-garrison-waits');
    return !team || team.isDefeated ? '這一隊不能上場。' : undefined;
  }
  if (command.kind === 'abandon-province') return;
  const able = listAbleDefenders(state, siege.provinceId);
  const chosen = command.teams.flat();
  if (chosen.some(id => !able.includes(id))) return formatWording(content, 'rule-officer-cannot-fight');
  if (chosen.length < able.length) return formatWording(content, 'rule-all-defenders-needed');
  return able.length ? teamRejection(command.teams, content) : formatWording(content, 'rule-no-defenders');
}

function rejection(state: StrategyState, command: StrategyCommand, content: GameContent) {
  if (state.outcome || state.phase === 'finished') return '遊戲已結束。';
  if (!content.campaign) return '戰略內容無法使用。';
  const { scenario, settings } = campaign(content);
  const player = scenario.playerFactionId;
  const { gold } = faction(state, player);
  if (command.kind === 'record-choice') return adventureRejection(state, command, content);
  const isEmergency = command.kind === 'replenish' && state.phase === 'choosing-defenders';
  const phase = isSiegeCommand(command) ? siegePhases[command.kind] : 'player-actions';
  if (!isEmergency && state.phase !== phase) return '目前階段無法執行此指令。';
  if (isSiegeCommand(command)) return siegeRejection(state, command, content);
  if (command.kind === 'end-turn') return;
  if (command.kind === 'scout') {
    const province = state.provinces.find(entry => entry.provinceId === command.provinceId);
    if (!province) return formatWording(content, 'rule-land-missing');
    if (province.factionId === player) return formatWording(content, 'rule-scout-own-land');
    if (activeReport(state, command.provinceId)) return formatWording(content, 'rule-scouted-already');
    if (state.actionPoints <= 0) return '行動點數不足。';
    if (gold < settings.scoutingGold) return '金錢不足，無法偵查。';
    return;
  }
  if (command.kind === 'replenish') {
    const entry = state.officers.find(value => value.officerId === command.officerId);
    if (entry?.status !== 'serving' || entry.factionId !== player) return formatWording(content, 'rule-replenish-own-officer');
    if (isEmergency && entry.availableFromTurn > state.turn) return formatWording(content, 'rule-resting-emergency');
    if (isEmergency && entry.locationProvinceId !== state.pendingBattle!.provinceId) return formatWording(content, 'rule-emergency-defender');
    if (!Number.isInteger(command.troops) || command.troops <= 0) return '補兵人數必須是正整數。';
    if (command.troops > entry.troopLimit - entry.troops) return '補兵人數超過缺額。';
    if (gold < quoteReplenishment(state, command.officerId, command.troops, content).gold) return '金錢不足，無法補兵。';
    return;
  }
  if (command.kind === 'station') {
    const { officerIds, provinceId } = command;
    if (!officerIds.length) return formatWording(content, 'rule-choose-stationed');
    if (new Set(officerIds).size !== officerIds.length) return formatWording(content, 'rule-officer-repeated');
    const isFree = (id: string) => state.officers.some(entry => entry.officerId === id && entry.status === 'serving' &&
      entry.factionId === player && !entry.hasActed && entry.availableFromTurn <= state.turn);
    if (!officerIds.every(isFree)) return formatWording(content, 'rule-station-unavailable');
    if (!owns(state, player, provinceId)) return formatWording(content, 'rule-station-own-land');
    if (!listStationable(state, officerIds, content).includes(provinceId)) return formatWording(content, 'rule-station-connected');
    if (freeSeats(state, provinceId, content) < officerIds.length) return formatWording(content, 'rule-seats-short');
    return;
  }
  if (command.kind !== 'attack' && command.kind !== 'construct' && command.kind !== 'persuade' &&
      command.kind !== 'train' && command.kind !== 'search-talent') {
    return adventureRejection(state, command, content);
  }
  if (state.actionPoints <= 0) return '行動點數不足。';
  if (command.kind === 'attack') {
    const { provinceId, teams } = command;
    if (!targets(state, player, content).some(entry => entry.provinceId === provinceId)) return formatWording(content, 'rule-attack-neighbor');
    const siegeLimit = calculateSiegeLimit(state, content);
    if (state.siegesThisTurn >= siegeLimit) return formatWording(content, 'rule-siege-limit', { count: String(siegeLimit) });
    if (!teams.length) return '請至少編成一隊。';
    const problem = teamRejection(teams, content);
    if (problem) return problem;
    const choices = attackersOf(state, player, provinceId, content).map(entry => entry.officerId);
    if (!teams.flat().every(id => choices.includes(id))) return formatWording(content, 'rule-attacker-stationed');
    if (state.actionPoints < teams.length) return '行動點數不足，每派一隊需要 1 點。';
    return;
  }
  const entry = available(state, player).find(value => value.officerId === command.officerId);
  if (!entry) return formatWording(content, 'rule-choose-active-officer');
  if (command.kind === 'train') {
    if (entry.level >= settings.maximumLevel) return formatWording(content, 'rule-level-limit');
    if (gold < settings.trainingGold) return '金錢不足，無法鍛鍊。';
    return;
  }
  if (command.kind === 'construct') {
    if (gold < settings.constructionGold) return '金錢不足，無法建設。';
    return;
  }
  if (command.kind === 'search-talent') {
    if (!state.provinces.some(entry => entry.provinceId === command.provinceId && entry.factionId === player)) {
      return formatWording(content, 'rule-search-own-land');
    }
    if (entry.locationProvinceId !== command.provinceId) return formatWording(content, 'rule-search-stationed-land');
    if (!state.officers.some(entry => entry.status === 'free' && entry.locationProvinceId === command.provinceId)) {
      return formatWording(content, 'rule-no-talent');
    }
    return;
  }
  const captive = state.officers.find(value => value.officerId === command.captiveId);
  if (captive?.status !== 'captive' || captive.factionId !== player) return '請選擇我方俘虜。';
  if (gold < calculatePersuasionGold(entry, content)) return '金錢不足，無法勸誘。';
}

export function checkCommand(state: StrategyState, command: StrategyCommand, content: GameContent): StrategyCheck {
  const reason = rejection(state, command, content);
  return reason ? { isAllowed: false, reason } : { isAllowed: true };
}
