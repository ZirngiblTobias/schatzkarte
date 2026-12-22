// Reine Rechenfunktionen ohne DOM – laufen im Browser und in den Tests (test/finance.test.js).
//
// Begriffe:
//   Position  = einzelner Vermögenswert oder Kredit (Tabelle assets)
//   Rendite   = erwartete Wertentwicklung pro Jahr; bei Krediten der Zins
//   Sparplan  = monatlicher Betrag, der in eine Position fließt; bei Krediten die Rate
// Alle Geldbeträge in Cent, Prozentwerte in Basispunkten (1 % = 100 bp).

/** Rendite einer Position in bp: eigene Annahme oder die der Kategorie. */
export const returnOf = (asset, category) => asset.return_bp ?? category?.return_bp ?? 0;

/** Summen über alle aktiven Positionen, gruppiert nach Kategorie. */
export function summarize(data) {
  const byId = new Map(data.categories.map((c) => [c.id, c]));
  const groups = data.categories.map((category) => ({ category, total: 0, monthly: 0, invested: 0, investedCovered: 0, positions: [], archived: [] }));
  const groupOf = new Map(groups.map((g) => [g.category.id, g]));
  let assets = 0;
  let liabilities = 0;
  let savings = 0;
  let repayment = 0;

  for (const a of data.assets) {
    const g = groupOf.get(a.category_id);
    if (!g) continue;
    if (a.archived) {
      g.archived.push(a);
      continue;
    }
    g.positions.push(a);
    g.total += a.value_cents;
    g.monthly += a.monthly_cents;
    if (a.invested_cents !== null && a.invested_cents !== undefined) {
      g.invested += a.invested_cents;
      g.investedCovered += a.value_cents;
    }
    if (byId.get(a.category_id).kind === 'liability') {
      liabilities += a.value_cents;
      repayment += a.monthly_cents;
    } else {
      assets += a.value_cents;
      savings += a.monthly_cents;
    }
  }
  for (const g of groups) {
    const base = g.category.kind === 'liability' ? liabilities : assets;
    g.share = base > 0 ? g.total / base : 0;
  }
  return { assets, liabilities, net: assets - liabilities, savings, repayment, groups };
}

/** Sparquote = monatlich gespart / Netto-Einkommen. null, wenn kein Einkommen hinterlegt ist. */
export function savingsRate(summary, incomeCents) {
  if (!incomeCents) return null;
  return { rate: summary.savings / incomeCents, withRepayment: (summary.savings + summary.repayment) / incomeCents };
}

/** Veränderung des Gesamtvermögens seit einem Datum (aus dem Verlauf). */
export function changeSince(history, sinceISO, currentNet) {
  let base = null;
  for (const p of history) {
    if (p.date <= sinceISO) base = p;
    else break;
  }
  if (!base) return null;
  const diff = currentNet - base.net;
  return { diff, pct: base.net ? diff / Math.abs(base.net) : null, from: base.date };
}

// ---------- Prognose ----------

/** Positionen in die Form bringen, mit der project() rechnet. */
export function projectionInputs(data) {
  const byId = new Map(data.categories.map((c) => [c.id, c]));
  return data.assets
    .filter((a) => !a.archived && byId.has(a.category_id))
    .map((a) => ({
      id: a.id,
      value: a.value_cents,
      monthly: a.monthly_cents,
      rate: returnOf(a, byId.get(a.category_id)) / 10000,
      liability: byId.get(a.category_id).kind === 'liability'
    }));
}

const monthlyRate = (annual) => Math.pow(1 + annual, 1 / 12) - 1;

/**
 * Rendite für zusätzliches Sparen ohne eigene Position: Durchschnitt der Sparpläne
 * (gewichtet nach Betrag), sonst Durchschnitt aller Anlagen (gewichtet nach Wert).
 */
export function blendedRate(positions) {
  const assets = positions.filter((p) => !p.liability);
  const byMonthly = assets.filter((p) => p.monthly > 0);
  const pool = byMonthly.length ? byMonthly : assets.filter((p) => p.value > 0);
  const weight = (p) => (byMonthly.length ? p.monthly : p.value);
  const total = pool.reduce((s, p) => s + weight(p), 0);
  return total > 0 ? pool.reduce((s, p) => s + p.rate * weight(p), 0) / total : 0;
}

/**
 * Vermögensverlauf Monat für Monat berechnen.
 *
 * Je Monat: erst wächst jede Position mit ihrer Rendite (bzw. der Kredit mit seinem Zins),
 * dann kommt die Sparrate dazu (bzw. die Rate geht vom Kredit ab).
 *
 * Optionen:
 *   months         Anzahl Monate
 *   savingsFactor  alle Sparpläne mal Faktor (1 = wie hinterlegt)
 *   extraMonthly   zusätzlich gesparte Cent pro Monat (fließen mit blendedRate in einen eigenen Topf)
 *   dynamics       jährliche Erhöhung der Sparraten (0.02 = 2 %)
 *   returnFactor   Renditen der Anlagen mal Faktor (0.5 = vorsichtig, 1.5 = optimistisch)
 *   inflation      >0: Ergebnis in heutiger Kaufkraft
 *   redirectFreed  Rate eines abbezahlten Kredits danach weiter sparen
 *
 * Ergebnis: Array mit months+1 Punkten {m, net, assets, liabilities, contributed}.
 *   contributed = Startvermögen + alles Eingezahlte/Getilgte – der Rest ist Rendite.
 */
