'use strict';

// Randfälle und Fehlerfälle – hier landen alle Tests, die gezielt nach Bugs suchen.

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/create-app');
const { parseNumber, toCents, toQuantity, toBasisPoints } = require('../src/validation');

const PASSWORD = 'sicheres-passwort';

async function startApp(today = '2026-06-15') {
  let clock = new Date(`${today}T10:00:00Z`);
  const { app, db } = createApp({ dbPath: ':memory:', now: () => clock });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  async function call(method, url, body, headers = {}) {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const text = await res.text();
    return { status: res.status, body: (res.headers.get('content-type') || '').includes('json') && text ? JSON.parse(text) : text };
  }
  return {
    db,
    call,
    setToday: (iso) => (clock = new Date(`${iso}T10:00:00Z`)),
    close: () => new Promise((r) => server.close(() => (db.close(), r())))
  };
}

async function ready(t, categories = ['etf', 'tagesgeld', 'schulden']) {
  const api = await startApp();
  t.after(api.close);
  assert.equal((await api.call('POST', '/api/auth/setup', { password: PASSWORD, categories })).status, 201);
  const data = (await api.call('GET', '/api/data')).body;
  api.cat = Object.fromEntries(data.categories.map((c) => [c.name, c.id]));
  return api;
}

test('Zahlen-Eingaben: deutsche und englische Schreibweise', () => {
  const cases = [
    ['1.234,56', 1234.56],
    ['1234,56', 1234.56],
    ['1234.56', 1234.56],
    ['1.234', 1234],
    ['1.234.567', 1234567],
    ['0.085', 0.085],
    ['0,5', 0.5],
    ['12,5 €', 12.5],
    ['  7 % ', 7],
    ['-3,5', -3.5],
    ['', NaN],
    ['abc', NaN],
    ['1,2,3', NaN],
    ['1e5', NaN]
  ];
  for (const [input, expected] of cases) {
    const got = parseNumber(input);
    if (Number.isNaN(expected)) assert.ok(Number.isNaN(got), `${input} sollte ungültig sein`);
    else assert.equal(got, expected, input);
  }
  assert.equal(toCents('0,1'), 10);
  assert.equal(toCents('-1'), null);
  assert.equal(toCents('2000000000'), null); // über 1 Mrd.
  assert.equal(toCents(0.29), 29); // Rundung: 0.29 * 100 = 28.999…
  assert.equal(toQuantity('0'), null);
  assert.equal(toQuantity('0,00000001'), 0.00000001);
  assert.equal(toBasisPoints('-50'), -5000);
  assert.equal(toBasisPoints('50,01'), null);
});

test('Login-Bremse greift nach 8 Fehlversuchen', async (t) => {
  const api = await ready(t);
  await api.call('POST', '/api/auth/logout');
  for (let i = 0; i < 8; i++) assert.equal((await api.call('POST', '/api/auth/login', { password: 'falsch' })).status, 401);
  const blocked = await api.call('POST', '/api/auth/login', { password: PASSWORD });
  assert.equal(blocked.status, 429);
  assert.match(blocked.body.error, /Minuten/);
});

test('Ungültige Anfragen werden sauber abgelehnt', async (t) => {
  const api = await ready(t);
  assert.equal((await api.call('POST', '/api/assets', '{kaputt')).status, 400);
  assert.equal((await api.call('GET', '/api/assets/abc/values')).status, 404);
  assert.equal((await api.call('GET', '/api/assets/0/values')).status, 404);
  assert.equal((await api.call('PATCH', '/api/assets/999', { name: 'x' })).status, 404);
  assert.equal((await api.call('DELETE', '/api/goals/999')).status, 404);
  assert.equal((await api.call('GET', '/api/gibtsnicht')).status, 404);
  assert.equal((await api.call('POST', '/api/assets', { category_id: api.cat.Tagesgeld, name: '   ', value: 1 })).status, 400);
  assert.equal((await api.call('POST', '/api/assets', { category_id: api.cat.Tagesgeld, name: 'x', value: 'viel' })).status, 400);
  assert.equal((await api.call('POST', '/api/assets', { category_id: api.cat.Tagesgeld, name: 'x', value: 1, date: '2026-02-30' })).status, 400);
  assert.equal((await api.call('POST', '/api/assets', { category_id: api.cat.Tagesgeld, name: 'x', price: '10' })).status, 400); // Kurs ohne Stück
  assert.equal((await api.call('POST', '/api/categories', { name: '' })).status, 400);
  assert.equal((await api.call('POST', '/api/categories', { name: 'x', kind: 'sonstwas' })).status, 400);
  assert.equal((await api.call('POST', '/api/goals', { name: 'x', target: '0' })).status, 400);
  assert.equal((await api.call('POST', '/api/goals', { name: 'x', target: '10', target_date: '31.12.2030' })).status, 400);
  assert.equal((await api.call('POST', '/api/assets/values', { items: [] })).status, 400);
  // Kein Fehler darf als 500 enden
  const weird = await api.call('POST', '/api/assets', { category_id: { a: 1 }, name: ['x'], value: { v: 1 } });
  assert.equal(weird.status, 400);
});

