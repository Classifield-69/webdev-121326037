'use strict';
// /api/tags: списъкът с тагове за формата за събитие.
const express = require('express');

function createTagsRouter({ tags }) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    res.json({ tags: await tags.list(req.user) });
  });

  return router;
}

module.exports = { createTagsRouter };
