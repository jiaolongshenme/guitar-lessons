const http = require('node:http');
const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const MATERIALS_DIR = path.join(ROOT, '从零起步基础教学');
const PORT = Number(process.env.PORT || 4173);
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
};

function chineseNumber(text) {
  const digits = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  let total = 0;
  let section = 0;
  let number = 0;
  for (const char of text) {
    if (char in digits) {
      number = digits[char];
    } else if (char === '十') {
      section += (number || 1) * 10;
      number = 0;
    } else if (char === '百') {
      section += (number || 1) * 100;
      number = 0;
    } else if (char === '千') {
      section += (number || 1) * 1000;
      number = 0;
    } else {
      return null;
    }
  }
  total += section + number;
  return total || null;
}

async function collectFiles(directory, relativeDirectory = '') {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const absolutePath = path.join(directory, entry.name);
    const relativePath = path.posix.join(relativeDirectory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await collectFiles(absolutePath, relativePath));
    } else if (entry.isFile()) {
      files.push(relativePath);
    }
  }
  return files;
}

async function getLessons() {
  let directories;
  try {
    directories = await fs.readdir(MATERIALS_DIR, { withFileTypes: true });
  } catch {
    return [];
  }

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
        path: `/materials/${segments.map(encodeURIComponent).join('/')}`,
        group: segments.length > 2 ? segments.slice(1, -1).join(' / ') : '',
        type: isImage ? 'image'
          : extension === '.pdf' ? 'pdf'
            : ['.mp3', '.m4a', '.wav', '.ogg'].includes(extension) ? 'audio' : 'file',
      };
      if (isImage) {
        const previewRelative = relativePath.replace(/\.[^.]+$/, '.jpg');
        try {
          require('node:fs').accessSync(path.join(ROOT, 'previews', previewRelative));
          resource.preview = `/previews/${previewRelative.split('/').map(encodeURIComponent).join('/')}`;
        } catch { /* preview not generated yet */ }
      }
      return resource;
    });
    resources.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
    lessons.push({
      number,
      title: `第 ${String(number).padStart(2, '0')} 课`,
      song: require('./lesson-utils.js').songNameFromResources(resources),
      folder: entry.name,
      resources,
    });
  }
  return lessons.sort((a, b) => a.number - b.number);
}

function sendJson(response, data) {
  response.writeHead(200, { 'Content-Type': MIME_TYPES['.json'], 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function serveFile(request, response, pathname) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    response.writeHead(400).end('Bad request');
    return;
  }
  const isMaterial = decodedPath.startsWith('/materials/');
  const baseDirectory = isMaterial ? MATERIALS_DIR : ROOT;
  const relativePath = isMaterial ? decodedPath.slice('/materials/'.length) : decodedPath.slice(1);
  const absolutePath = path.resolve(baseDirectory, relativePath || 'index.html');
  if (absolutePath !== baseDirectory && !absolutePath.startsWith(`${baseDirectory}${path.sep}`)) {
    response.writeHead(403).end('Forbidden');
    return;
  }

  let stat;
  try {
    stat = await fs.stat(absolutePath);
    if (!stat.isFile()) throw new Error('Not a file');
  } catch {
    response.writeHead(404).end('Not found');
    return;
  }

  const contentType = MIME_TYPES[path.extname(absolutePath).toLowerCase()] || 'application/octet-stream';
  const range = request.headers.range;
  if (range && (contentType.startsWith('audio/') || contentType === 'application/pdf')) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      if (start <= end && start < stat.size) {
        response.writeHead(206, {
          'Content-Type': contentType,
          'Content-Length': end - start + 1,
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-cache',
        });
        createReadStream(absolutePath, { start, end }).pipe(response);
        return;
      }
    }
  }

  response.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Cache-Control': isMaterial ? 'public, max-age=3600' : 'no-cache',
  });
  createReadStream(absolutePath).pipe(response);
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed');
    return;
  }
  if (url.pathname === '/api/lessons') {
    sendJson(response, await getLessons());
    return;
  }
  await serveFile(request, response, url.pathname);
});

server.listen(PORT, () => {
  console.log(`Guitar lessons are ready at http://localhost:${PORT}`);
});
