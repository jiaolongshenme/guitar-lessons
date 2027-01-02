const state = {
  lessons: [],
  lessonIndex: 0,
  spreadIndex: 0,
  filter: '全部',
  search: '',
  zoom: 1,
  audio: null,
};

const $ = (selector) => document.querySelector(selector);
const elements = {
  lessonCount: $('#lesson-count'), lessonList: $('#lesson-list'), search: $('#lesson-search'),
  quickFilter: $('#quick-filter'), title: $('#lesson-title'), subtitle: $('#lesson-subtitle'),
  breadcrumb: $('#breadcrumb-lesson'), position: $('#lesson-position'), pageCount: $('#page-count'),
  audioCount: $('#audio-count'), materialCount: $('#material-count'), audioMaterialCount: $('#audio-material-count'),
  spread: $('#spread-viewer'), spreadPosition: $('#spread-position'), previousSpread: $('#previous-spread'),
  nextSpread: $('#next-spread'), previousLesson: $('#previous-lesson'), nextLesson: $('#next-lesson'),
  audioGrid: $('#audio-grid'), emptyAudio: $('#empty-audio'), audioSection: $('#audio-section'),
  zoomValue: $('#zoom-value'), dialog: $('#image-dialog'), dialogImage: $('#dialog-image'),
  sidebar: $('#sidebar'), backdrop: $('#mobile-backdrop'), toast: $('#toast'),
};
const chineseDigits = ['零','一','二','三','四','五','六','七','八','九'];
const encodePath = (path) => path.split('/').map((segment) => {
  try { return encodeURIComponent(decodeURIComponent(segment)); }
  catch { return encodeURIComponent(segment); }
}).join('/');

