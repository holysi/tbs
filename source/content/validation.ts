import type { ContentProblem } from '../contracts/content.ts';
import { formatMessage, type Message, type Wording } from './wording.ts';

export type Report = (field: string, message: Message) => void;
export type Rule<Value> = (value: unknown, report: Report, field: string) => Value | undefined;

export function rule<Value>(accept: (value: unknown) => value is Value, message: Message): Rule<Value> {
  return (value, report, field) => {
    if (accept(value)) return value;
    report(field, message);
    return undefined;
  };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function record<Value extends object>(fields: { [Key in keyof Value]: Rule<Value[Key]> }): Rule<Value> {
  return (value, report, prefix) => {
    if (!isRecord(value)) {
      report(prefix, '必須是物件');
      return undefined;
    }
    const path = (key: string) => prefix ? `${prefix}.${key}` : key;
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(fields, key)) report(path(key), '已忽略未知欄位');
    }
    const result: Partial<Value> = {};
    let valid = true;
    for (const key in fields) {
      if (!Object.hasOwn(fields, key)) continue;
      const parsed = fields[key](Object.hasOwn(value, key) ? value[key] : undefined, report, path(key));
      if (parsed === undefined) valid = false;
      else result[key] = parsed;
    }
    return valid ? result as Value : undefined;
  };
}

export function reporter(problems: ContentProblem[], file: string, entry: string, wording: Wording = {}): Report {
  return (field, message) => problems.push({ file, entry, field: field || '整筆', message: formatMessage(wording, message) });
}

export function arrayOf<Value>(parse: Rule<Value>, skipInvalid = false): Rule<Value[]> {
  return (value, report, field) => {
    if (!Array.isArray(value)) {
      report(field, '必須是陣列');
      return undefined;
    }
    const entries: Value[] = [];
    value.forEach((item, index) => {
      const entry = parse(item, report, `${field}.${index + 1}`);
      if (entry !== undefined) entries.push(entry);
    });
    return skipInvalid || entries.length === value.length ? entries : undefined;
  };
}
