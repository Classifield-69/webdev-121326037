'use strict';
// Детерминистичната резервна чернова (SPEC: The model feature, AC-19). Работи без мрежа и без ключ:
// заглавие от първите думи, резюме = описанието, тагове по ключови думи от затворения списък tags.
// Лимитите са тези на eventService, за да може черновата да се запише без промени.

const TITLE_MAX = 120;
const SUMMARY_MAX = 280;
const TAGS_MAX = 5;
const TITLE_WORDS = 6;
const ROOT_MIN = 4;

// Реже до max знака на граница на дума и слага „…“; дума по-дълга от max се реже твърдо.
function clip(text, max) {
  if (text.length <= max) return text;
  let cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  if (space > 0) cut = cut.slice(0, space);
  return `${cut.trimEnd()}…`;
}

function title(text) {
  const words = text.split(/\s+/).slice(0, TITLE_WORDS).join(' ');
  // Препинателен знак в края на шестата дума („зала 210,“) не е част от заглавие.
  const trimmed = clip(words.replace(/[\s.,;:!?…–—-]+$/u, ''), TITLE_MAX);
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

// Коренът е името без последната буква, но поне 4 знака: „турнир“ хваща „турнира“,
// „спорт“ — „спортен“, а „игри“ (4 знака) се търси целият. Само в началото на дума.
function matchTags(text, tagNames) {
  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  const found = [];
  for (const name of tagNames) {
    const root = name.length - 1 >= ROOT_MIN ? name.slice(0, -1) : name;
    if (words.some((w) => w.startsWith(root))) found.push(name);
    if (found.length === TAGS_MAX) break;
  }
  return found;
}

// text: вече проверено и подрязано описание (1–300 знака). tagNames: имената от tags, в реда им там.
function fallbackDraft(text, tagNames) {
  const clean = text.trim();
  return { title: title(clean), summary: clip(clean, SUMMARY_MAX), tags: matchTags(clean, tagNames) };
}

module.exports = { fallbackDraft, clip, TITLE_MAX, SUMMARY_MAX, TAGS_MAX };
