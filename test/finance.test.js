'use strict';

// Tests für die Rechenlogik in public/js/finance.js (Prognose, Summen, Sparquote).

const test = require('node:test');
const assert = require('node:assert/strict');

let f;
test.before(async () => {
  f = await import('../public/js/finance.js');
});

const near = (actual, expected, tolerance = 1) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `erwartet ≈ ${expected}, erhalten ${actual}`);

test('Zinseszins ohne Sparplan: 10.000 € mit 7 % über 10 Jahre', () => {
  const s = f.project([{ value: 1_000_000, monthly: 0, rate: 0.07, liability: false }], { months: 120 });
  near(s[120].net, 1_000_000 * 1.07 ** 10); // 19.671,51 €
  assert.equal(s[120].contributed, 1_000_000);
});

test('Sparplan entspricht der Rentenformel (nachschüssig)', () => {
  const s = f.project([{ value: 0, monthly: 10_000, rate: 0.06, liability: false }], { months: 120 });
  const i = 1.06 ** (1 / 12) - 1;
  near(s[120].net, (10_000 * ((1 + i) ** 120 - 1)) / i);
  assert.equal(s[120].contributed, 120 * 10_000);
});

test('Ohne Rendite wächst nur das Eingezahlte, Dynamik erhöht jährlich', () => {
  const s = f.project([{ value: 0, monthly: 10_000, rate: 0, liability: false }], { months: 24, dynamics: 0.1 });
  near(s[24].net, 12 * 10_000 + 12 * 11_000);
});

test('Kredit wird getilgt, frei werdende Rate wird weiter gespart', () => {
  const positions = [{ value: 100_000, monthly: 25_000, rate: 0, liability: true }];
  const s = f.project(positions, { months: 6 });
  assert.equal(s[0].net, -100_000);
  assert.equal(s[4].liabilities, 0);
  near(s[6].net, 50_000); // 2 Monate × 250 € danach gespart
  const noRedirect = f.project(positions, { months: 6, redirectFreed: false });
  near(noRedirect[6].net, 0);
});

test('Inflation rechnet in heutige Kaufkraft um', () => {
  const s = f.project([{ value: 1_000_000, monthly: 0, rate: 0.02, liability: false }], { months: 120, inflation: 0.02 });
  near(s[120].net, 1_000_000);
});

test('Szenarien: halbe und anderthalbfache Rendite', () => {
  const p = [{ value: 1_000_000, monthly: 0, rate: 0.06, liability: false }];
  near(f.project(p, { months: 12, returnFactor: 0.5 })[12].net, 1_030_000);
  near(f.project(p, { months: 12, returnFactor: 1.5 })[12].net, 1_090_000);
});

test('monthReaching und requiredExtra', () => {
  const p = [{ value: 0, monthly: 10_000, rate: 0, liability: false }];
  const s = f.project(p, { months: 60 });
  assert.equal(f.monthReaching(s, 300_000), 30);
  assert.equal(f.monthReaching(s, 10_000_000), null);
  assert.equal(f.requiredExtra(p, {}, 100_000, 10), 0);
  // 12 Monate bis 240.000 Cent: 100 € Sparplan + 100 € extra
  assert.equal(f.requiredExtra(p, {}, 240_000, 12), 10_000);
});

