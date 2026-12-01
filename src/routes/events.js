'use strict';
// /api/events: списък (AC-2), едно събитие, създаване (AC-12), редакция (AC-18), чернова (AC-19).
// Правата и правилата са в eventService; грешките стигат до errorHandler сами (Express 5).
const express = require('express');
const { toId, queryInt } = require('./params');

function createEventsRouter({ events, registrations, drafts }) {
  const router = express.Router();

  // upcoming=1 се приема и се игнорира: списъкът винаги е само с предстоящите.
  router.get('/', async (req, res) => {
    const list = await events.listUpcoming(req.user, {
      clubId: queryInt(req.query.club_id),
      limit: queryInt(req.query.limit),
    });
    res.json({ events: list });
  });

  // AC-19: { draft, source: 'model' | 'fallback' }. Нищо не се записва — организаторът
  // преглежда черновата и я праща с POST /api/events. Преди /:id, за да е ясно, че не е id.
  router.post('/draft', async (req, res) => {
    res.json(await drafts.draft(req.user, req.body?.text));
  });

  router.get('/:id', async (req, res) => {
    res.json({ event: await events.get(req.user, toId(req.params.id)) });
  });

  router.post('/', async (req, res) => {
    const event = await events.create(req.user, req.body?.club_id, req.body);
    res.status(201).json({ event });
  });

  router.patch('/:id', async (req, res) => {
    res.json({ event: await events.update(req.user, toId(req.params.id), req.body) });
  });

  // AC-6…10: 201 и събитието с новите free_seats, за да ги покаже UI без презареждане.
  router.post('/:id/registrations', async (req, res) => {
    res.status(201).json({ event: await registrations.register(req.user, toId(req.params.id)) });
  });

  // AC-11: „me“ в пътя — всеки отписва само себе си; чужд потребител не може да се посочи.
  router.delete('/:id/registrations/me', async (req, res) => {
    await registrations.cancel(req.user, toId(req.params.id));
    res.status(204).end();
  });

  return router;
}

module.exports = { createEventsRouter };
