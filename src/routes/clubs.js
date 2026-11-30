'use strict';
// /api/clubs: списък и присъединяване. Само чете заявката и избира статус.
const express = require('express');
const { toId } = require('./params');

function createClubsRouter({ clubs }) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    res.json({ clubs: await clubs.list(req.user) });
  });

  router.post('/:id/members', async (req, res) => {
    res.status(201).json({ club: await clubs.join(req.user, toId(req.params.id)) });
  });

  return router;
}

module.exports = { createClubsRouter };
