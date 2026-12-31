import type { GameContent } from '../contracts/content.ts';
import { ruleWording } from './rule-wording.ts';
import { screenWording } from './screen-wording.ts';

export const neutralWording = {
  ...ruleWording,
  ...screenWording,
  'battle-ended': '戰鬥結束：{result}（{reason}）。',
  'battle-shield-prepared': '{source} 為 {target} 展開保護，將抵擋下一次攻擊。',
  'battle-shield-triggered': '{target} 的保護完全抵擋了這次攻擊。',
  'battle-shield-status': '保護中',
  'battle-guard-feedback': '保護',
  'battle-guard-prepared': '{source} 開始以「{trait}」保護 {target}，將替其承受下一次攻擊。',
  'battle-guard-status': '{trait}：{guardian}',
  'battle-waited': '{source} 選擇待機，保持警戒。',
  'battle-execution-error': '戰鬥執行發生錯誤：{message}',
  'battle-log-empty': '戰鬥開始，等待部隊行動。',
  'battle-waiting-update': '等待戰鬥更新',
  'battle-finished-notice': '戰鬥已結束。',
  'battle-adjust-formation': '調整編隊',
  'battle-unknown-error': '戰鬥發生未知錯誤',
  'battle-cannot-continue': '戰鬥無法繼續',
  'battle-return-formation-restart': '返回編隊重新開始',
  'battle-return-formation-screen': '返回編隊畫面',
  'battle-screen-title': '{title}｜戰鬥',
  'battle-return-formation': '返回編隊',
  'battle-board-label': '戰鬥戰場',
  'battle-divider-crest': '戰',
  'battle-tactic-show-label': '{unit}發動特性「{tactic}」，按下可略過',
  'portrait-fallback': '人',
  'formation-screen-title': '{title}｜編隊',
  'formation-reset-button': '重設編隊',
  'formation-start-battle': '開始戰鬥',
  'formation-guidance-idle': '我方為{role}。先點選一名我方角色，再點選我方空格移動或點選其他角色交換位置。',
  'formation-guidance-selected': '已選取「{name}」。請點選我方空格移動、點選另一名我方角色交換位置，或按 Esc 取消。',
  'formation-board-label': '編隊配置區',
  'formation-divider-crest': '列',
  'formation-setup-error': '無法建立戰鬥設定，請確認編隊。',
  'formation-missing-unit': '找不到編隊角色：{character}',
  'duel-protect-feedback': '保護',
  'duel-party-protected': '{source} 發動「{skill}」，為全隊展開減傷保護。',
  'duel-protected-status': '減傷保護',
  'duel-player-heading': '我方角色',
  'duel-no-skills-hint': '此角色目前沒有可用的個人技能。',
  'duel-no-healing-item': '沒有剩餘{item}',
  'healing-item-name': '回復道具',
  'dungeon-party-rested': '隊伍休息整頓，存活角色恢復 {percent}% 最大體力。',
  'dungeon-defeated-enemies': '打敗 {count} 名敵人，每名角色獲得 {experience} 經驗值。',
  'dungeon-first-clear-summary': '首次擊敗頭目！參戰角色提升 1 級並獲得經驗值、熟悉度與戰利品。',
  'dungeon-defeated-summary': '全隊體力歸零，失去本次取得的戰利品（已使用的{item}仍會扣除）。',
  'dungeon-carried-healing-items': '攜帶{item}',
  'dungeon-no-healing-item': '無剩餘{item}。',
  'dungeon-floor-cleared-warning': '提醒：若在後續戰鬥中全滅戰敗，將會失去本次迷宮取得的全部戰利品（已使用的{item}仍會扣除）。',
} as const;

export type WordingKey = keyof typeof neutralWording;

type FieldNames<Text extends string> =
  Text extends `${string}{${infer Name}}${infer Rest}` ? Name | FieldNames<Rest> : never;

type WordingValues<Key extends WordingKey> = Record<FieldNames<(typeof neutralWording)[Key]>, string>;

const fieldPattern = /\{([a-zA-Z]+)\}/g;

export type Wording = Pick<GameContent, 'wording'>;

export type WordedMessage = { key: WordingKey; values: Record<string, string> };

export type Message = string | WordedMessage;

type ValueArguments<Key extends WordingKey> =
  [FieldNames<(typeof neutralWording)[Key]>] extends [never] ? [values?: Record<string, never>] : [values: WordingValues<Key>];

export function formatWording<Key extends WordingKey>(content: Wording, key: Key, ...[values]: ValueArguments<Key>): string {
  return formatMessage(content, { key, values: values ?? {} });
}

export function worded<Key extends WordingKey>(key: Key, ...[values]: ValueArguments<Key>): WordedMessage {
  return { key, values: values ?? {} };
}

export function formatMessage(content: Wording, message: Message): string {
  if (typeof message === 'string') return message;
  const text = content.wording?.[message.key] ?? neutralWording[message.key];
  return text.replace(fieldPattern, (field, name: string) => message.values[name] ?? field);
}

export function listFields(text: string): Set<string> {
  return new Set([...text.matchAll(fieldPattern)].map((match) => match[1]!));
}
