// Build the static lesson manifest used by GitHub Pages (or any static host).
// Usage: node generate-manifest.js
const fs = require('node:fs/promises');
const path = require('node:path');
const { songNameFromResources } = require('./lesson-utils.js');

const ROOT = __dirname;
const MATERIALS_DIR = path.join(ROOT, '从零起步基础教学');

function chineseNumber(text) {
  const digits = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  let section = 0;
  let number = 0;
  for (const char of text) {
    if (char in digits) number = digits[char];
    else if (char === '十') { section += (number || 1) * 10; number = 0; }
    else if (char === '百') { section += (number || 1) * 100; number = 0; }
    else if (char === '千') { section += (number || 1) * 1000; number = 0; }
    else return null;
  }
  return section + number || null;
}

async function collectFiles(directory, relativeDirectory = '') {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const absolutePath = path.join(directory, entry.name);
    const relativePath = path.posix.join(relativeDirectory, entry.name);
    if (entry.isDirectory()) files.push(...await collectFiles(absolutePath, relativePath));
    else if (entry.isFile()) files.push(relativePath);
  }
  return files;
}

async function main() {
  const directories = await fs.readdir(MATERIALS_DIR, { withFileTypes: true });
  const lessons = [];
  for (const entry of directories) {
    if (!entry.isDirectory()) continue;
    const match = entry.name.match(/^第(.+?)(课|期)$/);
    if (!match) continue;
    const number = chineseNumber(match[1]);
    if (!number) continue;
    const files = await collectFiles(path.join(MATERIALS_DIR, entry.name), entry.name);
    const resources = files.map((relativePath) => {
      const extension = path.extname(relativePath).toLowerCase();
      const segments = relativePath.split('/');
      const isImage = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(extension);
      const resource = {
        name: path.basename(relativePath),
        // Relative path — works both on the local server and on GitHub Pages subpaths.
        path: `从零起步基础教学/${segments.map(encodeURIComponent).join('/')}`,
        group: segments.length > 2 ? segments.slice(1, -1).join(' / ') : '',
        type: isImage ? 'image'
          : extension === '.pdf' ? 'pdf'
            : ['.mp3', '.m4a', '.wav', '.ogg'].includes(extension) ? 'audio' : 'file',
      };
      if (isImage) {
        const previewRelative = relativePath.replace(/\.[^.]+$/, '.jpg');
        const previewAbsolute = path.join(ROOT, 'previews', previewRelative);
        try {
          require('node:fs').accessSync(previewAbsolute);
          resource.preview = `previews/${previewRelative.split('/').map(encodeURIComponent).join('/')}`;
        } catch { /* preview not generated yet */ }
      }
      return resource;
    });
    resources.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
    lessons.push({ number, title: `第 ${String(number).padStart(2, '0')} 课`, song: songNameFromResources(resources), folder: entry.name, resources });
  }
  lessons.sort((a, b) => a.number - b.number);
  await fs.writeFile(path.join(ROOT, 'lessons.json'), JSON.stringify(lessons, null, 1));
  console.log(`lessons.json generated: ${lessons.length} lessons`);
}

main().catch((error) => { console.error(error); process.exit(1); });
