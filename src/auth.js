'use strict';

/**
 * Anmeldung über Sitzungs-Cookies – ein Passwort für die ganze App.
 *
 * Ablauf: Login prüft das Passwort -> zufälliges Token -> nur dessen Hash in `sessions`,
 * das Token selbst als HttpOnly-Cookie an den Browser. Jede API-Anfrage bringt das
 * Cookie mit; requireLogin() prüft es.
 */

const { newToken, hashToken } = require('./crypto-utils');
const { unauthorized, HttpError } = require('./validation');

const COOKIE_NAME = 'schatzkarte_session';
const SESSION_DAYS = 30;

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function createAuth(db, { secureCookies = false } = {}) {
  const insertSession = db.prepare('INSERT INTO sessions(token_hash, expires_at) VALUES (?, ?)');
  const findSession = db.prepare('SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?');
  const deleteSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const deleteExpired = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');

  function cookie(value, maxAgeSeconds) {
    return [
      `${COOKIE_NAME}=${value}`,
      'Path=/',
      'HttpOnly', // JavaScript im Browser kommt nicht an das Token
      'SameSite=Lax', // Cookie wird bei Anfragen fremder Seiten nicht mitgeschickt
      `Max-Age=${maxAgeSeconds}`,
      secureCookies ? 'Secure' : null // nur über HTTPS senden (bei Reverse-Proxy mit TLS einschalten)
    ]
      .filter(Boolean)
      .join('; ');
  }

  function startSession(res) {
    const token = newToken();
    const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
    deleteExpired.run(new Date().toISOString());
    insertSession.run(hashToken(token), expires);
    res.setHeader('Set-Cookie', cookie(token, SESSION_DAYS * 86_400));
  }

  function endSession(req, res) {
    const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
    if (token) deleteSession.run(hashToken(token));
    res.setHeader('Set-Cookie', cookie('', 0));
  }

  /** Alle Sitzungen beenden (nach Passwortwechsel oder Wiederherstellung). */
  function endAllSessions() {
    db.prepare('DELETE FROM sessions').run();
  }

  function isLoggedIn(req) {
    const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
    return Boolean(token && findSession.get(hashToken(token), new Date().toISOString()));
  }

  /** Middleware: nur mit gültiger Sitzung. */
  function requireLogin(req, _res, next) {
    if (!isLoggedIn(req)) throw unauthorized();
    next();
  }

  return { startSession, endSession, endAllSessions, isLoggedIn, requireLogin };
}

/**
 * Bremse gegen Passwort-Raten: höchstens `max` Fehlversuche pro IP in `windowMs`.
 * Liegt nur im Arbeitsspeicher.
 */
function createRateLimiter({ max = 8, windowMs = 15 * 60_000 } = {}) {
  const attempts = new Map();
  return {
    check(key) {
      const now = Date.now();
      const entry = attempts.get(key);
      if (entry && now - entry.first < windowMs && entry.count >= max) {
        const minutes = Math.ceil((windowMs - (now - entry.first)) / 60_000);
        throw new HttpError(429, `Zu viele Fehlversuche. Bitte in ${minutes} Minuten erneut versuchen.`);
      }
    },
    fail(key) {
      const now = Date.now();
      const entry = attempts.get(key);
      if (!entry || now - entry.first >= windowMs) attempts.set(key, { first: now, count: 1 });
      else entry.count++;
    },
    reset(key) {
      attempts.delete(key);
    }
  };
}

module.exports = { createAuth, createRateLimiter, parseCookies, COOKIE_NAME };
