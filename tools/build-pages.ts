import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findContentFolder } from './content-folder.ts';

const projectFolder = fileURLToPath(new URL('..', import.meta.url));
const outputFolder = join(projectFolder, 'dist');
const work = findContentFolder(process.env['TBS_CONTENT']);
const excludedBuildFolders = new Set(['editor', 'preview']);
const excludedContentFiles = new Set(['image-records.json', 'sound-candidates.json']);
const gameStylesheets = ['game.css', 'stationing.css', 'gallery.css'];

rmSync(outputFolder, { recursive: true, force: true });
mkdirSync(join(outputFolder, 'styles'), { recursive: true });

const page = readFileSync(join(projectFolder, 'public', 'index.html'), 'utf8');
const { name: title } = JSON.parse(readFileSync(join(work.folder, 'content.json'), 'utf8')) as { name: string };
const escapedTitle = title.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
writeFileSync(join(outputFolder, 'index.html'), page
  .replace('data-content="sengoku"', `data-content="${work.name}"`)
  .replace(/<title>.*<\/title>/, () => `<title>${escapedTitle}</title>`));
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

cpSync(work.folder, join(outputFolder, 'content', work.name), {
  recursive: true,
  filter: (source) => dirname(source) !== work.folder || !excludedContentFiles.has(basename(source)),
});

writeFileSync(join(outputFolder, '.nojekyll'), '');
console.log(`已建立靜態網站於 ${outputFolder}`);