function lessonGroup(number) {
  if (number <= 10) return '01 — 10';
  const start = Math.floor((number - 1) / 10) * 10;
  return `${String(start).padStart(2, '0')} — ${String(start + 9).padStart(2, '0')}`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function setLessonFromUrl() {
  const number = Number(new URLSearchParams(location.search).get('lesson'));
  if (!number) return;
  const index = state.lessons.findIndex((lesson) => lesson.number === number);
  if (index >= 0) state.lessonIndex = index;
}

function renderFilters() {
  const options = ['全部', '有图片', '有音频'];
  elements.quickFilter.innerHTML = options.map((option) => `
    <button class="filter-chip${state.filter === option ? ' active' : ''}" data-filter="${option}">${option}</button>
  `).join('');
}

function renderLessonList() {
  const filtered = state.lessons.filter((lesson) => {
    const matchesText = `${lesson.title} ${lesson.song || ''} ${lesson.folder}`.toLowerCase().includes(state.search.toLowerCase());
    const images = lesson.resources.filter((resource) => resource.type === 'image').length;
    const audio = lesson.resources.filter((resource) => resource.type === 'audio').length;
    const matchesFilter = state.filter === '全部' || (state.filter === '有图片' && images > 0) || (state.filter === '有音频' && audio > 0);
    return matchesText && matchesFilter;
  });
  let previousGroup = '';
  const chunks = [];
  for (const lesson of filtered) {
    const group = lessonGroup(lesson.number);
    if (group !== previousGroup) {
      chunks.push(`<div class="lesson-group-label">第 ${group} 课</div>`);
      previousGroup = group;
    }
    const images = lesson.resources.filter((resource) => resource.type === 'image').length;
    const isActive = state.lessons[state.lessonIndex]?.number === lesson.number;
    // Sidebar shows the song name when available (first song of the lesson).
    const label = lesson.song || lesson.title;
    chunks.push(`<button class="lesson-item${isActive ? ' active' : ''}" data-number="${lesson.number}" aria-current="${isActive ? 'page' : 'false'}" title="${escapeHtml(lesson.title)}${lesson.song ? ` · ${escapeHtml(lesson.song)}` : ''}"><span class="lesson-item-main"><span class="lesson-item-number">${String(lesson.number).padStart(2, '0')}</span><span class="lesson-item-title">${escapeHtml(label)}</span></span><span class="lesson-item-meta">${images} 页</span></button>`);
  }
  elements.lessonList.innerHTML = chunks.length ? chunks.join('') : '<div class="spread-empty">没有找到符合条件的课时</div>';
  elements.lessonCount.textContent = `${state.lessons.length} 课`;
}

function renderLesson() {
  const lesson = state.lessons[state.lessonIndex];
  if (!lesson) return;
  const images = lesson.resources.filter((resource) => resource.type === 'image');
  const audios = lesson.resources.filter((resource) => resource.type === 'audio');
  const pdfs = lesson.resources.filter((resource) => resource.type === 'pdf');
  const pages = [...images, ...pdfs];
  const otherFiles = lesson.resources.filter((resource) => resource.type === 'file');
  state.spreadIndex = Math.min(state.spreadIndex, Math.max(0, pages.length - 1));
  elements.title.textContent = lesson.song ? `${lesson.title} · ${lesson.song}` : lesson.title;
  elements.subtitle.textContent = pages.length
    ? `本课收录 ${pages.length} 份讲义${audios.length ? `与 ${audios.length} 段练习音频` : ''}，准备好吉他，开始练习吧。`
    : '本课暂未添加讲义资料，先浏览其他课时吧。';
  elements.breadcrumb.textContent = lesson.title;
  elements.position.textContent = `${String(state.lessonIndex + 1).padStart(2, '0')} / ${String(state.lessons.length).padStart(2, '0')}`;
  elements.pageCount.textContent = String(images.length + pdfs.length);
  elements.audioCount.textContent = String(audios.length);
  elements.materialCount.textContent = String(pages.length + otherFiles.length);
  elements.audioMaterialCount.textContent = String(audios.length);
  elements.previousLesson.disabled = state.lessonIndex === 0;
  elements.nextLesson.disabled = state.lessonIndex === state.lessons.length - 1;
  renderLessonList();
  renderSpread(pages);
  renderAudios(audios);
  renderOtherFiles(otherFiles);
  renderPractice();
  history.replaceState(null, '', `${location.pathname}?lesson=${lesson.number}`);
  document.title = `${lesson.title} · 吉他课件`;
  prefetchNextLesson();
}

function prefetchNextLesson() {
  const next = state.lessons[state.lessonIndex + 1];
  if (!next) return;
  // Only prefetch the first spread so the next navigation feels instant without
  // downloading every page of the next lesson in the background.
  for (const resource of next.resources.filter((item) => item.type === 'image' && item.preview).slice(0, 2)) {
    const image = new Image();
    image.src = encodePath(resource.preview);
  }
}

// Practice log: per-lesson timestamps kept in localStorage only (no server).
const PRACTICE_KEY = 'guitar-practice-log';
function loadPracticeLog() {
  try { return JSON.parse(localStorage.getItem(PRACTICE_KEY)) || {}; } catch { return {}; }
}
function savePracticeLog(log) {
  localStorage.setItem(PRACTICE_KEY, JSON.stringify(log));
}
function formatPracticeTime(timestamp) {
  const date = new Date(timestamp);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  const hm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return sameDay ? `今天 ${hm}` : `${date.getMonth() + 1}月${date.getDate()}日 ${hm}`;
}
function renderPractice() {
  const lesson = state.lessons[state.lessonIndex];
  if (!lesson) return;
  const entries = loadPracticeLog()[lesson.number] || [];
  $('#practice-count').textContent = String(entries.length);
  $('#practice-last').textContent = entries.length ? `最近：${formatPracticeTime(entries[entries.length - 1])}` : '练完一次就记一笔';
  $('#practice-undo').hidden = entries.length === 0;
  $('#fp-practice-count').textContent = String(entries.length);
}
function logPractice() {
  const lesson = state.lessons[state.lessonIndex];
  if (!lesson) return;
  const log = loadPracticeLog();
  const entries = log[lesson.number] || [];
  entries.push(Date.now());
  log[lesson.number] = entries;
  savePracticeLog(log);
  renderPractice();
  const card = $('#practice-card');
  card.classList.remove('practice-flash');
  void card.offsetWidth; // restart animation
  card.classList.add('practice-flash');
  const widget = $('#fullscreen-practice');
  widget.classList.remove('fp-flash');
  void widget.offsetWidth;
  widget.classList.add('fp-flash');
  showToast(`已记录第 ${entries.length} 次练习 💪`);
}
$('#practice-log').addEventListener('click', logPractice);
$('#fp-practice-log').addEventListener('click', logPractice);
$('#practice-undo').addEventListener('click', () => {
  const lesson = state.lessons[state.lessonIndex];
  if (!lesson) return;
  const log = loadPracticeLog();
  const entries = log[lesson.number] || [];
  if (!entries.length) return;
  entries.pop();
  log[lesson.number] = entries;
  savePracticeLog(log);
  renderPractice();
  showToast('已撤销最近一次记录');
});

// Fullscreen modes show 3 pages by default; toggle cycles 3 → 4 → 5 → 2.
const savedCount = Number(localStorage.getItem('guitar-fullscreen-count'));
state.fullscreenCount = [2, 3, 4, 5].includes(savedCount) ? savedCount : 3;
function spreadSize() {
  return ($('#spread-frame').classList.contains('immersive') || document.fullscreenElement) ? state.fullscreenCount : 2;
}

function currentPages() {
  const lesson = state.lessons[state.lessonIndex];
  return lesson ? lesson.resources.filter((resource) => resource.type === 'image' || resource.type === 'pdf') : [];
}

function renderSpread(pages) {
  const page = pages[state.spreadIndex];
  if (!page) {
    elements.spread.innerHTML = '<div class="spread-empty">本课暂时没有图片或 PDF 讲义<br>你可以从左侧选择其他课时，或试听下方的练习音频。</div>';
    elements.spreadPosition.textContent = '暂无讲义';
    elements.previousSpread.disabled = true;
    elements.nextSpread.disabled = true;
    elements.audioSection.classList.toggle('no-pages', true);
    return;
  }
  elements.audioSection.classList.toggle('no-pages', false);
  const count = spreadSize();
  const visible = pages.slice(state.spreadIndex, state.spreadIndex + count);
  elements.spread.dataset.count = String(visible.length);
  elements.spread.innerHTML = visible.map((resource, offset) => {
    const source = escapeHtml(encodePath(resource.path));
    const label = escapeHtml(resource.name);
    if (resource.type === 'pdf') {
      return `<div class="spread-page"><iframe class="pdf-page" src="${source}#toolbar=1&navpanes=0" title="${label}"></iframe><span class="page-label">${label}</span></div>`;
    }
    // Show the lightweight preview in the spread; the dialog loads the full-resolution original.
    const displaySource = resource.preview ? escapeHtml(encodePath(resource.preview)) : source;
    return `<button class="spread-page" data-image="${source}" aria-label="放大查看 ${label}"><img src="${displaySource}" alt="${label}" loading="lazy" decoding="async"><span class="page-label">${label}</span></button>`;
  }).join('');
  elements.spreadPosition.textContent = `${state.spreadIndex + 1}–${Math.min(state.spreadIndex + count, pages.length)} / ${pages.length} 份资料`;
  elements.previousSpread.disabled = state.spreadIndex === 0;
  elements.nextSpread.disabled = state.spreadIndex + count >= pages.length;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return '0:00';
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function stopAudio() {
  if (!state.audio) return;
  state.audio.pause();
  state.audio = null;
  document.querySelectorAll('.play-button').forEach((button) => {
    button.classList.remove('playing');
    button.textContent = '▶';
  });
}

function renderAudios(audios) {
  stopAudio();
  elements.audioSection.hidden = audios.length === 0;
  elements.emptyAudio.hidden = audios.length > 0;
  elements.audioGrid.innerHTML = audios.map((audio, index) => `
    <article class="audio-card" data-audio-index="${index}">
      <button class="play-button" aria-label="播放 ${escapeHtml(audio.name)}">▶</button>
      <div class="audio-info"><div class="audio-name" title="${escapeHtml(audio.name)}">${escapeHtml(audio.name)}</div><div class="audio-category">${escapeHtml(audio.group || '练习音频')}</div><input class="audio-progress" type="range" min="0" max="100" value="0" aria-label="音频进度"></div>
      <span class="audio-duration">--:--</span>
      <audio preload="metadata" src="${escapeHtml(encodePath(audio.path))}"></audio>
    </article>
  `).join('');
}

function renderOtherFiles(files) {
  if (!files.length) return;
  const extras = files.map((file) => `<a class="audio-card extra-file" href="${escapeHtml(encodePath(file.path))}" target="_blank" rel="noopener"><span class="stat-icon stat-pages">↗</span><div class="audio-info"><div class="audio-name">${escapeHtml(file.name)}</div><div class="audio-category">${escapeHtml(file.group || '课程附件')}</div></div></a>`).join('');
  elements.audioGrid.insertAdjacentHTML('beforeend', extras);
}

function changeSpread(direction) {
  const pages = currentPages();
  const step = spreadSize();
  const next = state.spreadIndex + direction * step;
  if (next < 0 || next >= pages.length) return;
  state.spreadIndex = next;
  renderSpread(pages);
}

function selectLesson(index) {
  if (index < 0 || index >= state.lessons.length) return;
  state.lessonIndex = index;
  state.spreadIndex = 0;
  renderLesson();
  // Keep keyboard focus out of search/range controls after a lesson-button click.
  if (document.activeElement instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
    document.activeElement.blur();
  }
  elements.spread.closest('.materials-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
  closeMobileMenu();
}

function closeMobileMenu() {
  elements.sidebar.classList.remove('mobile-open');
  elements.backdrop.classList.remove('visible');
}

let toastTimer;
function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elements.toast.classList.remove('show'), 1800);
}

function changeZoom(direction) {
  state.zoom = Math.max(.65, Math.min(1.35, state.zoom + direction * .1));
  document.querySelectorAll('.spread-page img').forEach((image) => {
    image.style.width = `${100 * state.zoom}%`;
    image.style.maxWidth = 'none';
  });
  elements.zoomValue.textContent = state.zoom === 1 ? '适合页面' : `${Math.round(state.zoom * 100)}%`;
}

async function loadLessons() {
  // Local server exposes a live API; static hosts (e.g. GitHub Pages) use the generated manifest.
  try {
    const response = await fetch('api/lessons');
    const contentType = response.headers.get('content-type') || '';
    if (response.ok && contentType.includes('application/json')) {
      const lessons = await response.json();
      if (Array.isArray(lessons) && lessons.length) {
        return lessons.map((lesson) => ({
          ...lesson,
          resources: lesson.resources.map((resource) => ({
            ...resource,
            path: resource.path.replace(/^\/materials\//, '从零起步基础教学/'),
          })),
        }));
      }
    }
  } catch { /* fall through to the static manifest */ }
  const response = await fetch(`lessons.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!response.ok) throw new Error('课程清单读取失败，请先运行 node generate-manifest.js 生成 lessons.json');
  return response.json();
}

async function init() {
  try {
    state.lessons = await loadLessons();
    if (!state.lessons.length) throw new Error('没有找到课程文件夹，请确认“从零起步基础教学”目录存在。');
    setLessonFromUrl();
    renderFilters();
    renderLesson();
  } catch (error) {
    elements.title.textContent = '暂时无法读取课程';
    elements.subtitle.textContent = error.message;
    elements.spread.innerHTML = `<div class="spread-empty"><div><strong>课程加载失败</strong>${escapeHtml(error.message)}<br><br>请通过项目内的启动命令运行网页，不要直接打开 HTML 文件。</div></div>`;
    elements.lessonList.innerHTML = '<div class="spread-empty">课程目录不可用</div>';
  }
}

elements.lessonList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-number]');
  if (button) selectLesson(state.lessons.findIndex((lesson) => lesson.number === Number(button.dataset.number)));
});
elements.search.addEventListener('input', () => { state.search = elements.search.value.trim(); renderLessonList(); });
elements.quickFilter.addEventListener('click', (event) => {
  const button = event.target.closest('[data-filter]');
  if (!button) return;
  state.filter = button.dataset.filter;
  renderFilters();
  renderLessonList();
});
elements.previousLesson.addEventListener('click', () => selectLesson(state.lessonIndex - 1));
elements.nextLesson.addEventListener('click', () => selectLesson(state.lessonIndex + 1));
elements.previousSpread.addEventListener('click', () => changeSpread(-1));
elements.nextSpread.addEventListener('click', () => changeSpread(1));
$('#mobile-menu').addEventListener('click', () => { elements.sidebar.classList.add('mobile-open'); elements.backdrop.classList.add('visible'); });
elements.backdrop.addEventListener('click', closeMobileMenu);
$('#theme-toggle').addEventListener('click', () => {
  document.documentElement.classList.toggle('dark-mode');
  localStorage.setItem('guitar-dark-mode', document.documentElement.classList.contains('dark-mode') ? 'on' : 'off');
});
$('#zoom-in').addEventListener('click', () => changeZoom(1));
$('#zoom-out').addEventListener('click', () => changeZoom(-1));
$('#fullscreen').addEventListener('click', async () => {
  const target = $('#spread-frame');
  try {
    if (!document.fullscreenElement) await target.requestFullscreen();
    else await document.exitFullscreen();
  } catch { showToast('当前浏览器无法开启全屏'); }
});

// In-page immersive mode: fixed overlay inside the page (no OS fullscreen),
// centered spread, keyboard lesson navigation still works, Esc exits.
function updateSpreadToggle() {
  const button = $('#spread-toggle');
  if (!button) return;
  const labels = { 2: '▥▥', 3: '▥▥▥', 4: '▥▥▥▥', 5: '▥▥▥▥▥' };
  const next = { 3: 4, 4: 5, 5: 2, 2: 3 };
  button.textContent = labels[state.fullscreenCount];
  button.title = `当前 ${state.fullscreenCount} 页 · 点击切换为 ${next[state.fullscreenCount]} 页`;
}
function setImmersive(on) {
  $('#spread-frame').classList.toggle('immersive', on);
  document.body.classList.toggle('immersive-open', on);
  $('#immersive').setAttribute('aria-pressed', String(on));
  // Align the spread to the current page count.
  state.spreadIndex = Math.floor(state.spreadIndex / spreadSize()) * spreadSize();
  renderSpread(currentPages());
  updateSpreadToggle();
  if (on) showToast('网页全屏 · ← → 切换课时 · Esc 退出');
}
$('#immersive').addEventListener('click', () => setImmersive(!$('#spread-frame').classList.contains('immersive')));
$('#immersive-exit').addEventListener('click', () => setImmersive(false));
$('#spread-toggle').addEventListener('click', () => {
  const next = { 3: 4, 4: 5, 5: 2, 2: 3 };
  state.fullscreenCount = next[state.fullscreenCount];
  localStorage.setItem('guitar-fullscreen-count', String(state.fullscreenCount));
  state.spreadIndex = Math.floor(state.spreadIndex / spreadSize()) * spreadSize();
  renderSpread(currentPages());
  updateSpreadToggle();
});
// Re-render when OS fullscreen is entered/left (including Esc exit).
document.addEventListener('fullscreenchange', () => {
  state.spreadIndex = Math.floor(state.spreadIndex / spreadSize()) * spreadSize();
  renderSpread(currentPages());
  updateSpreadToggle();
});
updateSpreadToggle();

elements.spread.addEventListener('click', (event) => {
  const page = event.target.closest('[data-image]');
  if (!page) return;
  elements.dialogImage.src = page.dataset.image;
  if (typeof elements.dialog.showModal === 'function') elements.dialog.showModal();
});
$('#dialog-close').addEventListener('click', () => elements.dialog.close());
elements.dialog.addEventListener('click', (event) => { if (event.target === elements.dialog) elements.dialog.close(); });

elements.audioGrid.addEventListener('click', (event) => {
  const button = event.target.closest('.play-button');
  if (!button) return;
  const card = button.closest('.audio-card');
  const audio = card.querySelector('audio');
  if (state.audio === audio) {
    if (audio.paused) audio.play(); else audio.pause();
    return;
  }
  stopAudio();
  state.audio = audio;
  audio.play().catch(() => showToast('音频无法播放，请确认文件存在'));
});
elements.audioGrid.addEventListener('input', (event) => {
  const progress = event.target.closest('.audio-progress');
  if (!progress) return;
  const audio = progress.closest('.audio-card').querySelector('audio');
  if (Number.isFinite(audio.duration)) audio.currentTime = (Number(progress.value) / 100) * audio.duration;
});
elements.audioGrid.addEventListener('loadedmetadata', (event) => {
  if (event.target.tagName !== 'AUDIO') return;
  const card = event.target.closest('.audio-card');
  if (card) card.querySelector('.audio-duration').textContent = formatDuration(event.target.duration);
}, true);
elements.audioGrid.addEventListener('timeupdate', (event) => {
  if (event.target.tagName !== 'AUDIO') return;
  const audio = event.target;
  const card = audio.closest('.audio-card');
  if (!card || !Number.isFinite(audio.duration)) return;
  card.querySelector('.audio-progress').value = String((audio.currentTime / audio.duration) * 100);
  card.querySelector('.audio-duration').textContent = `${formatDuration(audio.currentTime)} / ${formatDuration(audio.duration)}`;
}, true);
elements.audioGrid.addEventListener('play', (event) => {
  if (event.target.tagName !== 'AUDIO') return;
  const button = event.target.closest('.audio-card').querySelector('.play-button');
  button.classList.add('playing');
  button.textContent = 'Ⅱ';
}, true);
elements.audioGrid.addEventListener('ended', (event) => {
  if (event.target.tagName !== 'AUDIO') return;
  if (state.audio === event.target) state.audio = null;
  const card = event.target.closest('.audio-card');
  if (!card) return;
  card.querySelector('.audio-progress').value = '0';
  card.querySelector('.audio-duration').textContent = formatDuration(event.target.duration);
}, true);
elements.audioGrid.addEventListener('pause', (event) => {
  if (event.target.tagName !== 'AUDIO') return;
  const card = event.target.closest('.audio-card');
  if (!card) return;
  const button = card.querySelector('.play-button');
  button.classList.remove('playing');
  button.textContent = '▶';
}, true);

document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    elements.search.focus();
    return;
  }
  if (event.key === 'Escape') {
    closeMobileMenu();
    if (document.activeElement === elements.search) elements.search.blur();
    if ($('#spread-frame').classList.contains('immersive')) setImmersive(false);
    return;
  }
  // Enter leaves search mode, so arrow navigation is immediately available again.
  if (event.key === 'Enter' && document.activeElement === elements.search) {
    event.preventDefault();
    elements.search.blur();
    return;
  }
  const target = event.target;
  const isTextEditing = target instanceof HTMLElement && (
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable
  );
  // Range sliders keep their native arrow behavior; PageUp/PageDown still turns lesson pages.
  const isRange = target instanceof HTMLInputElement && target.type === 'range';
  // R logs one practice session (works everywhere, including fullscreen).
  if (event.key.toLowerCase() === 'r' && !event.metaKey && !event.ctrlKey && !event.altKey && !isTextEditing) {
    event.preventDefault();
    logPractice();
    return;
  }
  if (event.key === 'ArrowLeft' && !isTextEditing && !isRange) {
    event.preventDefault();
    selectLesson(state.lessonIndex - 1);
    return;
  }
  if (event.key === 'ArrowRight' && !isTextEditing && !isRange) {
    event.preventDefault();
    selectLesson(state.lessonIndex + 1);
    return;
  }
  if (event.key === 'PageDown') { event.preventDefault(); changeSpread(1); }
  if (event.key === 'PageUp') { event.preventDefault(); changeSpread(-1); }
});

if (localStorage.getItem('guitar-dark-mode') === 'on') document.documentElement.classList.add('dark-mode');
init();
