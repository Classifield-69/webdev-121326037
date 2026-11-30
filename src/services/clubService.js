'use strict';
// Клубове: списък с ролята на потребителя и присъединяване като член.
// Организатор се става само чрез scripts/make-organizer.js (решение от Фаза 2).
const clubs = require('../data/clubs');
const memberships = require('../data/memberships');
const { notFound, conflict } = require('./errors');
const { isId, requireUser } = require('./validate');

const MSG = {
  noClub: 'Няма такъв клуб.',
  already: 'Вече си член на този клуб.',
};

function createClubService(db) {
  async function list(user) {
    requireUser(user);
    return clubs.listWithRole(db, user.id);
  }

  async function join(user, clubId) {
    requireUser(user);
    if (!isId(clubId)) throw notFound(MSG.noClub);
    return db.tx(async (t) => {
      if (!(await clubs.findWithRole(t, clubId, user.id))) throw notFound(MSG.noClub);
      // ON CONFLICT DO NOTHING: съществуваща роля (и organizer) не се пипа.
      if (!(await memberships.insertMember(t, user.id, clubId))) throw conflict(MSG.already);
      return clubs.findWithRole(t, clubId, user.id);
    });
  }

  return { list, join };
}

module.exports = { createClubService };
