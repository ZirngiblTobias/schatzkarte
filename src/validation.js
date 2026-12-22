'use strict';

/**
 * Eingaben prüfen. Alles, was vom Browser kommt, gilt als unsicher.
 *
 * Geldbeträge werden immer als ganze Cent gespeichert (keine Rundungsfehler),
 * Prozentwerte als Basispunkte (1 % = 100 bp, 7,25 % = 725 bp).
 */

const MAX_EURO = 1_000_000_000; // 1 Mrd. € – reicht auch für Immobilien
const MAX_RATE_BP = 5000; // ±50 % pro Jahr

/** Fehler mit HTTP-Status – der zentrale Fehler-Handler macht daraus {error: "…"}. */
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const badRequest = (m) => new HttpError(400, m);
const unauthorized = (m = 'Bitte melde dich an.') => new HttpError(401, m);
const notFound = (m = 'Nicht gefunden.') => new HttpError(404, m);
const conflict = (m) => new HttpError(409, m);

/** "12,50", "1.234,56", "-3,5" oder 12.5 -> Zahl (NaN, wenn ungültig) */
function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (typeof value !== 'string') return NaN;
  let text = value.trim().replace(/\s|€|%/g, '');
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.');
  else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, ''); // "1.234.567" = Tausenderpunkte
  return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
}

/**
 * Kaufmännisch runden. 1,005 * 100 ergibt im Rechner 100,49999…, darum ein winziger
 * Aufschlag, damit ,5 zuverlässig aufgerundet wird (vom Nullpunkt weg).
 */
function roundHalf(x) {
  return Math.sign(x) * Math.round(Math.abs(x) * (1 + Number.EPSILON * 4)) + 0;
}

/** Euro -> ganze Cent (0 erlaubt, negativ nicht). null, wenn ungültig. */
function toCents(value) {
  const n = parseNumber(value);
  if (!Number.isFinite(n) || n < 0 || n > MAX_EURO) return null;
  return roundHalf(n * 100);
}

/** Wie toCents, aber leere Eingabe -> undefined ("nicht angegeben"). */
function optionalCents(value) {
  if (value === undefined || value === null || value === '') return undefined;
  return toCents(value);
}

/** Prozent ("7", "7,5", -2) -> Basispunkte. null, wenn ungültig. */
function toBasisPoints(value) {
  const n = parseNumber(value);
  if (!Number.isFinite(n)) return null;
  const bp = roundHalf(n * 100);
  return Math.abs(bp) <= MAX_RATE_BP ? bp : null;
}

/** Stückzahl (auch Bruchstücke, z. B. 0,0153 Bitcoin). null, wenn ungültig. */
function toQuantity(value) {
  const n = parseNumber(value);
  if (!Number.isFinite(n) || n <= 0 || n > 1e12) return null;
  return roundHalf(n * 1e8) / 1e8;
}

function parseId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function cleanText(value, maxLength) {
  return String(value ?? '').trim().slice(0, maxLength);
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const validColor = (c) => typeof c === 'string' && COLOR_RE.test(c);

/** Ein einzelnes Emoji (oder kurzes Symbol) für Kategorien und Ziele. */
function cleanEmoji(value, fallback) {
  const text = String(value ?? '').trim();
  if (!text || text.length > 16 || /[<>"'&\s]/.test(text)) return fallback;
  return text;
}

module.exports = {
  HttpError,
  badRequest,
  unauthorized,
  notFound,
  conflict,
  parseNumber,
  roundHalf,
  toCents,
  optionalCents,
  toBasisPoints,
  toQuantity,
  parseId,
  cleanText,
  validDate,
  validColor,
  cleanEmoji,
  MAX_RATE_BP
};
