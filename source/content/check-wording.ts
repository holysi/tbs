import type { ContentProblem } from '../contracts/content.ts';
import { isRecord, reporter } from './validation.ts';
import { listFields, neutralWording } from './wording.ts';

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
