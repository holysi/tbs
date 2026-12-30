import type { ContentProblem, GameContent } from '../contracts/content.ts';
import { isRecord, reporter } from './validation.ts';

export const neutralWording = {
  'battle-ended': '戰鬥結束：{result}（{reason}）。',
  'battle-shield-prepared': '{source} 為 {target} 展開保護，將抵擋下一次攻擊。',
  'battle-shield-triggered': '{target} 的保護完全抵擋了這次攻擊。',
} as const;

export type WordingKey = keyof typeof neutralWording;

type FieldNames<Text extends string> =
  Text extends `${string}{${infer Name}}${infer Rest}` ? Name | FieldNames<Rest> : never;

type WordingValues<Key extends WordingKey> = Record<FieldNames<(typeof neutralWording)[Key]>, string>;

const fieldPattern = /\{([a-zA-Z]+)\}/g;

function listFields(text: string): Set<string> {
  return new Set([...text.matchAll(fieldPattern)].map((match) => match[1]!));
}

function findProblem(text: unknown, neutral: string): string | null {
  if (text === undefined) return '缺少句子，已改用中性文字';
  if (typeof text !== 'string' || text.trim() === '') return '必須是非空白文字，已改用中性文字';
  const expected = listFields(neutral);
  const actual = listFields(text);
  const missing = [...expected].filter((field) => !actual.has(field));
  if (missing.length > 0) return `缺少欄位 ${missing.join('、')}，已改用中性文字`;
  const extra = [...actual].filter((field) => !expected.has(field));
  if (extra.length > 0) return `多餘的欄位 ${extra.join('、')}，已改用中性文字`;
  return null;
}

export function checkWording(value: unknown, problems: ContentProblem[]): Record<string, string> {
  const file = 'wording.json';
  if (!isRecord(value)) {
    reporter(problems, file, '整份檔案')('格式', '必須是物件');
    return {};
  }
  const wording: Record<string, string> = {};
  for (const [key, neutral] of Object.entries(neutralWording)) {
    const text = Object.hasOwn(value, key) ? value[key] : undefined;
    const problem = findProblem(text, neutral);
    if (problem === null) wording[key] = text as string;
    else reporter(problems, file, key)('句子', problem);
  }
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(neutralWording, key)) reporter(problems, file, key)('句子', '已忽略未知的句子');
  }
  return wording;
}

export function formatWording<Key extends WordingKey>(
  content: Pick<GameContent, 'wording'>,
  key: Key,
  values: WordingValues<Key>,
): string {
  const text = content.wording?.[key] ?? neutralWording[key];
  return text.replace(fieldPattern, (field, name: string) => (values as Record<string, string>)[name] ?? field);
}
