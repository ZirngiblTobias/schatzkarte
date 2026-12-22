'use strict';

/**
 * GET   /api/data      – alles, was die Oberfläche braucht, in einer Antwort
 * PATCH /api/settings  – Einstellungen ändern
 *
 * Die Datenmenge eines privaten Vermögens ist klein (ein paar Dutzend Positionen),
 * deshalb lädt die App einfach immer den kompletten Stand. Summen, Sparquote und
 * Prognose rechnet der Browser daraus selbst (public/js/finance.js).
 */

const express = require('express');
const { SETTINGS } = require('../presets');
const { badRequest, toCents, toBasisPoints } = require('../validation');

/** Eingabe aus dem Formular in den gespeicherten Wert umrechnen (Euro -> Cent, Prozent -> bp). */
function convertSetting(key, raw) {
  const def = SETTINGS[key];
  let value;
  if (key.endsWith('_cents')) value = raw === '' || raw === null ? 0 : toCents(raw);
  else if (key.endsWith('_bp')) value = toBasisPoints(raw);
  else value = typeof raw === 'boolean' ? Number(raw) : Number(raw);
  if (value === null || !Number.isInteger(value) || value < def.min || value > def.max) {
    throw badRequest(`${def.label} ist ungültig (erlaubt: ${def.range}).`);
  }
  return value;
}

module.exports = function dataRoutes({ db, today, portfolio }) {
  const router = express.Router();

  router.get('/data', (_req, res) => {
    res.json({
      today: today(),
      settings: portfolio.readSettings(),
      categories: db.prepare('SELECT id, name, icon, color, kind, return_bp, sort FROM categories ORDER BY sort, id').all(),
      assets: db
        .prepare(
          `SELECT id, category_id, name, institution, note, value_cents, value_date, quantity, invested_cents,
                  monthly_cents, return_bp, archived
           FROM assets ORDER BY archived, value_cents DESC, id`
        )
        .all(),
      goals: db.prepare('SELECT id, name, icon, target_cents, target_date FROM goals ORDER BY target_cents, id').all(),
      history: portfolio.netWorthHistory()
    });
  });

  router.patch('/settings', (req, res) => {
    const body = req.body || {};
    const updates = Object.entries(body).filter(([key]) => key in SETTINGS);
    if (!updates.length) throw badRequest('Keine gültigen Einstellungen übergeben.');
    const converted = updates.map(([key, raw]) => [key, convertSetting(key, raw)]);
    db.transaction(() => converted.forEach(([key, value]) => portfolio.writeSetting(key, value)))();
    res.json(portfolio.readSettings());
  });

  return router;
};
