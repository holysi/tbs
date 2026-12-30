import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { formationReport } from '../source/rules/battle/battle-simulation.ts';
import { findContentFolder } from './content-folder.ts';

const { folder } = findContentFolder(process.env['TBS_CONTENT']);

function read(name: string) {
  return JSON.parse(readFileSync(join(folder, name + '.json'), 'utf8'));
}

const content = {
  ...read('content'),
  battleSettings: read('battle-settings'),
  troopTypes: read('troop-types'),
  characters: read('characters'),
  factions: read('factions'),
};
const started = performance.now();
for (const line of formationReport(content)) console.log(line);
console.log('模擬耗時 ' + ((performance.now() - started) / 1000).toFixed(3) + ' 秒');
