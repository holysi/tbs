import { createOfficers } from '../rules/strategy/create-campaign.ts';
import { adventureDefaults, officerDefaults } from '../rules/strategy/adventure-defaults.ts';
import type { GameContent } from '../contracts/content.ts';
import type { StrategyState } from '../contracts/strategy.ts';
import { isRecord } from '../content/validation.ts';
import { stateFields } from './state-fields.ts';

function checksum(data: object) {
  let hash = 2166136261;
  for (const byte of new TextEncoder().encode(JSON.stringify(data))) {
    hash = Math.imul(hash ^ byte, 16777619);
  }
  return hash >>> 0;
}

export function encode(state: StrategyState, note: string, savedAt: string, content: GameContent) {
  const data = {
    formatVersion: 5, contentId: content.id, contentVersion: content.formatVersion,
    savedAt, note: Array.from(note.trim()).slice(0, 60).join('').trimEnd(), state,
  };
  return JSON.stringify({ ...data, checksum: checksum(data) });
}

function removeOldEnemyLimits(officers: unknown[], content: GameContent) {
  const { scenario, settings } = content.campaign!;
  const initial = createOfficers(content, 0).officers;
  return officers.map(entry => {
    if (!isRecord(entry) || typeof entry.level !== 'number') return entry;
    const original = initial.find(value => value.officerId === entry.officerId);
    const isRecruited = entry.factionId === scenario.playerFactionId && entry.status === 'serving';
    if (!original?.factionId || original.factionId === scenario.playerFactionId || isRecruited) return entry;
    return { ...entry, troopLimit: original.troopLimit + (entry.level - 1) * settings.troopLimitPerLevel };
  });
}

export function decode(text: string, content: GameContent) {
  if (!content.campaign) return { reason: '缺少戰略內容，無法使用存檔' };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { reason: '存檔不是合法的 JSON' };
  }
  if (!isRecord(value)) return { reason: '存檔格式錯誤' };
  const { checksum: stored, ...data } = value;
  if (checksum(data) !== stored) return { reason: '存檔檢查碼不符，資料已損壞' };
  if (![1, 2, 3, 4, 5].includes(Number(data.formatVersion))) return { reason: '不支援此存檔格式版本' };
  if (data.contentId !== content.id) return { reason: '內容包代號不符' };
  if (data.contentVersion !== content.formatVersion) return { reason: '內容包版本不符' };
  const { savedAt, note } = data;
  if (typeof savedAt !== 'string' || !savedAt.trim() || typeof note !== 'string' ||
      note !== note.trim() || Array.from(note).length > 60) return { reason: '存檔時間或備註格式錯誤' };
  if (data.formatVersion !== 4 && data.formatVersion !== 5 && isRecord(data.state) && Array.isArray(data.state.officers)) {
    const officers = data.state.officers.map((entry: unknown) => {
      if (!isRecord(entry)) return entry;
      const { personalSkillId, ...previous } = entry;
      const character = content.characters.find(value => value.id === entry.officerId);
      const known = character?.personalSkills.some(value => value.personalSkillId === personalSkillId);
      return { ...previous, ...(data.formatVersion === 3 ? {} : { locationProvinceId: '', isRoaming: false }),
        ...(data.formatVersion === 1 ? officerDefaults() : {}),
        learnedSkillIds: personalSkillId && !known ? [personalSkillId] : [] };
    });
    if (data.formatVersion !== 3) {
      const existing = new Set(officers.filter(isRecord).map(entry => entry.officerId));
      if (typeof data.state.randomState !== 'number') return { reason: '存檔欄位 randomState 必須是數字' };
      const initial = createOfficers(content, data.state.randomState);
      officers.push(...initial.officers.filter(entry => !entry.isAnonymous && !existing.has(entry.officerId)));
    }
    data.state = { ...data.state, ...(data.formatVersion === 1 ? adventureDefaults() : {}), officers };
  }
  if (data.formatVersion !== 5 && isRecord(data.state) && Array.isArray(data.state.officers)) {
    data.state = { ...data.state, officers: removeOldEnemyLimits(data.state.officers, content) };
  }
  let reason = '';
  const state = stateFields(content)(data.state, (field, message) => {
    reason ||= `存檔欄位 ${field} 錯誤，${message}`;
  }, 'state');
  if (!state || reason) return { reason };
  return { state, savedAt, note };
}
