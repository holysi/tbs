import { readFileSync } from 'node:fs';
import { formationReport } from '../source/rules/battle/battle-simulation.ts';

function read(name: string) {
  const file = new URL('../content/sengoku/' + name + '.json', import.meta.url);
  return JSON.parse(readFileSync(file, 'utf8'));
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
