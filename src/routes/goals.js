'use strict';

/**
 * Sparziele.
 * POST   /api/goals      {name, icon, target, target_date?}
 * PATCH  /api/goals/:id
 * DELETE /api/goals/:id
 */

const express = require('express');
const { badRequest, notFound, parseId, cleanText, cleanEmoji, toCents, validDate } = require('../validation');

function readGoal(body, existing = {}) {
  const name = body.name !== undefined ? cleanText(body.name, 60) : existing.name;
  if (!name) throw badRequest('Bitte gib dem Ziel einen Namen.');
  let target = existing.target_cents;
  if (body.target !== undefined) {
    target = toCents(body.target);
    if (!target) throw badRequest('Bitte gib einen Zielbetrag an.');
  }
  if (!target) throw badRequest('Bitte gib einen Zielbetrag an.');
  let targetDate = existing.target_date ?? null;
  if (body.target_date !== undefined) {
    targetDate = body.target_date || null;
    if (targetDate && !validDate(targetDate)) throw badRequest('Ungültiges Datum.');
  }
  return {
    name,
    icon: body.icon !== undefined ? cleanEmoji(body.icon, '🎯') : existing.icon || '🎯',
    target_cents: target,
    target_date: targetDate
  };
}

module.exports = function goalRoutes({ db }) {
  const router = express.Router();
  const find = (id) => db.prepare('SELECT * FROM goals WHERE id = ?').get(id);
  const findOr404 = (raw) => {
    const row = find(parseId(raw));
    if (!row) throw notFound('Ziel nicht gefunden.');
    return row;
  };

  router.post('/', (req, res) => {
    const g = readGoal(req.body || {});
    const info = db.prepare('INSERT INTO goals(name, icon, target_cents, target_date) VALUES (@name, @icon, @target_cents, @target_date)').run(g);
    res.status(201).json(find(info.lastInsertRowid));
  });

  router.patch('/:id', (req, res) => {
    const existing = findOr404(req.params.id);
    const g = readGoal(req.body || {}, existing);
    db.prepare('UPDATE goals SET name = @name, icon = @icon, target_cents = @target_cents, target_date = @target_date WHERE id = @id').run({ ...g, id: existing.id });
    res.json(find(existing.id));
  });

  router.delete('/:id', (req, res) => {
    const existing = findOr404(req.params.id);
    db.prepare('DELETE FROM goals WHERE id = ?').run(existing.id);
    res.status(204).end();
  });

  return router;
};