export function project(positions, opts = {}) {
  const { months = 240, savingsFactor = 1, extraMonthly = 0, dynamics = 0, returnFactor = 1, inflation = 0, redirectFreed = true } = opts;
  const state = positions.map((p) => ({
    value: p.value,
    monthly: p.liability ? p.monthly : p.monthly * savingsFactor,
    liability: p.liability,
    rate: monthlyRate(p.liability ? p.rate : p.rate * returnFactor)
  }));
  const potRate = monthlyRate(blendedRate(positions) * returnFactor);
  let pot = 0; // zusätzliches Sparen + frei gewordene Kreditraten
  let contributed = positions.reduce((s, p) => s + (p.liability ? -p.value : p.value), 0);

  const snapshot = (m) => {
    let assets = pot;
    let liabilities = 0;
    for (const s of state) {
      if (s.liability) liabilities += s.value;
      else assets += s.value;
    }
    const deflate = inflation > 0 ? Math.pow(1 + inflation, m / 12) : 1;
    return {
      m,
      net: (assets - liabilities) / deflate,
      assets: assets / deflate,
      liabilities: liabilities / deflate,
      contributed: contributed / deflate
    };
  };

  const out = [snapshot(0)];
  for (let m = 0; m < months; m++) {
    const grow = Math.pow(1 + dynamics, Math.floor(m / 12)); // Sparraten steigen einmal pro Jahr
    let freed = 0;
    for (const s of state) {
      if (s.liability) {
        if (s.value <= 0) {
          freed += s.monthly;
          continue;
        }
        s.value *= 1 + s.rate;
        const pay = Math.min(s.monthly, s.value);
        s.value -= pay;
        contributed += pay;
        freed += s.monthly - pay; // letzte Rate ist meist kleiner
      } else {
        s.value *= 1 + s.rate;
        const add = s.monthly * grow;
        s.value += add;
        contributed += add;
      }
    }
    const toPot = extraMonthly * grow + (redirectFreed ? freed : 0);
    pot = pot * (1 + potRate) + toPot;
    contributed += toPot;
    out.push(snapshot(m + 1));
  }
  return out;
}

/** Erster Monat, in dem das Vermögen mindestens `target` erreicht. null = nicht im Zeitraum. */
export function monthReaching(series, target) {
  const hit = series.find((p) => p.net >= target);
  return hit ? hit.m : null;
}

/**
 * Wie viel muss ich zusätzlich pro Monat sparen, um `target` in `months` Monaten zu erreichen?
 * Gibt Cent zurück (auf volle Euro aufgerundet); 0 = klappt schon so.
 */
export function requiredExtra(positions, opts, target, months) {
  if (months < 1) return null;
  const reach = (extra) => {
    const series = project(positions, { ...opts, months, extraMonthly: (opts.extraMonthly || 0) + extra });
    return series[months].net >= target;
  };
  if (reach(0)) return 0;
  let low = 0;
  let high = Math.max(target, 100);
  if (!reach(high)) return null;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (reach(mid)) high = mid;
    else low = mid;
  }
  return Math.ceil(high / 100 - 1e-6) * 100; // Toleranz für Rundungsreste der Suche
}

const STEPS = [1, 2.5, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 2000, 5000, 10000].map(
  (k) => k * 1000 * 100
);

/** Runde Meilensteine oberhalb des aktuellen Vermögens. */
export function autoMilestones(currentNet, count = 4) {
  return STEPS.filter((s) => s > currentNet).slice(0, count);
}

/** Freiheitszahl: Vermögen, von dem man mit der Entnahmerate die Ausgaben bestreiten kann. */
export function freedomNumber(settings) {
  if (!settings.expenses_cents || !settings.withdrawal_bp) return null;
  return Math.round((settings.expenses_cents * 12) / (settings.withdrawal_bp / 10000));
}

// ---------- Datum ----------

/** "2026-12-04" + 7 Monate -> Date (erster des Monats). */
export function addMonths(iso, months) {
  const [y, m] = iso.split('-').map(Number);
  return new Date(y, m - 1 + months, 1);
}

/** 53 -> "4 J. 5 Mon." */
export function durationLabel(months) {
  if (months === null || months === undefined) return '–';
  if (months <= 0) return 'erreicht';
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (!y) return `${m} Mon.`;
  return m ? `${y} J. ${m} Mon.` : `${y} J.`;
}
