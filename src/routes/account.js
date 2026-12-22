'use strict';

/**
 * GET  /api/auth/status    – ist die App eingerichtet? bin ich angemeldet?
 * POST /api/auth/setup     – erster Start: Passwort festlegen, Kategorien anlegen
 * POST /api/auth/login     – anmelden
 * POST /api/auth/logout    – abmelden
 * POST /api/auth/password  – Passwort ändern (beendet alle anderen Sitzungen)
 */

const express = require('express');
const { hashPassword, verifyPassword } = require('../crypto-utils');
const { CATEGORY_PRESETS, DEFAULT_CATEGORY_KEYS } = require('../presets');
const { badRequest, unauthorized, conflict, toCents } = require('../validation');

const MIN_PASSWORD = 8;

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    throw badRequest(`Das Passwort braucht mindestens ${MIN_PASSWORD} Zeichen.`);
  }
  if (password.length > 200) throw badRequest('Das Passwort ist zu lang.');
}

module.exports = function accountRoutes({ db, auth, loginLimiter, portfolio }) {
  const router = express.Router();
  const owner = () => db.prepare('SELECT password_hash FROM owner WHERE id = 1').get();

  router.get('/status', (req, res) => {
    const setupDone = Boolean(owner());
    res.json({
      setupDone,
      loggedIn: auth.isLoggedIn(req),
      // Für den Einrichtungs-Assistenten: Kategorie-Vorschläge
      ...(setupDone ? {} : { presets: CATEGORY_PRESETS, defaultPresets: DEFAULT_CATEGORY_KEYS })
    });
  });

  router.post('/setup', (req, res) => {
    if (owner()) throw conflict('Die App ist bereits eingerichtet.');
    const { password, categories, income } = req.body || {};
    checkPassword(password);
    const keys = Array.isArray(categories) && categories.length ? categories : DEFAULT_CATEGORY_KEYS;
    const chosen = CATEGORY_PRESETS.filter((p) => keys.includes(p.key));
    if (!chosen.length) throw badRequest('Bitte wähle mindestens eine Kategorie.');
    const incomeCents = income === undefined || income === '' ? 0 : toCents(income);
    if (incomeCents === null) throw badRequest('Das Einkommen ist ungültig.');

    db.transaction(() => {
      db.prepare('INSERT INTO owner(id, password_hash) VALUES (1, ?)').run(hashPassword(password));
      const insert = db.prepare('INSERT INTO categories(name, icon, color, kind, return_bp, sort) VALUES (?, ?, ?, ?, ?, ?)');
      chosen.forEach((c, i) => insert.run(c.name, c.icon, c.color, c.kind, c.return_bp, i));
      if (incomeCents) portfolio.writeSetting('income_cents', incomeCents);
    })();
    auth.startSession(res);
    res.status(201).json({ ok: true });
  });

  router.post('/login', (req, res) => {
    const key = req.ip || 'unbekannt';
    loginLimiter.check(key);
    const row = owner();
    const password = String(req.body?.password ?? '');
    if (!row || !verifyPassword(password, row.password_hash)) {
      loginLimiter.fail(key);
      throw unauthorized('Das Passwort stimmt nicht.');
    }
    loginLimiter.reset(key);
    auth.startSession(res);
    res.json({ ok: true });
  });

  router.post('/logout', (req, res) => {
    auth.endSession(req, res);
    res.json({ ok: true });
  });

  router.post('/password', auth.requireLogin, (req, res) => {
    const { current, next } = req.body || {};
    if (!verifyPassword(String(current ?? ''), owner().password_hash)) throw badRequest('Das aktuelle Passwort stimmt nicht.');
    checkPassword(next);
    db.prepare('UPDATE owner SET password_hash = ? WHERE id = 1').run(hashPassword(next));
    auth.endAllSessions();
    auth.startSession(res); // dieses Gerät bleibt angemeldet
    res.json({ ok: true });
  });

  return router;
};
