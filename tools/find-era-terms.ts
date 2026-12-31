import { findTexts } from './find-texts.ts';

const eraTerms = [
  '武將', '領國', '國力', '靈石', '合戰', '傷藥', '式神', '結界', '護衛', '家紋', '主公', '天下', '統御', '布陣', '戰法',
  '攻城', '守城', '棄城', '主城', '城兵', '座城', '在野', '登用', '足輕', '陰陽', '戰國', '家老', '大名', '出陣',
];

const checkedFolders = ['source/game/', 'source/rules/', 'source/content/', 'source/save/'];

const exceptions: Record<string, { reason: string; texts: readonly string[] }> = {
  'source/content/effect-labels.ts': {
    reason: '特效名稱只出現在編輯器的選單',
    texts: ['結界', '護衛'],
  },
  'source/rules/battle/create-battle.ts': {
    reason: '程式錯誤，正常遊玩不會出現',
    texts: ['布陣位置超出範圍', '布陣位置重複'],
  },
  'source/rules/simulation/campaign-player.ts': {
    reason: '模擬報告的玩法說明，不會出現在遊戲裡',
    texts: ['全軍集中在一座城進攻'],
  },
  'source/rules/simulation/dungeon-simulation.ts': {
    reason: '程式錯誤，正常遊玩不會出現',
    texts: ['找不到武將兵種：', '找不到開局武將：'],
  },
  'source/rules/strategy/forces.ts': {
    reason: '程式錯誤，正常遊玩不會出現',
    texts: ['找不到武將：'],
  },
  'source/rules/strategy/provinces.ts': {
    reason: '程式錯誤，正常遊玩不會出現',
    texts: ['找不到領國：'],
  },
};

export function findEraTerms(location: string, source: string): string[] {
  if (!location.endsWith('.ts') || !checkedFolders.some((folder) => location.startsWith(folder))) return [];
  const allowed = exceptions[location]?.texts ?? [];
  return findTexts(source).filter((text) => eraTerms.some((term) => text.includes(term)) && !allowed.includes(text));
}