test('Sammel-Update ist alles oder nichts', async (t) => {
  const api = await ready(t);
  const a = (await api.call('POST', '/api/assets', { category_id: api.cat.Tagesgeld, name: 'A', value: '100' })).body;
  const r = await api.call('POST', '/api/assets/values', { items: [{ id: a.id, value: '200' }, { id: 999, value: '1' }] });
  assert.equal(r.status, 400);
  const data = (await api.call('GET', '/api/data')).body;
  assert.equal(data.assets[0].value_cents, 10_000); // unverändert
  const bad = await api.call('POST', '/api/assets/values', { items: [{ id: a.id, value: '200' }, { id: a.id, value: 'kaputt' }] });
  assert.equal(bad.status, 400);
  assert.equal((await api.call('GET', '/api/data')).body.assets[0].value_cents, 10_000);
});

test('Texte werden gekürzt, Sonderzeichen bleiben unverändert gespeichert', async (t) => {
  const api = await ready(t);
  const evil = '<img src=x onerror=alert(1)> & "Zitat" 🚀';
  const a = (await api.call('POST', '/api/assets', { category_id: api.cat.Tagesgeld, name: evil, value: '1', note: 'x'.repeat(2000) })).body;
  assert.equal(a.name, evil); // Escaping passiert erst bei der Anzeige
  assert.equal(a.note.length, 500);
  const long = (await api.call('POST', '/api/assets', { category_id: api.cat.Tagesgeld, name: 'y'.repeat(200), value: '1' })).body;
  assert.equal(long.name.length, 60);
  // Emoji-Feld lässt kein HTML durch
  const c = (await api.call('POST', '/api/categories', { name: 'Test', icon: '<b>' })).body;
  assert.equal(c.icon, '💰');
});

test('Stückzahl ändern und Kurs-Updates', async (t) => {
  const api = await ready(t);
  const etf = (await api.call('POST', '/api/assets', { category_id: api.cat['ETFs & Fonds'], name: 'ETF', quantity: '10', price: '100' })).body;
  assert.equal(etf.value_cents, 100_000);
  // Nur Stückzahl ändern: Wert bleibt (Kurs-Info fehlt), Stückzahl wird übernommen
  api.setToday('2026-06-16');
  const more = (await api.call('PATCH', `/api/assets/${etf.id}`, { quantity: '12', price: '100' })).body;
  assert.equal(more.quantity, 12);
  assert.equal(more.value_cents, 120_000);
  // Auf Betrag umstellen: Stückzahl wird entfernt
  const plain = (await api.call('PATCH', `/api/assets/${etf.id}`, { value: '1.300', quantity: '' })).body;
  assert.equal(plain.quantity, null);
  assert.equal(plain.value_cents, 130_000);
  // Kurs ohne Stückzahl geht dann nicht mehr
  assert.equal((await api.call('POST', `/api/assets/${etf.id}/values`, { price: '10' })).status, 400);
});

test('Kategorie von Vermögen zu Schulden umstellen ändert das Vorzeichen', async (t) => {
  const api = await ready(t);
  await api.call('POST', '/api/assets', { category_id: api.cat.Tagesgeld, name: 'Konto', value: '1000' });
  assert.equal((await api.call('GET', '/api/data')).body.history.at(-1).net, 100_000);
  await api.call('PATCH', `/api/categories/${api.cat.Tagesgeld}`, { kind: 'liability' });
  assert.equal((await api.call('GET', '/api/data')).body.history.at(-1).net, -100_000);
});

