'use strict';
// Търси стойностите от .env (или от подадения файл) в цялата git история: всеки commit,
// всеки клон, всеки diff. Печата само името на променливата и броя commit-и, никога стойността.
//   node scripts/secrets-in-history.js [път до .env]
// Изход 0: нито една стойност не е в историята; 1: има съвпадение; 2: грешка при четене.
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const MIN_LENGTH = 8; // по-кратки стойности (порт, "true") дават само шум
// Не са тайни: адресът и името на модела са в .env.example и в кода нарочно.
const NOT_SECRET = new Set(['PORT', 'PUBLIC_BASE_URL', 'MODEL_NAME', 'NODE_ENV']);

function parseEnv(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let value = m[2];
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    out.push([m[1], value]);
  }
  return out;
}

// За адрес на база търсим и паролата отделно: тя е тайната, а хостът се сменя.
function needles(name, value) {
  const list = [[name, value]];
  if (/^postgres(ql)?:\/\//.test(value)) {
    try {
      const password = decodeURIComponent(new URL(value).password);
      if (password) list.push([`${name} (паролата)`, password]);
    } catch { /* невалиден адрес: търсим само целия низ */ }
  }
  return list;
}

function main() {
  const file = process.argv[2] ?? '.env';
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    console.error(`Не мога да прочета ${file}: ${err.code}`);
    return 2;
  }

  // Всеки commit от всички refs с пълния diff; %H отделя commit-ите, за да ги броим.
  const log = spawnSync('git', ['log', '--all', '--full-history', '-p', '--no-color', '--format=@@COMMIT %H'],
    { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  if (log.status !== 0) {
    console.error(`git log падна: ${log.stderr.trim()}`);
    return 2;
  }
  const commits = log.stdout.split('@@COMMIT ').slice(1);
  console.log(`Проверени commit-и: ${commits.length}`);

  let found = 0;
  for (const [name, value] of parseEnv(text)) {
    if (NOT_SECRET.has(name)) continue;
    if (value.length < MIN_LENGTH) {
      console.log(`${name}: пропусната (празна или под ${MIN_LENGTH} знака)`);
      continue;
    }
    for (const [label, needle] of needles(name, value)) {
      if (needle.length < MIN_LENGTH) continue;
      const hits = commits.filter((c) => c.includes(needle)).length;
      console.log(`${label}: ${hits ? `НАМЕРЕНА в ${hits} commit(а)` : 'няма я в историята'}`);
      if (hits) found += 1;
    }
  }
  return found ? 1 : 0;
}

process.exitCode = main();
