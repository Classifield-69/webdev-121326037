'use strict';
// Записване (AC-6…10), отписване (AC-11) и моите записвания.
// Същите функции ще вика MCP (register, cancel_registration, my_registrations), затова
// правилата и съобщенията са тук, а не в route-а (AC-13).
const events = require('../data/events');
const memberships = require('../data/memberships');
const registrations = require('../data/registrations');
const { forbidden, notFound, conflict } = require('./errors');
const { isId, requireUser } = require('./validate');
const { toEvent } = require('./eventService');

const MSG = {
  noEvent: 'Няма такова събитие.',
  notMember: 'Присъедини се към клуба, за да се запишеш.', // AC-10
  started: 'Събитието вече е започнало.',                  // AC-9
  already: 'Вече си записан за това събитие.',              // AC-8
  full: 'Събитието е пълно.',                               // AC-7, AC-13
  notRegistered: 'Не си записан за това събитие.',
};

function createRegistrationService(db, { now = () => new Date() } = {}) {
  // Ред на проверките: 404 → 403 → започнало → вече записан → пълно.
  // „Вече записан“ е преди „пълно“: на записания това е полезното изречение.
  async function register(user, eventId) {
    requireUser(user);
    if (!isId(eventId)) throw notFound(MSG.noEvent);
    const at = now();
    try {
      await db.tx(async (t) => {
        // FOR UPDATE: втора транзакция за същото събитие чака тук до COMMIT на първата
        // и после брои вече с нейния ред. Така редовете не надвишават capacity (AC-8).
        const event = await events.lockById(t, eventId);
        if (!event) throw notFound(MSG.noEvent);
        if (!(await memberships.findRole(t, user.id, event.club_id))) throw forbidden(MSG.notMember);
        if (new Date(event.starts_at) <= at) throw conflict(MSG.started);
        if (await registrations.exists(t, user.id, eventId)) throw conflict(MSG.already);
        if (await registrations.countForEvent(t, eventId) >= event.capacity) throw conflict(MSG.full);
        await registrations.insert(t, user.id, eventId);
      });
    } catch (err) {
      // Последна защита: PRIMARY KEY (user_id, event_id) не пуска втори ред.
      if (err.code === '23505') throw conflict(MSG.already);
      throw err;
    }
    // След COMMIT: free_seats и is_registered както ги вижда всеки друг (AC-6).
    return toEvent(await events.findForUser(db, eventId, user.id));
  }

  // Не се брои нищо, затова не трябва заключване: DELETE сам по себе си е атомарен.
  async function cancel(user, eventId) {
    requireUser(user);
    const event = isId(eventId) ? await events.findBasic(db, eventId) : null;
    if (!event) throw notFound(MSG.noEvent);
    // Записът за започнало събитие остава: кой е бил записан, е история.
    if (new Date(event.starts_at) <= now()) throw conflict(MSG.started);
    if (!(await registrations.remove(db, user.id, eventId))) throw notFound(MSG.notRegistered);
  }

  async function listMine(user) {
    requireUser(user);
    return (await events.listRegisteredUpcoming(db, { userId: user.id, now: now() })).map(toEvent);
  }

  return { register, cancel, listMine };
}

module.exports = { createRegistrationService };
