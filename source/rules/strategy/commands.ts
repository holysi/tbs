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
  if (teams.some(team => !team.length || team.length > size)) return '每隊請指派一至' + size + '名武將。';
  const officerIds = teams.flat();
  if (new Set(officerIds).size !== officerIds.length) return '不可重複指派武將。';
}

function siegeRejection(state: StrategyState, command: SiegeCommand, content: GameContent) {
  const siege = state.pendingBattle!;
  const player = campaign(content).scenario.playerFactionId;
  if (command.kind === 'retreat') return retreatRejection(state, command.choices, content);
  if (command.kind === 'withdraw') return siege.attackerFactionId === player ? undefined : '守城方不能撤退。';
  if (command.kind === 'send-team') {
    const teams = siege.playerSide === 'attacker' ? siege.attackerTeams : siege.defenderTeams;
    const team = teams[command.teamIndex];
    if (team && isGarrison(team) && teams.some(entry => !entry.isDefeated && entry !== team)) return '武將全部敗退後，守備隊才會上場。';
    return !team || team.isDefeated ? '這一隊不能上場。' : undefined;
  }
  if (command.kind === 'abandon-province') return;
  const able = listAbleDefenders(state, siege.provinceId);
  const chosen = command.teams.flat();
  if (chosen.some(id => !able.includes(id))) return '所選武將無法出戰。';
  if (chosen.length < able.length) return '城裡能打的武將都要編入隊伍。';
  return able.length ? teamRejection(command.teams, content) : '城裡沒有能打的武將。';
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
    if (!province) return '領國不存在。';
    if (province.factionId === player) return '不能偵查我方領國。';
    if (activeReport(state, command.provinceId)) return '此領國的情報仍然有效。';
    if (state.actionPoints <= 0) return '行動點數不足。';
    if (gold < settings.scoutingGold) return '金錢不足，無法偵查。';
    return;
  }
  if (command.kind === 'replenish') {
    const entry = state.officers.find(value => value.officerId === command.officerId);
    if (entry?.status !== 'serving' || entry.factionId !== player) return '只能為我方在役武將補兵。';
    if (isEmergency && entry.availableFromTurn > state.turn) return '休養中的武將無法緊急補兵。';
    if (isEmergency && entry.locationProvinceId !== state.pendingBattle!.provinceId) return '只能為守城的武將緊急補兵。';
    if (!Number.isInteger(command.troops) || command.troops <= 0) return '補兵人數必須是正整數。';
    if (command.troops > entry.troopLimit - entry.troops) return '補兵人數超過缺額。';
    if (gold < quoteReplenishment(state, command.officerId, command.troops, content).gold) return '金錢不足，無法補兵。';
    return;
  }
  if (command.kind === 'station') {
    const { officerIds, provinceId } = command;
    if (!officerIds.length) return '請選擇要派駐的武將。';
    if (new Set(officerIds).size !== officerIds.length) return '不可重複指派武將。';
    const isFree = (id: string) => state.officers.some(entry => entry.officerId === id && entry.status === 'serving' &&
      entry.factionId === player && !entry.hasActed && entry.availableFromTurn <= state.turn);
    if (!officerIds.every(isFree)) return '所選武將目前無法派駐。';
    if (!owns(state, player, provinceId)) return '只能派駐到我方領國。';
    if (!listStationable(state, officerIds, content).includes(provinceId)) return '只能派駐到以我方領國相連的其他城。';
    if (freeSeats(state, provinceId, content) < officerIds.length) return '這座城的武將空位不足。';
    return;
  }
  if (command.kind !== 'attack' && command.kind !== 'construct' && command.kind !== 'persuade' &&
      command.kind !== 'train' && command.kind !== 'search-talent') {
    return adventureRejection(state, command, content);
  }
  if (state.actionPoints <= 0) return '行動點數不足。';
  if (command.kind === 'attack') {
    const { provinceId, teams } = command;
    if (!targets(state, player, content).some(entry => entry.provinceId === provinceId)) return '只能進攻相鄰的敵方領國。';
    const siegeLimit = calculateSiegeLimit(state, content);
    if (state.siegesThisTurn >= siegeLimit) return '這回合最多攻城 ' + siegeLimit + ' 次。';
    if (!teams.length) return '請至少編成一隊。';
    const problem = teamRejection(teams, content);
    if (problem) return problem;
    const choices = attackersOf(state, player, provinceId, content).map(entry => entry.officerId);
    if (!teams.flat().every(id => choices.includes(id))) return '只能派駐守相鄰領國、可行動的武將出戰。';
    if (state.actionPoints < teams.length) return '行動點數不足，每派一隊需要 1 點。';
    return;
  }
  const entry = available(state, player).find(value => value.officerId === command.officerId);
  if (!entry) return '請指派可行動的我方武將。';
  if (command.kind === 'train') {
    if (entry.level >= settings.maximumLevel) return '武將已達等級上限。';
    if (gold < settings.trainingGold) return '金錢不足，無法鍛鍊。';
    return;
  }
  if (command.kind === 'construct') {
    if (gold < settings.constructionGold) return '金錢不足，無法建設。';
    return;
  }
  if (command.kind === 'search-talent') {
    if (!state.provinces.some(entry => entry.provinceId === command.provinceId && entry.factionId === player)) {
      return '只能在我方領國尋才。';
    }
    if (entry.locationProvinceId !== command.provinceId) return '武將只能在駐守的領國尋才。';
    if (!state.officers.some(entry => entry.status === 'free' && entry.locationProvinceId === command.provinceId)) {
      return '這裡目前沒有在野人才。';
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
