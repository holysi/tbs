import type { AdventureContent } from '../../contracts/adventure.ts';
import type { DuelFighterSetup } from '../../contracts/duel.ts';

export function createEnemies(enemyIds: string[], adventure: AdventureContent): DuelFighterSetup[] {
  const { duelEnemies, settings, personalSkills } = adventure;
  const enemies = enemyIds.map(id => {
    const enemy = duelEnemies.find(entry => entry.id === id);
    if (!enemy) throw new Error('找不到迷宮敵人：' + id);
    return enemy;
  });
  if (!enemies.length) throw new Error('戰鬥房間沒有敵人。');
  return enemies.map((enemy, index) => {
    const sameName = enemies.filter(entry => entry.name === enemy.name);
    const number = enemies.slice(0, index).filter(entry => entry.name === enemy.name).length;
    const suffix = sameName.length === 1 ? '' : '甲乙丙丁戊己庚辛壬癸'[number] ?? String(number + 1);
    return {
      fighterId: 'enemy-' + index + '-' + enemy.id, name: enemy.name + suffix, portrait: enemy.portrait,
      health: enemy.health, maximumHealth: enemy.health, attack: enemy.attack, defense: enemy.defense,
      wait: settings.duelBaseWait - enemy.speed * settings.duelWaitPerSpeed,
      skill: personalSkills.find(entry => entry.id === enemy.personalSkillId) ?? null,
    };
  });
}