test('Auflösen und Reaktivieren, Löschen der letzten Kategorie', async (t) => {
  const api = await ready(t, ['tagesgeld']);
  const a = (await api.call('POST', '/api/assets', { category_id: api.cat.Tagesgeld, name: 'Konto', value: '500', monthly: '50' })).body;
  await api.call('POST', `/api/assets/${a.id}/archive`);
  const back = (await api.call('POST', `/api/assets/${a.id}/unarchive`)).body;
  assert.equal(back.archived, 0);
  assert.equal(back.value_cents, 0);
  // Letzte Kategorie mit Position: kein Ziel zum Verschieben -> 409
  assert.equal((await api.call('DELETE', `/api/categories/${api.cat.Tagesgeld}`)).status, 409);
  assert.equal((await api.call('DELETE', `/api/categories/${api.cat.Tagesgeld}?move_to=${api.cat.Tagesgeld}`)).status, 409);
  await api.call('DELETE', `/api/assets/${a.id}`);
  assert.equal((await api.call('DELETE', `/api/categories/${api.cat.Tagesgeld}`)).status, 204);
  const data = (await api.call('GET', '/api/data')).body;
  assert.equal(data.categories.length, 0);
  assert.deepEqual(data.history, []);
});

test('Verlauf: mehrere Stände am selben Tag und rückwirkende Positionen', async (t) => {
  const api = await ready(t);
  const a = (await api.call('POST', '/api/assets', { category_id: api.cat.Tagesgeld, name: 'A', value: '100' })).body;
  await api.call('POST', `/api/assets/${a.id}/values`, { value: '150' });
  await api.call('POST', `/api/assets/${a.id}/values`, { value: '175' });
  const values = (await api.call('GET', `/api/assets/${a.id}/values`)).body;
  assert.equal(values.length, 1);
  assert.equal(values[0].value_cents, 17_500);
  // Position, die schon vor einem Jahr existierte
  const b = (await api.call('POST', '/api/assets', { category_id: api.cat.Tagesgeld, name: 'B', value: '1000', date: '2025-06-15' })).body;
  assert.equal(b.value_date, '2025-06-15');
  const history = (await api.call('GET', '/api/data')).body.history;
  assert.deepEqual(history.map((p) => [p.date, p.net]), [['2025-06-15', 100_000], ['2026-06-15', 117_500]]);
});

