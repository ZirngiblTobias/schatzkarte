'use strict';

/**
 * POST   /api/categories           – neue Kategorie
 * PATCH  /api/categories/:id       – ändern (Name, Symbol, Farbe, Art, Rendite)
 * POST   /api/categories/:id/move  – in der Reihenfolge nach oben/unten {direction: -1|1}
 * DELETE /api/categories/:id?move_to=ID – löschen; Positionen vorher in move_to verschieben
 */

const express = require('express');
const { badRequest, notFound, conflict, parseId, cleanText, cleanEmoji, validColor, toBasisPoints } = require('../validation');

function readCategory(body, existing = {}) {
  const name = body.name !== undefined ? cleanText(body.name, 40) : existing.name;
  if (!name) throw badRequest('Bitte gib der Kategorie einen Namen.');
  const kind = body.kind !== undefined ? body.kind : existing.kind || 'asset';
  if (!['asset', 'liability'].includes(kind)) throw badRequest('Unbekannte Art.');
  let returnBp = existing.return_bp ?? 0;
  if (body.return !== undefined) {
    returnBp = toBasisPoints(body.return);
    if (returnBp === null) throw badRequest('Die Rendite muss zwischen −50 und 50 % liegen.');
  }
  const color = body.color !== undefined ? body.color : existing.color || '#3b6fe0';
  if (!validColor(color)) throw badRequest('Ungültige Farbe.');
  return {
    name,
    icon: body.icon !== undefined ? cleanEmoji(body.icon, '💰') : existing.icon || '💰',
    color,
    kind,
    return_bp: returnBp
  };
}

module.exports = function categoryRoutes({ db }) {
  const router = express.Router();
  const find = (id) => db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  const findOr404 = (raw) => {
    const row = find(parseId(raw));
    if (!row) throw notFound('Kategorie nicht gefunden.');
    return row;
  };

  router.post('/', (req, res) => {
    const c = readCategory(req.body || {});
    const sort = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS s FROM categories').get().s;
    const info = db
      .prepare('INSERT INTO categories(name, icon, color, kind, return_bp, sort) VALUES (?, ?, ?, ?, ?, ?)')
      .run(c.name, c.icon, c.color, c.kind, c.return_bp, sort);
    res.status(201).json(find(info.lastInsertRowid));
  });

  router.patch('/:id', (req, res) => {
    const existing = findOr404(req.params.id);
    const c = readCategory(req.body || {}, existing);
    db.prepare('UPDATE categories SET name = ?, icon = ?, color = ?, kind = ?, return_bp = ? WHERE id = ?').run(
      c.name,
      c.icon,
      c.color,
      c.kind,
      c.return_bp,
      existing.id
    );
    res.json(find(existing.id));
  });

  router.post('/:id/move', (req, res) => {
    const cat = findOr404(req.params.id);
    const direction = Number(req.body?.direction) < 0 ? -1 : 1;
    const ordered = db.prepare('SELECT id FROM categories ORDER BY sort, id').all().map((r) => r.id);
    const i = ordered.indexOf(cat.id);
    const j = i + direction;
    if (j >= 0 && j < ordered.length) [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    const setSort = db.prepare('UPDATE categories SET sort = ? WHERE id = ?');
    db.transaction(() => ordered.forEach((id, index) => setSort.run(index, id)))();
    res.json({ ok: true });
  });

  router.delete('/:id', (req, res) => {
    const cat = findOr404(req.params.id);
    const count = db.prepare('SELECT COUNT(*) AS n FROM assets WHERE category_id = ?').get(cat.id).n;
    if (count) {
      const target = req.query.move_to ? find(parseId(req.query.move_to)) : null;
      if (!target || target.id === cat.id) {
        throw conflict(`In „${cat.name}“ liegen noch ${count} Position(en). Wähle eine Kategorie, in die sie verschoben werden.`);
      }
      db.transaction(() => {
        db.prepare('UPDATE assets SET category_id = ? WHERE category_id = ?').run(target.id, cat.id);
        db.prepare('DELETE FROM categories WHERE id = ?').run(cat.id);
      })();
    } else {
      db.prepare('DELETE FROM categories WHERE id = ?').run(cat.id);
    }
    res.status(204).end();
  });

  return router;
};
