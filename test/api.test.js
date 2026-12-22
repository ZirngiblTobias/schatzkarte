'use strict';

// Integrationstests: echte App mit In-Memory-Datenbank und fester Uhr.

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/create-app');

const PASSWORD = 'sicheres-passwort';

async function startApp({ today = '2026-12-04' } = {}) {
  let clock = new Date(`${today}T10:00:00Z`);
  const { app, db } = createApp({ dbPath: ':memory:', now: () => clock });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  /** Ein "Browser" mit eigenem Cookie. */
  function client() {
    let cookie = '';
    async function call(method, url, body, extraHeaders = {}) {
      const res = await fetch(base + url, {
        method,
        headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...extraHeaders },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      const text = await res.text();
      const isJson = (res.headers.get('content-type') || '').includes('json');
      return { status: res.status, body: isJson && text ? JSON.parse(text) : text, headers: res.headers };
    }
    return { call };
  }

  return {
    db,
    client,
    setToday: (iso) => {
      clock = new Date(`${iso}T10:00:00Z`);
    },
    close: () => new Promise((resolve) => server.close(() => (db.close(), resolve())))
  };
}

async function setup(api, categories = ['etf', 'tagesgeld', 'schulden']) {
  const me = api.client();
  const r = await me.call('POST', '/api/auth/setup', { password: PASSWORD, categories, income: '3.200' });
  assert.equal(r.status, 201);
  const data = (await me.call('GET', '/api/data')).body;
  const cat = Object.fromEntries(data.categories.map((c) => [c.name, c.id]));
  return { me, cat };
}

test('Einrichtung, Login, Passwort und Schutz der API', async (t) => {
  const api = await startApp();
  t.after(api.close);
  const guest = api.client();

  const first = (await guest.call('GET', '/api/auth/status')).body;
  assert.equal(first.setupDone, false);
  assert.ok(first.presets.some((p) => p.key === 'etf'));
  assert.equal((await guest.call('POST', '/api/auth/setup', { password: 'kurz' })).status, 400);

  const { me } = await setup(api);
  assert.deepEqual((await me.call('GET', '/api/auth/status')).body, { setupDone: true, loggedIn: true });
  assert.equal((await guest.call('POST', '/api/auth/setup', { password: PASSWORD })).status, 409);
  assert.equal((await guest.call('GET', '/api/data')).status, 401);

  const data = (await me.call('GET', '/api/data')).body;
  assert.deepEqual(
    data.categories.map((c) => [c.name, c.kind]),
    [['ETFs & Fonds', 'asset'], ['Tagesgeld', 'asset'], ['Kredite & Schulden', 'liability']]
  );
  assert.equal(data.settings.income_cents, 320_000);

  assert.equal((await guest.call('POST', '/api/auth/login', { password: 'falsch' })).status, 401);
  assert.equal((await guest.call('POST', '/api/auth/login', { password: PASSWORD })).status, 200);
  assert.equal((await guest.call('GET', '/api/data')).status, 200);

  // Passwortwechsel beendet die anderen Sitzungen
  assert.equal((await me.call('POST', '/api/auth/password', { current: 'falsch', next: 'neues-passwort' })).status, 400);
  assert.equal((await me.call('POST', '/api/auth/password', { current: PASSWORD, next: 'neues-passwort' })).status, 200);
  assert.equal((await me.call('GET', '/api/data')).status, 200);
  assert.equal((await guest.call('GET', '/api/data')).status, 401);

  await me.call('POST', '/api/auth/logout');
  assert.equal((await me.call('GET', '/api/data')).status, 401);
});

test('CSRF-Schutz und Sicherheitsheader', async (t) => {
  const api = await startApp();
  t.after(api.close);
  const { me } = await setup(api);
  const evil = await me.call('POST', '/api/goals', { name: 'x', target: 1 }, { Origin: 'https://boese.example' });
  assert.equal(evil.status, 403);
  const form = await me.call('POST', '/api/goals', undefined, { 'Content-Type': 'application/x-www-form-urlencoded' });
  assert.equal(form.status, 415);
  const res = await me.call('GET', '/api/data');
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('Positionen anlegen, Werte fortschreiben, Verlauf und Gesamtvermögen', async (t) => {
  const api = await startApp({ today: '2026-01-15' });
  t.after(api.close);
  const { me, cat } = await setup(api);

  const etf = await me.call('POST', '/api/assets', {
    category_id: cat['ETFs & Fonds'],
    name: 'MSCI World',
    institution: 'Trade Republic',
    quantity: '100',
    price: '95,50',
    invested: '8.000',
    monthly: '500'
  });
  assert.equal(etf.status, 201);
  assert.equal(etf.body.value_cents, 955_000);
  assert.equal(etf.body.quantity, 100);
  assert.equal(etf.body.return_bp, null);

  // "0.085" ist eine Dezimalzahl (führende 0), "10.000" dagegen zehntausend
  const btc = (await me.call('POST', '/api/assets', { category_id: cat['ETFs & Fonds'], name: 'BTC', quantity: '0.085', price: '82000' })).body;
  assert.equal(btc.quantity, 0.085);
  assert.equal(btc.value_cents, 697_000);
  await me.call('DELETE', `/api/assets/${btc.id}`);

  const cash = (await me.call('POST', '/api/assets', { category_id: cat.Tagesgeld, name: 'Notgroschen', value: '10.000', return: '2,5' })).body;
  assert.equal(cash.return_bp, 250);
  const loan = (await me.call('POST', '/api/assets', { category_id: cat['Kredite & Schulden'], name: 'Autokredit', value: '6000', monthly: '250' })).body;

  assert.equal((await me.call('POST', '/api/assets', { category_id: cat.Tagesgeld, name: 'Ohne Wert' })).status, 400);
  assert.equal((await me.call('POST', '/api/assets', { category_id: 999, name: 'x', value: 1 })).status, 400);
  assert.equal((await me.call('POST', '/api/assets', { category_id: cat.Tagesgeld, name: 'x', value: 1, date: '2027-01-01' })).status, 400);

  // Einen Monat später: neuer Kurs (Stück bleiben) und Sammel-Update
  api.setToday('2026-02-15');
  const upd = await me.call('POST', `/api/assets/${etf.body.id}/values`, { price: '100' });
  assert.equal(upd.body.value_cents, 1_000_000);
  const bulk = await me.call('POST', '/api/assets/values', {
    items: [
      { id: cash.id, value: '10.500' },
      { id: loan.id, value: '5.750' },
      { id: etf.body.id, value: '' } // leer = unverändert
    ]
  });
  assert.deepEqual(bulk.body, { saved: 2 });

  // Nachgetragener alter Stand ändert den aktuellen Wert nicht
  await me.call('POST', `/api/assets/${cash.id}/values`, { value: '9.000', date: '2026-01-01' });

  const data = (await me.call('GET', '/api/data')).body;
  const byName = Object.fromEntries(data.assets.map((a) => [a.name, a]));
  assert.equal(byName.Notgroschen.value_cents, 1_050_000);
  assert.equal(byName.Notgroschen.value_date, '2026-02-15');
  assert.deepEqual(
    data.history.map((p) => [p.date, p.net]),
    [
      ['2026-01-01', 900_000],
      ['2026-01-15', 955_000 + 1_000_000 - 600_000],
      ['2026-02-15', 1_000_000 + 1_050_000 - 575_000]
    ]
  );

  // Verlauf ansehen und Eintrag löschen
  const history = (await me.call('GET', `/api/assets/${cash.id}/values`)).body;
  assert.deepEqual(history.map((h) => h.date), ['2026-02-15', '2026-01-15', '2026-01-01']);
  const afterDelete = await me.call('DELETE', `/api/assets/${cash.id}/values/2026-02-15`);
  assert.equal(afterDelete.body.value_cents, 1_000_000);
  await me.call('DELETE', `/api/assets/${cash.id}/values/2026-01-01`);
  assert.equal((await me.call('DELETE', `/api/assets/${cash.id}/values/2026-01-15`)).status, 409);

  // Bearbeiten: neuer Wert landet als Stand von heute im Verlauf, Rendite zurück auf Kategorie
  const edited = await me.call('PATCH', `/api/assets/${cash.id}`, { name: 'Notgroschen ING', value: '11.000', return: '' });
  assert.equal(edited.body.name, 'Notgroschen ING');
  assert.equal(edited.body.value_cents, 1_100_000);
  assert.equal(edited.body.return_bp, null);
  assert.equal(edited.body.value_date, '2026-02-15');
});

test('Auflösen, Löschen und Kategorien verwalten', async (t) => {
  const api = await startApp();
  t.after(api.close);
  const { me, cat } = await setup(api);
  const a = (await me.call('POST', '/api/assets', { category_id: cat.Tagesgeld, name: 'Altes Konto', value: '500', monthly: '50' })).body;
  const b = (await me.call('POST', '/api/assets', { category_id: cat.Tagesgeld, name: 'Neues Konto', value: '1000' })).body;

  api.setToday('2026-12-10');
  const archived = (await me.call('POST', `/api/assets/${a.id}/archive`)).body;
  assert.equal(archived.archived, 1);
  assert.equal(archived.value_cents, 0);
  assert.equal(archived.monthly_cents, 0);
  const data = (await me.call('GET', '/api/data')).body;
  assert.equal(data.history.at(-1).net, 100_000);

  // Kategorie mit Positionen nur löschen, wenn ein Ziel angegeben ist
  assert.equal((await me.call('DELETE', `/api/categories/${cat.Tagesgeld}`)).status, 409);
  const neu = (await me.call('POST', '/api/categories', { name: 'Konten', icon: '🏦', color: '#112233', return: '1,5' })).body;
  assert.equal(neu.return_bp, 150);
  assert.equal((await me.call('DELETE', `/api/categories/${cat.Tagesgeld}?move_to=${neu.id}`)).status, 204);
  const moved = (await me.call('GET', '/api/data')).body.assets;
  assert.ok(moved.every((x) => x.category_id === neu.id));

  assert.equal((await me.call('PATCH', `/api/categories/${neu.id}`, { return: '80' })).status, 400);
  assert.equal((await me.call('PATCH', `/api/categories/${neu.id}`, { color: 'rot' })).status, 400);
  await me.call('POST', `/api/categories/${neu.id}/move`, { direction: -1 });
  const order = (await me.call('GET', '/api/data')).body.categories.map((c) => c.name);
  assert.deepEqual(order, ['ETFs & Fonds', 'Konten', 'Kredite & Schulden']);

  assert.equal((await me.call('DELETE', `/api/assets/${b.id}`)).status, 204);
  assert.equal((await me.call('GET', `/api/assets/${b.id}/values`)).status, 404);
});

test('Ziele und Einstellungen', async (t) => {
  const api = await startApp();
  t.after(api.close);
  const { me } = await setup(api);
  const goal = await me.call('POST', '/api/goals', { name: 'Eigenkapital Haus', icon: '🏡', target: '80.000', target_date: '2030-06-01' });
  assert.equal(goal.status, 201);
  assert.equal(goal.body.target_cents, 8_000_000);
  assert.equal((await me.call('POST', '/api/goals', { name: 'Ohne Betrag' })).status, 400);
  const patched = await me.call('PATCH', `/api/goals/${goal.body.id}`, { target_date: '' });
  assert.equal(patched.body.target_date, null);
  assert.equal((await me.call('DELETE', `/api/goals/${goal.body.id}`)).status, 204);

  const s = await me.call('PATCH', '/api/settings', { expenses_cents: '2.400', inflation_bp: '2,5', horizon_years: 30, redirect_freed: false });
  assert.equal(s.body.expenses_cents, 240_000);
  assert.equal(s.body.inflation_bp, 250);
  assert.equal(s.body.horizon_years, 30);
  assert.equal(s.body.redirect_freed, 0);
  assert.equal((await me.call('PATCH', '/api/settings', { horizon_years: 99 })).status, 400);
  assert.equal((await me.call('PATCH', '/api/settings', { unbekannt: 1 })).status, 400);
});

test('Backup, Wiederherstellung und CSV-Export', async (t) => {
  const api = await startApp();
  t.after(api.close);
  const { me, cat } = await setup(api);
  await me.call('POST', '/api/assets', { category_id: cat['ETFs & Fonds'], name: '=HYPERLINK("x")', value: '1.234,56' });
  await me.call('POST', '/api/goals', { name: 'Million', target: '1000000' });

  const backup = (await me.call('GET', '/api/backup')).body;
  assert.equal(backup.app, 'schatzkarte');
  assert.equal(backup.owner, undefined); // kein Passwort im Backup
  assert.equal(backup.assets.length, 1);

  await me.call('POST', '/api/goals', { name: 'Wird überschrieben', target: '5' });
  assert.equal((await me.call('POST', '/api/restore', { app: 'fremd' })).status, 400);
  assert.equal((await me.call('POST', '/api/restore', backup)).status, 200);
  const data = (await me.call('GET', '/api/data')).body;
  assert.deepEqual(data.goals.map((g) => g.name), ['Million']);
  assert.equal(data.history.at(-1).net, 123_456);

  const csv = await me.call('GET', '/api/export/positions.csv');
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(csv.body, /'=HYPERLINK\(""x""\)/); // Formel entschärft
  assert.match(csv.body, /1234,56/);
  const hist = await me.call('GET', '/api/export/history.csv');
  assert.match(hist.body, /^Datum;Kategorie;Position/); // fetch entfernt das BOM beim Lesen
});
