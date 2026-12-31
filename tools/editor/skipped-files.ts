import { adventureSettings, enemyFields, itemFields, personalSkill, reference } from '../../source/content/adventure-fields.ts';
import { strategySettings } from '../../source/content/strategy-fields.ts';
import { isRecord, reporter, type Rule } from '../../source/content/validation.ts';
import type { ContentProblem } from '../../source/contracts/content.ts';
import type { ContentFile } from '../../source/contracts/editor.ts';

export function checkSkippedFiles(files: ContentFile[], visited: Set<string>, problems: ContentProblem[]) {
  function identifiers(name: string) {
    const data = files.find(entry => entry.file === name)?.data;
    if (!Array.isArray(data)) return [];
    return data.flatMap(entry => isRecord(entry) && typeof entry.id === 'string' ? [{ id: entry.id }] : []);
  }

  const lists = new Map<string, Rule<{ id: string }>>([
    ['items.json', itemFields(new Set(identifiers('troop-types.json').map(entry => entry.id)))],
    ['personal-skills.json', personalSkill],
    ['duel-enemies.json', enemyFields(reference(identifiers('personal-skills.json'), '個人技能不存在'))],
  ]);
  for (const { file, data, isReadable } of files) {
    if (visited.has(file)) continue;
    const report = reporter(problems, file, '整份檔案');
    if (!isReadable) {
      report('檔案', '無法讀取檔案');
      continue;
    }
    if (file === 'strategy-settings.json') strategySettings(data, reporter(problems, file, '第 1 筆'), '');
    if (file === 'adventure-settings.json') {
      const settings = adventureSettings(data, report, '');
      if (settings && (settings.duelMissChance + settings.duelCriticalChance > 1 ||
          settings.duelRandomMinimum > settings.duelRandomMaximum || settings.duelBaseWait <= 9 * settings.duelWaitPerSpeed)) {
        report('個人戰', '命中機率、亂數範圍或待機時間不合法');
      }
    }
    const parse = lists.get(file);
    if (!parse) continue;
    if (!Array.isArray(data)) {
      report('格式', '必須是陣列');
      continue;
    }
    const seen = new Set<string>();
    data.forEach((entry: unknown, index) => {
      const name = isRecord(entry) && typeof entry.id === 'string' && entry.id.trim() ? entry.id : '第 ' + (index + 1) + ' 筆';
      const notify = reporter(problems, file, name);
      const parsed = parse(entry, notify, '');
      if (!parsed) return;
      if (seen.has(parsed.id)) notify('id', '代號重複，保留第一筆');
      seen.add(parsed.id);
    });
    if (!seen.size && file === 'items.json') report('清單', '沒有可用道具');
    if (!seen.size && file === 'personal-skills.json') report('清單', '沒有可用個人技能');
  }
}
