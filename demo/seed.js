'use strict';

/**
 * Beispieldaten für die Browser-Demo (und für Screenshots):
 * ein typisches Privatvermögen mit 24 Monaten Verlauf.
 *
 * `call(method, url, body)` ist die Demo-Anfrage-Funktion, `today` das heutige Datum (YYYY-MM-DD).
 */

const PASSWORD = 'demo1234';

function monthsBack(today, k) {
  const [y, m, d] = today.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1 - k, Math.min(d, 28)));
  return date.toISOString().slice(0, 10);
}

// Gleichmäßiges "Rauschen" ohne Zufall: Demo sieht bei jedem Reset gleich aus
const wobble = (seed, k) => Math.sin(seed * 12.9898 + k * 1.7) * 0.5 + Math.sin(seed * 3.1 + k * 0.45) * 0.5;

/**
 * Verlauf rückwärts aus dem heutigen Wert berechnen: Vormonat = (Wert − Sparrate) / (1 + Monatsrendite ± Schwankung).
 * Gibt 25 Werte zurück (vor 24 Monaten … heute).
 */
function backfill({ value, monthly = 0, rate = 0, vol = 0, seed = 1, liability = false }) {
  const values = [value];
  let v = value;
  for (let k = 1; k <= 24; k++) {
    if (liability) v = (v + monthly) / (1 + rate / 12);
    else v = Math.max(0, (v - monthly) / (1 + rate / 12 + vol * wobble(seed, k)));
    values.unshift(v);
  }
  return values.map((x) => Math.round(x));
}

const POSITIONS = [
  { cat: 'ETFs & Fonds', name: 'MSCI World', institution: 'Trade Republic', value: 3_392_000, monthly: 40_000, invested: 2_640_000, rate: 0.07, vol: 0.035, seed: 1 },
  { cat: 'ETFs & Fonds', name: 'Emerging Markets', institution: 'Trade Republic', value: 624_000, monthly: 10_000, invested: 545_000, rate: 0.05, vol: 0.045, seed: 2 },
  { cat: 'Aktien', name: 'Dividenden-Depot', institution: 'comdirect', value: 890_000, invested: 750_000, rate: 0.06, vol: 0.04, seed: 3 },
  { cat: 'Tagesgeld', name: 'Notgroschen', institution: 'Tagesgeldkonto', value: 1_200_000, monthly: 15_000, rate: 0.025, seed: 4 },
  { cat: 'Girokonto & Bargeld', name: 'Girokonto', institution: 'Hausbank', value: 285_000, rate: 0, vol: 0.03, seed: 5 },
  { cat: 'Krypto', name: 'Bitcoin', institution: 'Hardware-Wallet', quantity: 0.085, price: 82_000, invested: 400_000, rate: 0.1, vol: 0.12, seed: 6 },
  { cat: 'Altersvorsorge', name: 'Betriebsrente', institution: 'Arbeitgeber', value: 1_430_000, monthly: 12_000, rate: 0.03, seed: 7, returnPct: '3' },
  { cat: 'Kredite & Schulden', name: 'Autokredit', institution: 'Autobank', value: 760_000, monthly: 26_000, rate: 0.049, seed: 8, liability: true, returnPct: '4,9' }
];

function seedDemo(call, today) {
  const ok = (r) => {
    if (r.status >= 400) throw new Error(`Demo-Daten: ${r.body?.error || r.status}`);
    return r.body;
  };
  ok(call('POST', '/api/auth/setup', { password: PASSWORD, categories: ['etf', 'aktien', 'tagesgeld', 'bar', 'krypto', 'vorsorge', 'schulden'], income: '3400' }));
  ok(call('PATCH', '/api/settings', { expenses_cents: '2300' }));
  const data = ok(call('GET', '/api/data'));
  const cat = Object.fromEntries(data.categories.map((c) => [c.name, c.id]));

  for (const p of POSITIONS) {
    const units = p.quantity !== undefined;
    const current = units ? Math.round(p.quantity * p.price * 100) : p.value;
    const values = backfill({ value: current, monthly: p.monthly, rate: p.rate, vol: p.vol, seed: p.seed, liability: p.liability });
    const asCents = (cents) => (units ? { price: (cents / 100 / p.quantity).toFixed(2) } : { value: (cents / 100).toFixed(2) });
    const asset = ok(
      call('POST', '/api/assets', {
        category_id: cat[p.cat],
        name: p.name,
        institution: p.institution,
        monthly: p.monthly ? (p.monthly / 100).toFixed(2) : '',
        invested: p.invested ? (p.invested / 100).toFixed(2) : '',
        return: p.returnPct || '',
        ...(units ? { quantity: String(p.quantity).replace('.', ',') } : {}),
        ...asCents(values[0]),
        date: monthsBack(today, 24)
      })
    );
    for (let k = 23; k >= 0; k--) ok(call('POST', `/api/assets/${asset.id}/values`, { ...asCents(values[24 - k]), date: monthsBack(today, k) }));
  }

  const year = Number(today.slice(0, 4));
  ok(call('POST', '/api/goals', { name: 'Eigenkapital Haus', icon: '🏡', target: '100000', target_date: `${year + 4}-06-01` }));
  ok(call('POST', '/api/goals', { name: 'Erste Million', icon: '💎', target: '1000000' }));
}

module.exports = { seedDemo, PASSWORD };