test('Langer Verlauf wird verdichtet, letzter Punkt bleibt exakt', async (t) => {
  const api = await ready(t);
  const a = (await api.call('POST', '/api/assets', { category_id: api.cat.Tagesgeld, name: 'A', value: '1', date: '2024-01-01' })).body;
  const insert = api.db.prepare('INSERT OR REPLACE INTO asset_values(asset_id, date, value_cents) VALUES (?, ?, ?)');
  const d = new Date('2024-01-01T12:00:00Z');
  for (let i = 0; i < 800; i++) {
    insert.run(a.id, d.toISOString().slice(0, 10), 100 + i);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  const history = (await api.call('GET', '/api/data')).body.history;
  assert.ok(history.length < 400, `verdichtet auf ${history.length}`);
  assert.equal(history.at(-1).net, 899);
  const dates = history.map((p) => p.date);
  assert.deepEqual(dates, [...dates].sort());
});

test('Altes bzw. unvollständiges Backup lässt sich einspielen', async (t) => {
  const api = await ready(t);
  const minimal = {
    app: 'schatzkarte',
    schemaVersion: 1,
    categories: [{ id: 5, name: 'Konto' }],
    assets: [{ id: 9, category_id: 5, name: 'Giro', value_cents: 1234, value_date: '2026-01-01' }],
    asset_values: [{ asset_id: 9, date: '2026-01-01', value_cents: 1234 }]
  };
  assert.equal((await api.call('POST', '/api/restore', minimal)).status, 200);
  const data = (await api.call('GET', '/api/data')).body;
  assert.equal(data.categories[0].kind, 'asset');
  assert.equal(data.assets[0].monthly_cents, 0);
  assert.equal(data.history.at(-1).net, 1234);
  // Backup aus der Zukunft
  assert.equal((await api.call('POST', '/api/restore', { ...minimal, schemaVersion: 99 })).status, 400);
  // Kaputte Verweise -> 400, alte Daten bleiben
  const broken = { ...minimal, assets: [{ id: 1, category_id: 77, name: 'x', value_cents: 1, value_date: '2026-01-01' }], asset_values: [] };
  assert.equal((await api.call('POST', '/api/restore', broken)).status, 400);
  assert.equal((await api.call('GET', '/api/data')).body.assets[0].name, 'Giro');
});

test('Einrichtung mit unbekannten Kategorien und Einstellungen als Text', async (t) => {
  const api = await startApp();
  t.after(api.close);
  assert.equal((await api.call('POST', '/api/auth/setup', { password: PASSWORD, categories: ['quatsch'] })).status, 400);
  assert.equal((await api.call('POST', '/api/auth/setup', { password: PASSWORD, income: 'viel' })).status, 400);
  assert.equal((await api.call('POST', '/api/auth/setup', { password: PASSWORD })).status, 201); // Standard-Kategorien
  const s = await api.call('PATCH', '/api/settings', { redirect_freed: true, withdrawal_bp: '3,5' });
  assert.equal(s.body.redirect_freed, 1);
  assert.equal(s.body.withdrawal_bp, 350);
  assert.equal((await api.call('PATCH', '/api/settings', { withdrawal_bp: '0' })).status, 400);
  const frac = await api.call('PATCH', '/api/settings', { horizon_years: '20.5' });
  assert.equal(frac.status, 400);
  assert.match(frac.body.error, /^Der Zeitraum ist ungültig/); // verständliche Meldung statt interner Feldnamen
});

test('Kaufmännisch runden: 1,005 € sind 1,01 €', async (t) => {
  for (const [input, cents] of [['1,005', 101], ['0,285', 29], ['2,675', 268], ['10,075', 1008], ['1.234,565', 123457], ['4,35', 435], ['0,1', 10]]) {
    assert.equal(toCents(input), cents, input);
  }
  assert.equal(toBasisPoints('7,255'), 726);
  assert.equal(toBasisPoints('-1,005'), -101);
  assert.equal(toBasisPoints('0'), 0);
  assert.ok(!Object.is(toBasisPoints('-0,001'), -0), 'keine negative Null');
  // Kurs × Stück wird genauso gerundet
  const api = await ready(t);
  const res = await api.call('POST', '/api/assets', { category_id: api.cat['ETFs & Fonds'], name: 'Fonds', quantity: '3', price: '1,005' });
  assert.equal(res.status, 201);
  assert.equal(res.body.value_cents ?? (await api.call('GET', '/api/data')).body.assets[0].value_cents, 302);
});

test('Zu große Anfragen werden sauber beantwortet, Backup erst nach Anmeldung gelesen', async (t) => {
  const api = await ready(t);
  const big = JSON.stringify({ category_id: api.cat['ETFs & Fonds'], name: 'x'.repeat(2_000_000), value: 1 });
  const res = await Promise.race([api.call('POST', '/api/assets', big), new Promise((r) => setTimeout(() => r({ status: 'timeout' }), 5000))]);
  assert.equal(res.status, 413);
  assert.match(res.body.error, /zu groß/);
  // Verbindung hängt danach nicht
  assert.equal((await api.call('GET', '/api/data')).status, 200);
  // Ohne Anmeldung: 401, auch wenn die Datei groß ist
  const anon = await startApp();
  t.after(anon.close);
  const backup = JSON.stringify({ app: 'schatzkarte', categories: [], filler: 'x'.repeat(3_000_000) });
  assert.equal((await anon.call('POST', '/api/restore', backup)).status, 401);
});

test('Backup einer anderen App wird abgelehnt', async (t) => {
  const api = await ready(t);
  for (const app of ['hauskontor', 'nestwerk', undefined]) {
    const res = await api.call('POST', '/api/restore', { app, schemaVersion: 1, categories: [], assets: [], asset_values: [] });
    assert.equal(res.status, 400, String(app));
  }
  assert.ok((await api.call('GET', '/api/data')).body.categories.length > 0, 'alte Daten bleiben');
});

test('Fremde Webseiten können nichts auslösen (CSRF-Schutz)', async (t) => {
  const api = await ready(t);
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
    assert.equal((await api.call('POST', '/api/assets', 'name=x', { 'Content-Type': type })).status, 415, type);
  }
  assert.equal((await api.call('POST', '/api/restore', '{}', { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await api.call('POST', '/api/auth/logout', {}, { Origin: 'http://evil.example' })).status, 403);
  assert.equal((await api.call('GET', '/api/data')).status, 200, 'noch angemeldet');
});
