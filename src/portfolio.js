'use strict';

/**
 * Kernlogik rund um Positionen und Werte – unabhängig von HTTP.
 *
 *  - recordValue():  neuen Wert (Stand an einem Tag) speichern
 *  - syncCurrent():  aktuellen Wert einer Position = jüngster Eintrag im Verlauf
 *  - netWorthHistory(): Gesamtvermögen über die Zeit aus allen Verlaufseinträgen
 *  - readSettings() / writeSetting()
 */

const { SETTINGS } = require('./presets');
const { conflict } = require('./validation');

function createPortfolio(db) {
  const upsertValue = db.prepare(`
    INSERT INTO asset_values(asset_id, date, value_cents, quantity) VALUES (?, ?, ?, ?)
    ON CONFLICT(asset_id, date) DO UPDATE SET value_cents = excluded.value_cents, quantity = excluded.quantity
  `);
  const latestValue = db.prepare('SELECT date, value_cents, quantity FROM asset_values WHERE asset_id = ? ORDER BY date DESC LIMIT 1');
  const updateCurrent = db.prepare('UPDATE assets SET value_cents = ?, value_date = ?, quantity = ? WHERE id = ?');

  /** Aktuellen Wert der Position aus dem jüngsten Verlaufseintrag übernehmen. */
  function syncCurrent(assetId) {
    const last = latestValue.get(assetId);
    if (last) updateCurrent.run(last.value_cents, last.date, last.quantity, assetId);
  }

  /** Wert für einen Tag speichern (ein Eintrag pro Tag – ein zweiter überschreibt den ersten). */
  function recordValue(assetId, date, valueCents, quantity = null) {
    upsertValue.run(assetId, date, valueCents, quantity);
    syncCurrent(assetId);
  }

  function deleteValue(assetId, date) {
    const count = db.prepare('SELECT COUNT(*) AS n FROM asset_values WHERE asset_id = ?').get(assetId).n;
    if (count <= 1) throw conflict('Der letzte Eintrag kann nicht gelöscht werden – lösche stattdessen die Position.');
    const info = db.prepare('DELETE FROM asset_values WHERE asset_id = ? AND date = ?').run(assetId, date);
    if (info.changes) syncCurrent(assetId);
    return info.changes > 0;
  }

  /**
   * Gesamtvermögen über die Zeit. Für jeden Tag mit mindestens einem Eintrag gilt:
   * je Position der jüngste bekannte Wert bis zu diesem Tag; Schulden zählen negativ.
   * Bei sehr vielen Einträgen wird auf einen Punkt pro Woche (älter als 90 Tage) verdichtet.
   */
  function netWorthHistory() {
    const rows = db
      .prepare(
        `SELECT v.asset_id, v.date, v.value_cents, c.kind
         FROM asset_values v
         JOIN assets a ON a.id = v.asset_id
         JOIN categories c ON c.id = a.category_id
         ORDER BY v.date, v.asset_id`
      )
      .all();
    const latest = new Map(); // asset_id -> {value, kind}
    const points = [];
    const push = (date) => {
      let assets = 0;
      let liabilities = 0;
      for (const { value, kind } of latest.values()) {
        if (kind === 'liability') liabilities += value;
        else assets += value;
      }
      points.push({ date, assets, liabilities, net: assets - liabilities });
    };
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      latest.set(r.asset_id, { value: r.value_cents, kind: r.kind });
      if (i === rows.length - 1 || rows[i + 1].date !== r.date) push(r.date);
    }
    return thin(points);
  }

  function readSettings() {
    const stored = Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, r.value]));
    const out = {};
    for (const [key, def] of Object.entries(SETTINGS)) {
      const n = Number(stored[key]);
      out[key] = Number.isInteger(n) && n >= def.min && n <= def.max ? n : def.default;
    }
    return out;
  }

  const upsertSetting = db.prepare('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  function writeSetting(key, value) {
    upsertSetting.run(key, String(value));
  }

  return { recordValue, deleteValue, syncCurrent, netWorthHistory, readSettings, writeSetting };
}

/** Lange Verläufe verdichten: ältere Punkte nur noch einer pro Kalenderwoche (der letzte). */
function thin(points) {
  if (points.length <= 400) return points;
  const cutoff = points[points.length - 1].date;
  const recentFrom = new Date(`${cutoff}T12:00:00Z`);
  recentFrom.setUTCDate(recentFrom.getUTCDate() - 90);
  const recentISO = recentFrom.toISOString().slice(0, 10);
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const next = points[i + 1];
    if (p.date >= recentISO || !next || weekKey(next.date) !== weekKey(p.date)) out.push(p);
  }
  return out;
}

function weekKey(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  return Math.floor((d.getTime() / 86_400_000 + 3) / 7); // Wochen seit 1970, Montag als Start
}

module.exports = { createPortfolio };
