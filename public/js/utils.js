// Allgemeine Helfer: DOM, Geld, Prozent, Datum, sicheres HTML.

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];

// ---------- Geld ----------

const euro2 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const euro0 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 8 });

/** Cent -> "12.345,67 €" */
export const eur = (cents) => euro2.format((Number(cents) || 0) / 100);
/** Cent -> "12.346 €" (ohne Nachkommastellen, für große Summen) */
export const eur0 = (cents) => euro0.format(Math.round((Number(cents) || 0) / 100));
/** Mit Vorzeichen: "+1.234 €" / "−567 €" */
export const eurSigned = (cents) => `${cents > 0 ? '+' : cents < 0 ? '−' : '±'}${eur0(Math.abs(cents))}`;

/** Kurz für Achsen und kleine Flächen: "1,25 Mio. €", "480 Tsd. €" */
export function eurShort(cents) {
  const v = (Number(cents) || 0) / 100;
  const abs = Math.abs(v);
  const fmt = (n, d) => n.toLocaleString('de-DE', { maximumFractionDigits: d });
  if (abs >= 1e9) return `${fmt(v / 1e9, abs >= 1e10 ? 1 : 2)} Mrd. €`;
  if (abs >= 1e6) return `${fmt(v / 1e6, abs >= 1e7 ? 1 : 2)} Mio. €`;
  if (abs >= 1e4) return `${fmt(v / 1e3, 0)} Tsd. €`;
  return euro0.format(v);
}

export const formatNumber = (n) => number.format(n);

/** "12,50", "1.234,56", "12.5", "-3" -> Zahl (NaN wenn ungültig) */
export function parseNumber(value) {
  let t = String(value ?? '').trim().replace(/\s|€|%/g, '');
  if (!t) return NaN;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

/** Kaufmännisch runden (gleich wie auf dem Server: 1,005 € -> 101 Cent) */
export const roundHalf = (x) => Math.sign(x) * Math.round(Math.abs(x) * (1 + Number.EPSILON * 4)) + 0;

/** Cent -> Text fürs Eingabefeld ("1234,5" -> "1234,50"); 0/leer -> "" wenn emptyIfZero */
export function centsToInput(cents, { emptyIfZero = false } = {}) {
  if (cents === null || cents === undefined || (emptyIfZero && !cents)) return '';
  return (cents / 100).toFixed(2).replace('.', ',').replace(/,00$/, '');
}

/** Basispunkte -> "7,5" fürs Eingabefeld */
export const bpToInput = (bp) => (bp === null || bp === undefined ? '' : String(bp / 100).replace('.', ','));

// ---------- Prozent ----------

const pctFmt = new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 1 });
/** 0.123 -> "12,3 %" */
export const pct = (fraction) => pctFmt.format(fraction || 0);
/** Basispunkte -> "6,5 %" */
export const bpLabel = (bp) => `${String((bp || 0) / 100).replace('.', ',')} %`;

// ---------- Datum ----------

const at = (iso) => new Date(`${iso}T12:00:00`);
const pad = (n) => String(n).padStart(2, '0');
export const localISO = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const formatDate = (iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => new Intl.DateTimeFormat('de-DE', opts).format(at(iso));
/** Date -> "Mai 2031" */
export const monthYear = (date) => new Intl.DateTimeFormat('de-DE', { month: 'short', year: 'numeric' }).format(date);
export const daysBetween = (a, b) => Math.round((at(b) - at(a)) / 86_400_000);

export function isoMinusDays(iso, days) {
  const d = at(iso);
  d.setDate(d.getDate() - days);
  return localISO(d);
}

/** "vor 3 Tagen", "vor 2 Monaten" */
export function ageLabel(iso, todayISO) {
  const d = daysBetween(iso, todayISO);
  if (d <= 0) return 'heute';
  if (d === 1) return 'gestern';
  if (d < 31) return `vor ${d} Tagen`;
  const m = Math.round(d / 30.4);
  if (m < 12) return m === 1 ? 'vor 1 Monat' : `vor ${m} Monaten`;
  const y = Math.floor(m / 12);
  return y === 1 ? 'vor über 1 Jahr' : `vor über ${y} Jahren`;
}

// ---------- HTML ----------

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHTML = (v) => String(v).replace(/[&<>"']/g, (c) => ESC[c]);

class SafeHTML {
  constructor(v) {
    this.value = v;
  }
  toString() {
    return this.value;
  }
}
export const raw = (v) => new SafeHTML(v);

/** Template-Tag: alle eingesetzten Werte werden escaped (Schutz vor eingeschleustem Code). */
export function html(strings, ...values) {
  const render = (v) => {
    if (v instanceof SafeHTML) return v.value;
    if (Array.isArray(v)) return v.map(render).join('');
    if (v === null || v === undefined || v === false) return '';
    return escapeHTML(v);
  };
  return raw(strings.reduce((out, s, i) => out + s + (i < values.length ? render(values[i]) : ''), ''));
}

export function element(markup) {
  const t = document.createElement('template');
  t.innerHTML = String(markup).trim();
  return t.content.firstElementChild;
}

export const icon = (name, cls = '') => raw(`<svg class="${cls}" aria-hidden="true"><use href="/icons.svg#i-${name}"></use></svg>`);

export const safeColor = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#3b6fe0');

/** Betrag, der im Diskret-Modus verschwimmt. */
export const amt = (text, cls = '') => html`<span class="amt ${cls}">${text}</span>`;
