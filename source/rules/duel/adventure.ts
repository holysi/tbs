import type { ItemStack } from '../../contracts/adventure.ts';
import type { GameContent } from '../../contracts/content.ts';

export function adventureContent(content: GameContent) {
  if (!content.adventure) throw new Error('無法使用冒險內容。');
  return content.adventure;
}

export function addItems(items: ItemStack[], itemId: string, count: number) {
  const stack = items.find(item => item.itemId === itemId);
  if (stack) stack.count += count;
  else items.push({ itemId, count });
}
