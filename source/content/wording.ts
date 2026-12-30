import type { GameContent } from '../contracts/content.ts';
import { ruleWording } from './rule-wording.ts';

export const neutralWording = {
  ...ruleWording,
  'battle-ended': '戰鬥結束：{result}（{reason}）。',
  'battle-shield-prepared': '{source} 為 {target} 展開保護，將抵擋下一次攻擊。',
  'battle-shield-triggered': '{target} 的保護完全抵擋了這次攻擊。',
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
