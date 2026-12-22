'use strict';

/**
 * GET  /api/backup                – alle Daten als JSON-Datei
 * POST /api/restore               – Backup einspielen, ersetzt ALLE Daten
 * GET  /api/export/positions.csv  – Positionen mit aktuellem Wert (für Excel/Numbers)
 * GET  /api/export/history.csv    – kompletter Wertverlauf
 *
 * Das Backup enthält bewusst KEIN Passwort: Nach dem Einspielen gilt weiter das
 * Passwort der Installation, in die du es einspielst.
 */

const express = require('express');
const { SCHEMA_VERSION } = require('../db');
const { badRequest } = require('../validation');

// Reihenfolge = Fremdschlüssel-Reihenfolge
const TABLES = [
  ['settings', ['key', 'value']],
  ['categories', ['id', 'name', 'icon', 'color', 'kind', 'return_bp', 'sort', 'created_at']],
  [
    'assets',
    ['id', 'category_id', 'name', 'institution', 'note', 'value_cents', 'value_date', 'quantity', 'invested_cents', 'monthly_cents', 'return_bp', 'archived', 'created_at']
  ],
  ['asset_values', ['asset_id', 'date', 'value_cents', 'quantity']],
  ['goals', ['id', 'name', 'icon', 'target_cents', 'target_date', 'created_at']]
];

const DEFAULTS = { institution: '', note: '', monthly_cents: 0, archived: 0, sort: 0, icon: '💰', kind: 'asset', return_bp: 0, color: '#3b6fe0' };

/** Zelle für CSV: Semikolon-getrennt, Anführungszeichen, Schutz vor Formeln in Excel. */
function cell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[;"\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
const money = (cents) => (cents === null || cents === undefined ? '' : (cents / 100).toFixed(2).replace('.', ','));
const percent = (bp) => (bp === null || bp === undefined ? '' : (bp / 100).toString().replace('.', ','));

function sendCsv(res, filename, header, rows) {
  const lines = [header, ...rows].map((r) => r.map(cell).join(';'));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.end(`\uFEFF${lines.join('\r\n')}\r\n`); // BOM, damit Excel die Umlaute erkennt
}

module.exports = function backupRoutes({ db, auth, today }) {
  const router = express.Router();
  const largeJson = express.json({ limit: '25mb' });

  router.get('/backup', auth.requireLogin, (_req, res) => {
    const payload = { app: 'schatzkarte', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString() };
    for (const [table, cols] of TABLES) payload[table] = db.prepare(`SELECT ${cols.join(', ')} FROM ${table}`).all();
    res.setHeader('Content-Disposition', `attachment; filename="schatzkarte-backup-${today()}.json"`);
    res.json(payload);
  });

  router.post('/restore', auth.requireLogin, largeJson, (req, res) => {
    const data = req.body || {};
    if (data.app !== 'schatzkarte' || !Array.isArray(data.categories)) throw badRequest('Das ist kein gültiges Schatzkarte-Backup.');
    if (Number(data.schemaVersion) > SCHEMA_VERSION) throw badRequest('Das Backup stammt aus einer neueren Version. Bitte zuerst die App aktualisieren.');
    const restore = db.transaction(() => {
      for (const [table] of [...TABLES].reverse()) db.prepare(`DELETE FROM ${table}`).run();
      for (const [table, cols] of TABLES) {
        const rows = Array.isArray(data[table]) ? data[table] : [];
        const insert = db.prepare(`INSERT INTO ${table}(${cols.join(', ')}) VALUES (${cols.map((c) => `@${c}`).join(', ')})`);
        for (const row of rows) {
          const values = {};
          for (const c of cols) values[c] = row?.[c] ?? DEFAULTS[c] ?? null;
          if ('created_at' in values && values.created_at === null) values.created_at = new Date().toISOString();
          insert.run(values);
        }
      }
    });
    try {
      restore();
    } catch (err) {
      throw badRequest(`Backup konnte nicht eingespielt werden: ${err.message}`);
    }
    res.json({ ok: true });
  });

  router.get('/export/positions.csv', auth.requireLogin, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT a.*, c.name AS category, c.kind, c.return_bp AS category_return
         FROM assets a JOIN categories c ON c.id = a.category_id
         ORDER BY c.sort, c.id, a.archived, a.value_cents DESC`
      )
      .all()
      .map((a) => [
        a.category,
        a.kind === 'liability' ? 'Schulden' : 'Vermögen',
        a.name,
        a.institution,
        money(a.value_cents),
        a.value_date,
        a.quantity ?? '',
        money(a.invested_cents),
        money(a.monthly_cents),
        percent(a.return_bp ?? a.category_return),
        a.archived ? 'ja' : 'nein',
        a.note
      ]);
    sendCsv(
      res,
      `schatzkarte-positionen-${today()}.csv`,
      ['Kategorie', 'Art', 'Position', 'Bank/Depot', 'Wert (€)', 'Stand', 'Stück', 'Eingezahlt (€)', 'Monatlich (€)', 'Rendite (%)', 'Aufgelöst', 'Notiz'],
      rows
    );
  });

  router.get('/export/history.csv', auth.requireLogin, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT v.date, a.name, c.name AS category, v.value_cents, v.quantity
         FROM asset_values v JOIN assets a ON a.id = v.asset_id JOIN categories c ON c.id = a.category_id
         ORDER BY v.date, c.sort, a.name`
      )
      .all()
      .map((r) => [r.date, r.category, r.name, money(r.value_cents), r.quantity ?? '']);
    sendCsv(res, `schatzkarte-verlauf-${today()}.csv`, ['Datum', 'Kategorie', 'Position', 'Wert (€)', 'Stück'], rows);
  });

  return router;
};
