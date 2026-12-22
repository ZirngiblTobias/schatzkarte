'use strict';

/**
 * Positionen (einzelne Vermögenswerte oder Schulden) und ihr Wertverlauf.
 *
 * POST   /api/assets                  – neue Position (mit Startwert)
 * PATCH  /api/assets/:id              – ändern; neuer Wert/Kurs wird als Stand von heute gespeichert
 * DELETE /api/assets/:id              – Position samt Verlauf löschen
 * POST   /api/assets/:id/archive      – auflösen (verkauft/abbezahlt): Wert 0 ab heute, ausgeblendet
 * POST   /api/assets/:id/unarchive    – wieder einblenden
 * GET    /api/assets/:id/values       – Wertverlauf
 * POST   /api/assets/:id/values       – neuen Stand speichern {value | price, quantity?, date?}
 * DELETE /api/assets/:id/values/:date – Eintrag aus dem Verlauf löschen
 * POST   /api/assets/values           – mehrere Stände auf einmal {date?, items: [{id, value | price}]}
 */

const express = require('express');
const {
  badRequest,
  notFound,
  parseId,
  parseNumber,
  roundHalf,
  cleanText,
  toCents,
  optionalCents,
  toBasisPoints,
  toQuantity,
  validDate
} = require('../validation');

const MAX_CENTS = 100_000_000_000; // 1 Mrd. €

/** Stückzahl × Kurs -> Cent. */
function valueFromPrice(price, quantity) {
  const p = parseNumber(price);
  if (!Number.isFinite(p) || p < 0) throw badRequest('Der Kurs ist ungültig.');
  const cents = roundHalf(p * quantity * 100);
  if (cents > MAX_CENTS) throw badRequest('Der Wert ist zu groß.');
  return cents;
}

/**
 * Wert aus der Eingabe bestimmen: entweder direkt (value) oder als Kurs × Stück (price).
 * Gibt {cents, quantity} zurück oder null, wenn nichts angegeben wurde.
 */
function readValue(body, currentQuantity) {
  let quantity = currentQuantity ?? null;
  if (body.quantity !== undefined) {
    if (body.quantity === null || body.quantity === '') quantity = null;
    else {
      quantity = toQuantity(body.quantity);
      if (quantity === null) throw badRequest('Die Stückzahl ist ungültig.');
    }
  }
  const hasPrice = body.price !== undefined && body.price !== null && body.price !== '';
  const hasValue = body.value !== undefined && body.value !== null && body.value !== '';
  if (hasPrice) {
    if (!quantity) throw badRequest('Für einen Kurs brauche ich die Stückzahl.');
    return { cents: valueFromPrice(body.price, quantity), quantity };
  }
  if (hasValue) {
    const cents = toCents(body.value);
    if (cents === null) throw badRequest('Der Wert ist ungültig.');
    return { cents, quantity };
  }
  return body.quantity !== undefined ? { cents: null, quantity } : null;
}

function readDate(value, today) {
  if (value === undefined || value === null || value === '') return today;
  if (!validDate(value)) throw badRequest('Ungültiges Datum.');
  if (value > today) throw badRequest('Der Stand kann nicht in der Zukunft liegen.');
  return value;
}

