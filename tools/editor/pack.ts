import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { ContentFile, EditableFile, ReadableFile } from '../../source/contracts/editor.ts';

export const editable = new Set<EditableFile>([
  'characters.json', 'factions.json', 'troop-types.json', 'battle-settings.json', 'strategy-settings.json',
  'adventure-settings.json', 'items.json', 'personal-skills.json', 'duel-enemies.json',
]);
const readable: ReadableFile[] = [...editable, 'scenario.json', 'story-events.json', 'dungeons.json',
  'discoveries.json', 'pictures.json'];

export function packFolder(root: string, name: string) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('內容包名稱不合法');
  const base = join(root, 'content');
  const folder = join(base, name);
  if (!lstatSync(base).isDirectory() || !lstatSync(folder).isDirectory()) throw new Error('內容包必須是一般資料夾');
  return folder;
}

export function readRegular(path: string) {
  if (!lstatSync(path).isFile()) throw new Error('僅能讀取一般檔案');
  return readFileSync(path);
}

export function revision(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}

function images(folder: string, prefix = ''): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    if (entry.name.startsWith('.')) return [];
    const path = prefix + entry.name;
    if (entry.isDirectory()) return images(join(folder, entry.name), path + '/');
    return entry.isFile() && /\.(png|webp)$/i.test(path) ? [path] : [];
  });
}

export function snapshot(folder: string) {
  const texts = new Map<string, string>();
  function read(file: string) {
    const bytes = readRegular(join(folder, file));
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    texts.set(file, text);
    return bytes;
  }
  let name = '';
  try {
    const metadata = JSON.parse(read('content.json').toString('utf8'));
    if (typeof metadata?.name === 'string') name = metadata.name;
  } catch {
    name = '無法讀取內容包名稱';
  }
  const files = readable.map((file): ContentFile => {
    let digest = '';
    try {
      const bytes = read(file);
      digest = revision(bytes);
      return { file, revision: digest, isReadable: true, data: JSON.parse(bytes.toString('utf8')) };
    } catch {
      return { file, revision: digest, isReadable: false, data: null };
    }
  });
  return { name, texts, files, imagePaths: images(folder).sort() };
}
