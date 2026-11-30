'use strict';
// /api/me/*: данните на вписания потребител.
const express = require('express');

function createMeRouter({ registrations }) {
  const router = express.Router();

  router.get('/registrations', async (req, res) => {
    res.json({ events: await registrations.listMine(req.user) });
  });

  return router;
}

module.exports = { createMeRouter };
