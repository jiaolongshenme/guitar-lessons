// Shared helpers for the lesson manifest generators (server.js & generate-manifest.js).
const fs = require('node:fs');
const path = require('node:path');

// Manually verified song titles (read from the sheet-music images) for lessons
// whose audio filenames don't reveal a song name. Keys are lesson numbers.
let overrides = {};
try {
  overrides = JSON.parse(fs.readFileSync(path.join(__dirname, 'song-overrides.json'), 'utf8'));
} catch { /* overrides file missing — fall back to audio-derived names only */ }

// Derive a song name for a lesson: manual override first, then first practice audio.
function songName(lessonNumber, resources) {
  const override = overrides[String(lessonNumber)];
  if (override) return override;
  return songNameFromResources(resources);
}

// Derive a song name from the first practice-audio filename of a lesson.
// Strips extensions, accompaniment/tempo suffixes and performer suffixes.
// Returns '' when the lesson has no usable audio song name (caller falls back to 第 N 课).
function songNameFromResources(resources) {
  const audio = resources.find((resource) => resource.type === 'audio');
  if (!audio) return '';
  let name = audio.name.replace(/\.[^.]+$/, '');
  // Drop parenthesised annotations such as （原速度85）/（1）.
  name = name.replace(/[（(][^（()）]*[)）]/g, '');
  // Drop trailing accompaniment / arrangement markers.
  name = name.replace(/(伴奏|和声|主旋律|慢速度|原速度)\s*\d*\s*$/g, '');
  // Drop a trailing "-performer" suffix (e.g. 秋天来了-倾向乐队).
  name = name.replace(/[-–—][^-–—]{1,12}$/, (match) => (/乐队|老师|制作|版/.test(match) ? '' : match));
  name = name.trim();
  // Pure exercise codes like "1645" are not song names.
  if (!name || /^[\d到\s]+$/.test(name)) return '';
  return name;
}

module.exports = { songName, songNameFromResources };
