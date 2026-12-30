import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectFolder = fileURLToPath(new URL('..', import.meta.url));
const outputFolder = join(projectFolder, 'dist');
const excludedBuildFolders = new Set(['editor', 'preview']);
const excludedContentFiles = new Set(['image-records.json', 'sound-candidates.json']);
const gameStylesheets = ['game.css', 'stationing.css', 'gallery.css'];

rmSync(outputFolder, { recursive: true, force: true });
mkdirSync(join(outputFolder, 'styles'), { recursive: true });

cpSync(join(projectFolder, 'public', 'index.html'), join(outputFolder, 'index.html'));
cpSync(join(projectFolder, 'public', 'images'), join(outputFolder, 'images'), { recursive: true });

for (const stylesheet of gameStylesheets) {
  cpSync(
    join(projectFolder, 'public', 'styles', stylesheet),
    join(outputFolder, 'styles', stylesheet),
  );
}

cpSync(join(projectFolder, 'build'), join(outputFolder, 'build'), {
  recursive: true,
  filter(source) {
    const normalized = source.replaceAll('\\', '/');
    for (const folder of excludedBuildFolders) {
      if (normalized.endsWith(`/build/${folder}`)) return false;
    }
    return true;
  },
});

cpSync(join(projectFolder, 'content', 'sengoku'), join(outputFolder, 'content', 'sengoku'), {
  recursive: true,
  filter(source) {
    const normalized = source.replaceAll('\\', '/');
    for (const file of excludedContentFiles) {
      if (normalized.endsWith(`/content/sengoku/${file}`)) return false;
    }
    return true;
  },
});

writeFileSync(join(outputFolder, '.nojekyll'), '');
console.log(`已建立靜態網站於 ${outputFolder}`);
