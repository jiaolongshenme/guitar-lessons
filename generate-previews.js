// Generate lightweight preview images (max width 1200, JPEG q70) for fast web loading.
// Originals stay untouched; clicking a page in the viewer loads the original.
// Usage: node generate-previews.js [--force]   (macOS: uses built-in sips)
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const os = require('node:os');

const execFileAsync = promisify(execFile);
const ROOT = __dirname;
const MATERIALS_DIR = path.join(ROOT, '从零起步基础教学');
const PREVIEW_DIR = path.join(ROOT, 'previews');
const MAX_WIDTH = Number(process.env.PREVIEW_WIDTH || 800);
const QUALITY = Number(process.env.PREVIEW_QUALITY || 55);
const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

async function collectImages(directory, relativeDirectory = '') {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const absolutePath = path.join(directory, entry.name);
    const relativePath = path.posix.join(relativeDirectory, entry.name);
    if (entry.isDirectory()) files.push(...await collectImages(absolutePath, relativePath));
    else if (IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) files.push({ absolutePath, relativePath });
  }
  return files;
}

async function makePreview(image) {
  const target = path.join(PREVIEW_DIR, image.relativePath.replace(/\.[^.]+$/, '.jpg'));
  await fs.mkdir(path.dirname(target), { recursive: true });
  try {
    const [sourceStat, targetStat] = await Promise.all([fs.stat(image.absolutePath), fs.stat(target)]);
    if (!process.argv.includes('--force') && targetStat.mtimeMs >= sourceStat.mtimeMs) return { skipped: true, target };
  } catch { /* target missing — generate */ }
  await execFileAsync('sips', [
    '--resampleWidth', String(MAX_WIDTH),
    '-s', 'format', 'jpeg',
    '-s', 'formatOptions', String(QUALITY),
    image.absolutePath, '--out', target,
  ]);
  // If the source is smaller than MAX_WIDTH, sips upscales; regenerate at original size instead.
  const { stdout } = await execFileAsync('sips', ['-g', 'pixelWidth', image.absolutePath]);
  const width = Number((stdout.match(/pixelWidth:\s*(\d+)/) || [])[1]);
  if (width && width < MAX_WIDTH) {
    await execFileAsync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', String(QUALITY), image.absolutePath, '--out', target]);
  }
  return { skipped: false, target };
}

async function main() {
  const images = await collectImages(MATERIALS_DIR);
  let done = 0;
  let skipped = 0;
  const queue = [...images];
  const workers = Array.from({ length: Math.min(4, os.cpus().length) }, async () => {
    while (queue.length) {
      const image = queue.shift();
      const result = await makePreview(image);
      if (result.skipped) skipped += 1; else done += 1;
      if ((done + skipped) % 25 === 0) console.log(`${done + skipped}/${images.length}`);
    }
  });
  await Promise.all(workers);
  console.log(`previews ready: ${done} generated, ${skipped} up-to-date, ${images.length} total`);
}

main().catch((error) => { console.error(error); process.exit(1); });