module.exports = function assetRoutes({ db, today, portfolio }) {
  const router = express.Router();
  const find = (id) => db.prepare('SELECT * FROM assets WHERE id = ?').get(id);
  const findOr404 = (raw) => {
    const row = find(parseId(raw));
    if (!row) throw notFound('Position nicht gefunden.');
    return row;
  };
  const categoryExists = (id) => Boolean(db.prepare('SELECT 1 FROM categories WHERE id = ?').get(id));

  /** Felder, die keine Werte sind (Name, Kategorie, Sparplan …). */
  function readMeta(body, existing = {}) {
    const out = {};
    if (body.name !== undefined || !existing.id) {
      out.name = cleanText(body.name, 60);
      if (!out.name) throw badRequest('Bitte gib der Position einen Namen.');
    }
    if (body.category_id !== undefined || !existing.id) {
      out.category_id = parseId(body.category_id);
      if (!out.category_id || !categoryExists(out.category_id)) throw badRequest('Bitte wähle eine Kategorie.');
    }
    if (body.institution !== undefined) out.institution = cleanText(body.institution, 60);
    if (body.note !== undefined) out.note = cleanText(body.note, 500);
    if (body.monthly !== undefined) {
      out.monthly_cents = body.monthly === '' || body.monthly === null ? 0 : toCents(body.monthly);
      if (out.monthly_cents === null) throw badRequest('Der Monatsbetrag ist ungültig.');
    }
    if (body.invested !== undefined) {
      const v = optionalCents(body.invested);
      if (v === null) throw badRequest('Der eingezahlte Betrag ist ungültig.');
      out.invested_cents = v ?? null;
    }
    if (body.return !== undefined) {
      if (body.return === '' || body.return === null) out.return_bp = null;
      else {
        out.return_bp = toBasisPoints(body.return);
        if (out.return_bp === null) throw badRequest('Die Rendite muss zwischen −50 und 50 % liegen.');
      }
    }
    return out;
  }

  router.post('/', (req, res) => {
    const body = req.body || {};
    const meta = readMeta(body);
    const date = readDate(body.date, today());
    const value = readValue(body, null);
    if (!value || value.cents === null) throw badRequest('Bitte gib den aktuellen Wert an.');
    const id = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO assets(category_id, name, institution, note, value_cents, value_date, quantity, invested_cents, monthly_cents, return_bp)
           VALUES (@category_id, @name, @institution, @note, @value_cents, @value_date, @quantity, @invested_cents, @monthly_cents, @return_bp)`
        )
        .run({
          institution: '',
          note: '',
          invested_cents: null,
          monthly_cents: 0,
          return_bp: null,
          ...meta,
          value_cents: value.cents,
          value_date: date,
          quantity: value.quantity
        });
      portfolio.recordValue(info.lastInsertRowid, date, value.cents, value.quantity);
      return info.lastInsertRowid;
    })();
    res.status(201).json(find(id));
  });

  router.post('/values', (req, res) => {
    const body = req.body || {};
    const date = readDate(body.date, today());
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) throw badRequest('Keine Werte übergeben.');
    let saved = 0;
    db.transaction(() => {
      for (const item of items) {
        const asset = find(parseId(item?.id));
        if (!asset) throw badRequest('Unbekannte Position in der Liste.');
        const value = readValue({ value: item.value, price: item.price }, asset.quantity);
        if (!value || value.cents === null) continue; // leer gelassen = unverändert
        portfolio.recordValue(asset.id, date, value.cents, value.quantity);
        saved++;
      }
    })();
    res.json({ saved });
  });

  router.patch('/:id', (req, res) => {
    const asset = findOr404(req.params.id);
    const body = req.body || {};
    const meta = readMeta(body, asset);
    const value = readValue(body, asset.quantity);
    db.transaction(() => {
      const keys = Object.keys(meta);
      if (keys.length) db.prepare(`UPDATE assets SET ${keys.map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`).run({ ...meta, id: asset.id });
      if (value) {
        const cents = value.cents ?? asset.value_cents;
        if (cents !== asset.value_cents || value.quantity !== asset.quantity) portfolio.recordValue(asset.id, today(), cents, value.quantity);
      }
    })();
    res.json(find(asset.id));
  });

  router.delete('/:id', (req, res) => {
    const asset = findOr404(req.params.id);
    db.prepare('DELETE FROM assets WHERE id = ?').run(asset.id);
    res.status(204).end();
  });

  router.post('/:id/archive', (req, res) => {
    const asset = findOr404(req.params.id);
    db.transaction(() => {
      portfolio.recordValue(asset.id, today(), 0, null);
      db.prepare('UPDATE assets SET archived = 1, monthly_cents = 0 WHERE id = ?').run(asset.id);
    })();
    res.json(find(asset.id));
  });

  router.post('/:id/unarchive', (req, res) => {
    const asset = findOr404(req.params.id);
    db.prepare('UPDATE assets SET archived = 0 WHERE id = ?').run(asset.id);
    res.json(find(asset.id));
  });

  router.get('/:id/values', (req, res) => {
    const asset = findOr404(req.params.id);
    res.json(db.prepare('SELECT date, value_cents, quantity FROM asset_values WHERE asset_id = ? ORDER BY date DESC').all(asset.id));
  });

  router.post('/:id/values', (req, res) => {
    const asset = findOr404(req.params.id);
    const body = req.body || {};
    const date = readDate(body.date, today());
    const value = readValue(body, asset.quantity);
    if (!value || value.cents === null) throw badRequest('Bitte gib einen Wert oder Kurs an.');
    portfolio.recordValue(asset.id, date, value.cents, value.quantity);
    res.status(201).json(find(asset.id));
  });

  router.delete('/:id/values/:date', (req, res) => {
    const asset = findOr404(req.params.id);
    if (!validDate(req.params.date)) throw badRequest('Ungültiges Datum.');
    if (!portfolio.deleteValue(asset.id, req.params.date)) throw notFound('Eintrag nicht gefunden.');
    res.json(find(asset.id));
  });

  return router;
};