test('summarize, savingsRate und changeSince', () => {
  const data = {
    categories: [
      { id: 1, name: 'ETF', kind: 'asset', return_bp: 600 },
      { id: 2, name: 'Kredit', kind: 'liability', return_bp: 400 }
    ],
    assets: [
      { id: 1, category_id: 1, value_cents: 300_000, monthly_cents: 50_000, invested_cents: 250_000, archived: 0, return_bp: null },
      { id: 2, category_id: 1, value_cents: 100_000, monthly_cents: 0, invested_cents: null, archived: 0, return_bp: 800 },
      { id: 3, category_id: 1, value_cents: 0, monthly_cents: 0, invested_cents: null, archived: 1, return_bp: null },
      { id: 4, category_id: 2, value_cents: 50_000, monthly_cents: 20_000, invested_cents: null, archived: 0, return_bp: null }
    ]
  };
  const s = f.summarize(data);
  assert.equal(s.assets, 400_000);
  assert.equal(s.liabilities, 50_000);
  assert.equal(s.net, 350_000);
  assert.equal(s.groups[0].share, 1);
  assert.equal(s.groups[0].archived.length, 1);
  assert.deepEqual(f.savingsRate(s, 250_000), { rate: 0.2, withRepayment: 0.28 });
  assert.equal(f.savingsRate(s, 0), null);

  const inputs = f.projectionInputs(data);
  assert.equal(inputs.length, 3);
  assert.equal(inputs[1].rate, 0.08);
  assert.equal(f.blendedRate(inputs), 0.06);

  const history = [{ date: '2026-01-01', net: 200_000 }, { date: '2026-06-01', net: 300_000 }];
  assert.deepEqual(f.changeSince(history, '2026-03-01', 350_000), { diff: 150_000, pct: 0.75, from: '2026-01-01' });
  assert.equal(f.changeSince(history, '2025-01-01', 1), null);
});

test('Meilensteine, Freiheitszahl, Zeitangaben', () => {
  assert.deepEqual(f.autoMilestones(3_000_000, 3), [4_000_000, 5_000_000, 7_500_000]);
  assert.equal(f.freedomNumber({ expenses_cents: 250_000, withdrawal_bp: 400 }), 75_000_000);
  assert.equal(f.freedomNumber({ expenses_cents: 0, withdrawal_bp: 400 }), null);
  assert.equal(f.durationLabel(53), '4 J. 5 Mon.');
  assert.equal(f.durationLabel(8), '8 Mon.');
  assert.equal(f.durationLabel(24), '2 J.');
  assert.equal(f.addMonths('2026-12-04', 2).getMonth(), 1);
});

test('Randfälle der Prognose', () => {
  // Keine Positionen
  const empty = f.project([], { months: 12 });
  assert.equal(empty.length, 13);
  assert.equal(empty[12].net, 0);
  assert.equal(f.blendedRate([]), 0);
  // 0 Monate
  assert.equal(f.project([{ value: 100, monthly: 0, rate: 0.05, liability: false }], { months: 0 }).length, 1);
  // Negative Rendite
  const down = f.project([{ value: 1_000_000, monthly: 0, rate: -0.1, liability: false }], { months: 12 });
  near(down[12].net, 900_000);
  // Rate kleiner als Zinsen: Schuld wächst, wird nie negativ, nichts wird "frei"
  const trap = f.project([{ value: 1_000_000, monthly: 1_000, rate: 0.12, liability: true }], { months: 24 });
  assert.ok(trap[24].liabilities > 1_000_000);
  assert.ok(trap.every((p) => p.assets >= 0));
  // Ziel unerreichbar -> null; schon erreicht -> 0
  const cash = [{ value: 100_000, monthly: 0, rate: 0, liability: false }];
  assert.equal(f.requiredExtra(cash, {}, 50_000, 12), 0);
  assert.equal(f.requiredExtra(cash, {}, 200_000, 0), null);
  assert.equal(f.requiredExtra(cash, {}, 200_000, 1), 100_000);
  // Negatives Vermögen: Meilenstein 0 wird erst nach Tilgung erreicht
  const loan = f.project([{ value: 100_000, monthly: 50_000, rate: 0, liability: true }], { months: 3 });
  assert.equal(f.monthReaching(loan, 0), 2);
  // Meilensteine bei negativem Vermögen beginnen beim ersten Schritt
  assert.equal(f.autoMilestones(-500_000, 1)[0], 100_000); // 1.000 €
  assert.deepEqual(f.autoMilestones(2_000_000_000_00), []);
});

test('Summen ignorieren Positionen ohne Kategorie und Sparquote ohne Sparen', () => {
  const s = f.summarize({ categories: [{ id: 1, kind: 'asset' }], assets: [{ id: 1, category_id: 99, value_cents: 5, monthly_cents: 0, archived: 0 }] });
  assert.equal(s.net, 0);
  assert.deepEqual(f.savingsRate(s, 100_000), { rate: 0, withRepayment: 0 });
});
