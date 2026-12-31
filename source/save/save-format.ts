import { calculateTroopLimit } from '../rules/strategy/economy.ts';
import { createOfficers } from '../rules/strategy/create-campaign.ts';
import { adventureDefaults, officerDefaults } from '../rules/strategy/adventure-defaults.ts';
import { musterMilitia } from '../rules/strategy/provinces.ts';
import type { GameContent } from '../contracts/content.ts';
import type { StrategyState } from '../contracts/strategy.ts';
import { isRecord } from '../content/validation.ts';
import { addStationFields, assignStations, calculateStartingReserves } from './station-upgrade.ts';
import { stateFields } from './state-fields.ts';
import { selectScenario } from '../content/select-scenario.ts';
import { formatWording } from '../content/wording.ts';

function checksum(data: object) {
  let hash = 2166136261;
  for (const byte of new TextEncoder().encode(JSON.stringify(data))) {
    hash = Math.imul(hash ^ byte, 16777619);
  }
  return hash >>> 0;
}

export function encode(state: StrategyState, note: string, savedAt: string, content: GameContent) {
  const data = {
    formatVersion: 7, contentId: content.id, contentVersion: content.formatVersion,
    contentRevision: content.revision, savedAt, note: Array.from(note.trim()).slice(0, 60).join('').trimEnd(), state,
  };
  return JSON.stringify({ ...data, checksum: checksum(data) });
}

export function isIntact(text: string) {
  try {
    const value: unknown = JSON.parse(text);
    if (!isRecord(value)) return false;
    const { checksum: stored, ...data } = value;
    return checksum(data) === stored;
  } catch {
    return false;
  }
}

export function belongsTo(text: string, contentId: string) {
  return new RegExp('"contentId"\\s*:\\s*"' + contentId + '"').test(text);
}

function describeRevision(revision: unknown, content: GameContent) {
  if (typeof revision !== 'number' || revision === content.revision) return '';
  return `。此存檔建立於內容第 ${revision} 版，目前是第 ${content.revision} 版`;
}

function updateTroopLimits(state: StrategyState, content: GameContent) {
  const player = content.campaign!.scenario.playerFactionId;
  for (const entry of state.officers) {
    if (entry.isAnonymous) continue;
    const character = content.characters.find(value => value.id === entry.officerId);
    if (!character) continue;
    const limit = calculateTroopLimit(character.leadership, entry.level, content);
    const servingPlayer = entry.status === 'serving' && entry.factionId === player;
    entry.troopLimit = servingPlayer ? Math.max(entry.troopLimit, limit) : limit;
    if (servingPlayer || entry.status === 'free' || entry.status === 'captive') {
      entry.troops = Math.min(entry.troops, entry.troopLimit);
    }
  }
}

function addMissingOfficers(state: StrategyState, content: GameContent, isExpanded: boolean) {
  const existing = new Set(state.officers.map(entry => entry.officerId));
  const defeated = new Set(state.factions.filter(entry => entry.isDefeated).map(entry => entry.factionId));
  const { officers } = createOfficers(content, state.randomState);
  const placed = new Map(officers.filter(entry => entry.status !== 'absent' && !defeated.has(entry.factionId))
    .map(entry => [entry.officerId, entry]));
  if (isExpanded) state.officers = state.officers.map(entry =>
    entry.status === 'absent' ? placed.get(entry.officerId) ?? entry : entry);
  state.officers.push(...officers.filter(entry =>
    !entry.isAnonymous && !existing.has(entry.officerId) && !defeated.has(entry.factionId)));
}

function addMissingProvinces(state: StrategyState, content: GameContent) {
  const { provinces, startingFactions } = content.campaign!.scenario;
  const existing = new Map(state.provinces.map(entry => [entry.provinceId, entry.factionId]));
  if (state.outcome || provinces.every(({ id }) => existing.has(id))) return false;
  const known = new Set(state.factions.map(entry => entry.factionId));
  state.factions.push(...startingFactions.filter(entry => !known.has(entry.factionId))
    .map(({ factionId, gold, power }) => ({ factionId, gold, power, isDefeated: false, capitalProvinceId: '' })));
  const defeated = new Set(state.factions.filter(entry => entry.isDefeated).map(entry => entry.factionId));
  const missing = provinces.filter(({ id }) => !existing.has(id));
  for (const { id, neighborIds } of missing) {
    const original = startingFactions.find(entry => entry.provinceIds.includes(id))!.factionId;
    const conquered = neighborIds.find(neighbor => existing.has(neighbor));
    const factionId = defeated.has(original) && conquered ? existing.get(conquered)! : original;
    if (defeated.has(factionId)) state.factions.find(entry => entry.factionId === factionId)!.isDefeated = false;
    state.provinces.push({ provinceId: id, factionId, reserves: calculateStartingReserves(id, content) });
  }
  return true;
}

