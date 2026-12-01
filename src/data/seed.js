'use strict';
// Начални данни: само клубове и тагове. Потребители, организатори и събития идват във Фаза 4.
// Идемпотентно: ON CONFLICT (name) DO NOTHING — повторно пускане не добавя и не презаписва нищо.

const CLUBS = [
  { name: 'Шахматен клуб', description: 'Турнири, разбор на партии и обучение за начинаещи.' },
  { name: 'Клуб по програмиране', description: 'Хакатони, кодови ревюта и лекции от практици.' },
  { name: 'Фотографски клуб', description: 'Фоторазходки, работа със светлина и обработка на снимки.' },
  { name: 'Планинарски клуб', description: 'Уикенд преходи във Витоша, Рила и Пирин.' },
  { name: 'Клуб по настолни игри', description: 'Игрални вечери и турнири по настолни игри.' },
];

// Затворен списък: draftService (Фаза 5) приема от модела само тагове оттук.
const TAGS = [
  'спорт', 'технологии', 'програмиране', 'наука', 'изкуство', 'фотография', 'музика',
  'игри', 'природа', 'турнир', 'лекция', 'работилница', 'доброволчество', 'кариера',
];

// Връща колко реда са добавени. Броим по RETURNING, защото pg и PGlite връщат броя засегнати редове в различни полета.
async function runSeed(db) {
  return db.tx(async (t) => {
    let clubs = 0;
    for (const club of CLUBS) {
      const { rows } = await t.query(
        'INSERT INTO clubs (name, description) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING RETURNING id',
        [club.name, club.description]);
      clubs += rows.length;
    }
    let tags = 0;
    for (const name of TAGS) {
      const { rows } = await t.query(
        'INSERT INTO tags (name) VALUES ($1) ON CONFLICT (name) DO NOTHING RETURNING id', [name]);
      tags += rows.length;
    }
    return { clubs, tags };
  });
}

module.exports = { runSeed, CLUBS, TAGS };
