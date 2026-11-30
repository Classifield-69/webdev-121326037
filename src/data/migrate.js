'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_DIR = path.join(__dirname, '..', '..', 'migrations');
const NAME = /^\d{3}_[a-z0-9_]+\.sql$/;

// Прилага неприложените миграции по номер, всяка в собствена транзакция заедно с реда
// в schema_migrations. Връща имената на приложените. Вече приложен, но редактиран файл спира всичко.
async function runMigrations(db, { dir = DEFAULT_DIR } = {}) {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    text PRIMARY KEY,
    checksum   text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);

  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const badName = files.find((f) => !NAME.test(f));
  if (badName) throw new Error(`Миграция с грешно име: ${badName} (очаква се NNN_име.sql).`);
  for (let i = 1; i < files.length; i++) {
    if (files[i].slice(0, 3) === files[i - 1].slice(0, 3)) {
      throw new Error(`Два файла с един номер: ${files[i - 1]} и ${files[i]}.`);
    }
  }

  const { rows } = await db.query('SELECT version, checksum FROM schema_migrations');
  const done = new Map(rows.map((r) => [r.version, r.checksum]));
  const applied = [];

  for (const file of files) {
    const version = file.slice(0, -'.sql'.length);
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const checksum = crypto.createHash('sha256').update(sql).digest('hex');

    if (done.has(version)) {
      if (done.get(version) !== checksum) {
        throw new Error(`Миграция ${version} е редактирана след прилагане (checksum не съвпада). Напиши нова миграция.`);
      }
      continue;
    }

    try {
      await db.tx(async (t) => {
        await t.exec(sql);
        await t.query('INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)', [version, checksum]);
      });
    } catch (err) {
      throw new Error(`Миграция ${version} се провали: ${err.message}`, { cause: err });
    }
    applied.push(version);
  }
  return applied;
}

module.exports = { runMigrations };
