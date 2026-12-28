import { activeReport } from './scouting.ts';
import { adventureRejection } from './adventure-commands.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { StrategyCheck, StrategyCommand, StrategyState } from '../../contracts/strategy.ts';
import { available, defenders, campaign, faction, targets } from './forces.ts';
import { calculatePersuasionGold, calculateReplenishGold } from './economy.ts';

function rejection(state: StrategyState, command: StrategyCommand, content: GameContent) {
  if (state.outcome || state.phase === 'finished') return '遊戲已結束。';
  if (!content.campaign) return '戰略內容無法使用。';
  const { scenario, settings } = campaign(content);
  const player = scenario.playerFactionId;
  const { gold } = faction(state, player);
  if (command.kind === 'record-choice') return adventureRejection(state, command, content);
  const defending = command.kind === 'choose-defenders';
  const isEmergency = command.kind === 'replenish' && state.phase === 'choosing-defenders';
  if (defending || isEmergency ? state.phase !== 'choosing-defenders' : state.phase !== 'player-actions') {
    return '目前階段無法執行此指令。';
  }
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
    if (!Number.isInteger(command.troops) || command.troops <= 0) return '補兵人數必須是正整數。';
    if (command.troops > entry.troopLimit - entry.troops) return '補兵人數超過缺額。';
    if (gold < calculateReplenishGold(command.troops, content, isEmergency)) return '金錢不足，無法補兵。';
    return;
  }
  if (!defending && command.kind !== 'attack' && command.kind !== 'construct' && command.kind !== 'persuade' &&
      command.kind !== 'train' && command.kind !== 'search-talent') {
    return adventureRejection(state, command, content);
  }
  if (!defending && state.actionPoints <= 0) return '行動點數不足。';
  const choices = defending ? defenders(state, player) : available(state, player);
  if (defending || command.kind === 'attack') {
    const { officerIds } = command;
    const maximum = content.battleSettings.maximumUnitsPerSide;
    if ((!defending && !officerIds.length) || officerIds.length > maximum) return '請指派一至' + maximum + '名武將。';
    if (new Set(officerIds).size !== officerIds.length) return '不可重複指派武將。';
    if (officerIds.some(id => !choices.some(entry => entry.officerId === id))) return '所選武將無法出戰。';
    if (!defending && !targets(state, player, content).some(entry => entry.provinceId === command.provinceId)) {
      return '只能進攻相鄰的敵方領國。';
    }
    return;
  }
  const entry = choices.find(value => value.officerId === command.officerId);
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