export function decode(text: string, work: GameContent) {
  if (!work.campaign) return { reason: '缺少戰略內容，無法使用存檔' };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { reason: '存檔不是合法的 JSON' };
  }
  if (!isRecord(value)) return { reason: '存檔格式錯誤' };
  const { checksum: stored, ...data } = value;
  if (checksum(data) !== stored) return { reason: '存檔檢查碼不符，資料已損壞' };
  if (typeof data.formatVersion !== 'number' || ![1, 2, 3, 4, 5, 6, 7].includes(data.formatVersion)) return { reason: '不支援此存檔格式版本' };
  if (data.contentId !== work.id) return { reason: '內容包代號不符' };
  if (data.contentVersion !== work.formatVersion) return { reason: '內容包版本不符' };
  const content = work.scenarios ? selectScenario(work, isRecord(data.state) ? data.state.scenarioId : '') : work;
  if (!content) return { reason: '找不到存檔使用的劇本' };
  const { savedAt, note } = data;
  if (typeof savedAt !== 'string' || !savedAt.trim() || typeof note !== 'string' ||
      note !== note.trim() || Array.from(note).length > 60) return { reason: '存檔時間或備註格式錯誤' };
  if (data.formatVersion < 4 && isRecord(data.state) && Array.isArray(data.state.officers)) {
    const officers = data.state.officers.map((entry: unknown) => {
      if (!isRecord(entry)) return entry;
      const { personalSkillId, ...previous } = entry;
      const character = content.characters.find(value => value.id === entry.officerId);
      const known = character?.personalSkills.some(value => value.personalSkillId === personalSkillId);
      return { ...previous, ...(data.formatVersion === 3 ? {} : { locationProvinceId: '', isRoaming: false }),
        ...(data.formatVersion === 1 ? officerDefaults() : {}),
        learnedSkillIds: personalSkillId && !known ? [personalSkillId] : [] };
    });
    data.state = { ...data.state, ...(data.formatVersion === 1 ? adventureDefaults() : {}), officers };
  }
  if (data.formatVersion < 6 && isRecord(data.state)) {
    data.state = { ...data.state, scoutedProvinces: [] };
  }
  if (data.formatVersion < 7 && isRecord(data.state)) data.state = addStationFields(data.state);
  if (isRecord(data.state) && isRecord(data.state.pendingBattle) && data.state.pendingBattle.militia === undefined) {
    const { pendingBattle } = data.state;
    data.state = { ...data.state, pendingBattle: { ...pendingBattle, militia: musterMilitia(String(pendingBattle.provinceId), content) } };
  }
  let reason = '';
  const state = stateFields(content)(data.state, (field, message) => {
    reason ||= `存檔欄位 ${field} 錯誤，${message}`;
  }, 'state');
  if (!state || reason) return { reason: reason + describeRevision(data.contentRevision, content) };
  const names = new Map(content.characters.map(entry => [entry.id, entry.name]));
  const removed = state.officers.find(entry => !entry.isAnonymous && entry.status !== 'absent' && !names.has(entry.officerId));
  if (removed) return { reason: formatWording(content, 'save-officer-removed', { name: removed.name }) + describeRevision(data.contentRevision, content) };
  state.officers = state.officers.filter(entry => entry.isAnonymous || names.has(entry.officerId))
    .map(entry => entry.isAnonymous ? entry : { ...entry, name: names.get(entry.officerId)! });
  if (data.formatVersion < 6) {
    updateTroopLimits(state, content);
  }
  const isLegacy = data.formatVersion < 7;
  if (isLegacy) for (const entry of state.provinces) entry.reserves = calculateStartingReserves(entry.provinceId, content);
  const isExpanded = addMissingProvinces(state, content);
  if (isExpanded || data.formatVersion < 6) addMissingOfficers(state, content, isExpanded);
  if (isLegacy || isExpanded) assignStations(state, content, isLegacy);
  return { state, savedAt, note, content };
}
