import type { ContentProblem } from '../contracts/content.ts';
import type { Theme } from '../contracts/theme.ts';
import { imagePath } from './content-fields.ts';
import { neutralTheme } from './theme-colors.ts';
import { isRecord, reporter, rule, type Report, type Rule } from './validation.ts';

const file = 'theme.json';
const color = rule((value): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value),
  '必須是 # 開頭的六位色碼，已改用中性樣式');
const fonts = rule((value): value is string[] => Array.isArray(value) && value.length > 0 && value.length <= 20 &&
  value.every(name => typeof name === 'string' && name.length <= 60 && /^[\p{L}\p{N}-][\p{L}\p{N} _-]*$/u.test(name)),
  '必須是字型名稱清單，只能使用文字、數字、空格、底線和連字號，已改用中性樣式');
const image: Rule<string> = (value, report, field) => {
  if (value === '') return '';
  return imagePath(value, report, field);
};

function fill<Values extends object>(value: unknown, neutral: Values, parse: Rule<Values[keyof Values]>,
  report: Report, field: string): Values {
  if (!isRecord(value)) {
    report(field, '必須是物件，已改用中性樣式');
    return neutral;
  }
  const result = { ...neutral };
  for (const key in neutral) {
    const parsed = parse(Object.hasOwn(value, key) ? value[key] : undefined, report, `${field}.${key}`);
    if (parsed !== undefined) result[key] = parsed as Values[typeof key];
  }
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(neutral, key)) report(`${field}.${key}`, '已忽略未知欄位');
  }
  return result;
}

export async function loadTheme(readText: (path: string) => Promise<string>,
  hasImage: (path: string) => Promise<boolean> = async () => true): Promise<{ theme: Theme; problems: ContentProblem[] }> {
  const problems: ContentProblem[] = [];
  const report = reporter(problems, file, '整份檔案');
  let value: unknown;
  try {
    value = JSON.parse(await readText(file));
  } catch {
    report('檔案', '無法讀取樣式，已改用中性樣式');
    return { theme: neutralTheme, problems };
  }
  if (!isRecord(value)) {
    report('格式', '必須是物件，已改用中性樣式');
    return { theme: neutralTheme, problems };
  }
  const images = fill(value['images'], neutralTheme.images, image, report, 'images');
  for (const name of ['emblem', 'titleBackground'] as const) {
    if (images[name] === '' || await hasImage(images[name])) continue;
    report(`images.${name}`, '無法讀取圖片，已改用內建圖樣');
    images[name] = '';
  }
  return {
    theme: {
      colors: fill(value['colors'], neutralTheme.colors, color, report, 'colors'),
      fonts: fill(value['fonts'], neutralTheme.fonts, fonts, report, 'fonts'),
      images,
    },
    problems,
  };
}
