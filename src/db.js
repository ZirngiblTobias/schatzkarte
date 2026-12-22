'use strict';

/**
 * SQLite-Datenbank (eine Datei, Standard: data/schatzkarte.db).
 * Eine Installation = ein Vermögen (eine Person oder ein Paar mit gemeinsamem Passwort).
 * Änderungen am Schema immer als neue Migration unten anhängen, nie das Grundschema verändern.
 */

const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

const BASE_SCHEMA = `
  -- Genau eine Zeile: Zugang zur App
  CREATE TABLE IF NOT EXISTS owner (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TEXT NOT NULL
  );

  -- Schlüssel/Wert-Einstellungen (Einkommen, Inflation, …)
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  -- Kategorien: ETFs, Aktien, Tagesgeld … oder Schulden (kind = 'liability')
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '💰',
    color TEXT NOT NULL DEFAULT '#3b6fe0',
    kind TEXT NOT NULL DEFAULT 'asset' CHECK (kind IN ('asset', 'liability')),
    return_bp INTEGER NOT NULL DEFAULT 0, -- erwartete Rendite bzw. Kreditzins pro Jahr
    sort INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- Einzelne Positionen: "MSCI World ETF", "Tagesgeld ING", "Autokredit" …
  CREATE TABLE IF NOT EXISTS assets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    institution TEXT NOT NULL DEFAULT '',   -- Depot, Bank, Anbieter
    note TEXT NOT NULL DEFAULT '',
    value_cents INTEGER NOT NULL DEFAULT 0, -- aktueller Wert (bei Schulden: Restschuld, positiv)
    value_date TEXT NOT NULL,               -- Stand des Werts (YYYY-MM-DD)
    quantity REAL,                          -- optional: Stückzahl (Wert = Stück × Kurs)
    invested_cents INTEGER,                 -- optional: eingezahlt / Einstand
    monthly_cents INTEGER NOT NULL DEFAULT 0, -- Sparplan bzw. monatliche Kreditrate
    return_bp INTEGER,                      -- eigene Rendite-Annahme; NULL = wie Kategorie
    archived INTEGER NOT NULL DEFAULT 0,    -- aufgelöst: nicht mehr in Listen, Verlauf bleibt
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_assets_category ON assets(category_id);

  -- Wertverlauf: höchstens ein Eintrag pro Position und Tag
  CREATE TABLE IF NOT EXISTS asset_values (
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    value_cents INTEGER NOT NULL,
    quantity REAL,
    PRIMARY KEY (asset_id, date)
  );
  CREATE INDEX IF NOT EXISTS idx_asset_values_date ON asset_values(date);

  -- Sparziele: "Notgroschen", "Eigenkapital Haus", "1 Million"
  CREATE TABLE IF NOT EXISTS goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '🎯',
    target_cents INTEGER NOT NULL CHECK (target_cents > 0),
    target_date TEXT,                       -- optional: bis wann?
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`;

/**
 * Spätere Schema-Änderungen hier anhängen, z. B.:
 *   { version: 2, name: 'assets_isin', up(db) { db.exec("ALTER TABLE assets ADD COLUMN isin TEXT NOT NULL DEFAULT ''"); } }
 */
const MIGRATIONS = [{ version: 1, name: 'initial', up() {} }];

function runMigrations(db) {
  const isApplied = db.prepare('SELECT 1 FROM schema_migrations WHERE version = ?');
  const mark = db.prepare('INSERT INTO schema_migrations(version, name) VALUES (?, ?)');
  for (const m of MIGRATIONS) {
    if (isApplied.get(m.version)) continue;
    db.transaction(() => {
      m.up(db);
      mark.run(m.version, m.name);
    })();
  }
}

const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

function openDatabase(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.exec(BASE_SCHEMA);
  runMigrations(db);
  return db;
}

module.exports = { openDatabase, SCHEMA_VERSION };
