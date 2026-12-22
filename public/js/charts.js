// Diagramme als selbst gezeichnetes SVG – keine fremde Bibliothek, keine externen Server.
//
//   donut(groups)            Aufteilung nach Kategorie
//   gauge(fraction)          Ring für die Sparquote
//   sparkline(values)        Mini-Verlauf
//   forecastChart(el, opts)  Verlauf + Prognose mit Szenario-Band, Zielen und Tooltip

import { html, raw, eurShort, eur0, monthYear, escapeHTML } from './utils.js';

let uid = 0;
const f1 = (n) => Math.round(n * 10) / 10;

// ---------- Donut ----------

/** items: [{value, color}] – Ringdiagramm (Markup). */
export function donut(items, centerHTML) {
  const total = items.reduce((s, i) => s + Math.max(0, i.value), 0);
  const r = 60;
  const c = 2 * Math.PI * r;
  const visible = items.filter((i) => i.value > 0);
  const gap = visible.length > 1 ? 3 : 0;
  let offset = 0;
  const segments = visible.map((i) => {
    const len = (i.value / total) * c;
    const seg = `<circle cx="75" cy="75" r="${r}" fill="none" stroke="${i.color}" stroke-width="18" stroke-dasharray="${f1(Math.max(0.5, len - gap))} ${f1(c)}" stroke-dashoffset="${f1(-offset)}"/>`;
    offset += len;
    return seg;
  });
  const empty = `<circle cx="75" cy="75" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="18"/>`;
  return html`<div class="donut"><svg viewBox="0 0 150 150" aria-hidden="true">${raw(total > 0 ? segments.join('') : empty)}</svg><div class="donut-center">${centerHTML}</div></div>`;
}

// ---------- Ring für die Sparquote ----------

export function gauge(fraction, label) {
  const r = 50;
  const c = 2 * Math.PI * r;
  const shown = Math.max(0, Math.min(1, fraction ?? 0));
  const color = fraction === null ? 'var(--surface-3)' : fraction >= 0.2 ? 'var(--good)' : fraction >= 0.1 ? 'var(--accent)' : 'var(--goal)';
  return html`<div class="gauge">
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="12"/>
      <circle cx="60" cy="60" r="${r}" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${f1(shown * c)} ${f1(c)}"/>
    </svg>
    <div class="gauge-center"><strong>${label}</strong><span>Sparquote</span></div>
  </div>`;
}

// ---------- Sparkline ----------

/** values: Zahlen in zeitlicher Reihenfolge. */
export function sparkline(values, { color = 'var(--accent)' } = {}) {
  if (values.length < 2) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [f1((i / (values.length - 1)) * 100), f1(28 - ((v - min) / span) * 26)]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
  return raw(`<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
    <path class="fill" d="${line} L100 30 L0 30 Z" fill="color-mix(in srgb, ${color} 14%, transparent)" stroke="none"/>
    <path class="line" d="${line}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
  </svg>`);
}

// ---------- Verlauf + Prognose ----------

/** "Schöne" Schrittweite für Achsen: 1, 2, 2,5 oder 5 × 10^n */
function niceStep(raw) {
  const exp = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp;
}

/**
 * Zeichnet Verlauf (durchgezogen) und Prognose (gestrichelt, mit Band) in `el`.
 *   history:  [{t, v}]                      vergangene Werte (t = Zeitstempel ms, v = Cent)
 *   forecast: [{t, v, lo, hi, paid}]        Prognose ab heute
 *   goals:    [{v, label}]                  waagrechte Ziel-Linien
 */
export function forecastChart(el, { history = [], forecast = [], goals = [], height = 250 }) {
  const id = ++uid;
  const width = Math.max(280, Math.round(el.clientWidth || 340));
  const pad = { l: 4, r: 6, t: 16, b: 26 };
  const all = [...history, ...forecast];
  if (!all.length) {
    el.innerHTML = '';
    return;
  }

  const t0 = all[0].t;
  const t1 = all[all.length - 1].t;
  let vMin = Math.min(0, ...all.map((p) => p.lo ?? p.v));
  let vMax = Math.max(...all.map((p) => p.hi ?? p.v), 1);
  const shownGoals = goals.filter((g) => g.v > vMin && g.v <= vMax * 1.25);
  vMax = Math.max(vMax, ...shownGoals.map((g) => g.v));
  const step = niceStep((vMax - vMin) / 4 || 1);
  vMin = Math.floor(vMin / step) * step;
  vMax = Math.ceil((vMax * 1.04) / step) * step;

  const x = (t) => pad.l + ((t - t0) / (t1 - t0 || 1)) * (width - pad.l - pad.r);
  const y = (v) => pad.t + (1 - (v - vMin) / (vMax - vMin || 1)) * (height - pad.t - pad.b);
  const path = (pts, key = 'v') => pts.map((p, i) => `${i ? 'L' : 'M'}${f1(x(p.t))} ${f1(y(p[key]))}`).join(' ');

  // Raster und Beschriftung
  const grid = [];
  for (let v = vMin; v <= vMax + step / 2; v += step) {
    grid.push(`<line x1="${pad.l}" x2="${width - pad.r}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`);
    grid.push(`<text class="amt" x="${pad.l + 2}" y="${f1(y(v) - 4)}">${escapeHTML(eurShort(v))}</text>`);
  }
  const years = (t1 - t0) / (365.25 * 86_400_000);
  const yearStep = years <= 6 ? 1 : years <= 12 ? 2 : years <= 30 ? 5 : 10;
  const xLabels = [];
  const firstYear = new Date(t0).getFullYear() + 1;
  for (let yr = firstYear; ; yr++) {
    const t = new Date(yr, 0, 1).getTime();
    if (t > t1) break;
    if (yr % yearStep) continue;
    xLabels.push(`<text x="${f1(x(t))}" y="${height - 6}" text-anchor="middle">${yr}</text>`);
  }

  const parts = [];
  parts.push(`<defs><linearGradient id="histFill${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity="0.22"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>`);
  parts.push(`<g class="grid">${grid.filter((g) => g.startsWith('<line')).join('')}</g>`);
  parts.push(`<g class="axis">${grid.filter((g) => g.startsWith('<text')).join('')}${xLabels.join('')}</g>`);

  if (forecast.length > 1) {
    const band = `${path(forecast, 'hi')} ${forecast
      .slice()
      .reverse()
      .map((p) => `L${f1(x(p.t))} ${f1(y(p.lo))}`)
      .join(' ')} Z`;
    parts.push(`<path class="band" d="${band}"/>`);
    parts.push(`<path class="line-paid" d="${path(forecast, 'paid')}"/>`);
  }
  if (history.length > 1) {
    const base = y(Math.max(vMin, 0));
    parts.push(`<path d="${path(history)} L${f1(x(history.at(-1).t))} ${f1(base)} L${f1(x(history[0].t))} ${f1(base)} Z" fill="url(#histFill${id})"/>`);
    parts.push(`<path class="line-history" d="${path(history)}"/>`);
  }
  if (forecast.length > 1) parts.push(`<path class="line-forecast" d="${path(forecast)}"/>`);
  if (history.length && forecast.length) {
    const tx = f1(x(forecast[0].t));
    parts.push(`<line class="today-line" x1="${tx}" x2="${tx}" y1="${pad.t}" y2="${height - pad.b}"/>`);
  }
  // Ziel-Linien; liegen zwei Beschriftungen zu nah beieinander, rutscht die untere unter ihre Linie
  let lastLabelY = -Infinity;
  for (const g of [...shownGoals].sort((a, b) => b.v - a.v)) {
    const gy = f1(y(g.v));
    let ly = gy - 5;
    if (ly - lastLabelY < 14) ly = gy + 14;
    lastLabelY = ly;
    parts.push(`<line class="goal-line" x1="${pad.l}" x2="${width - pad.r}" y1="${gy}" y2="${gy}"/>`);
    parts.push(`<text class="goal-label" x="${width - pad.r - 2}" y="${f1(ly)}" text-anchor="end">${escapeHTML(g.label)}</text>`);
  }
  parts.push(`<line class="cursor-line" y1="${pad.t}" y2="${height - pad.b}" visibility="hidden"/><circle class="cursor-dot" r="5" visibility="hidden"/>`);

  el.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Vermögensverlauf und Prognose">${parts.join('')}</svg><div class="chart-tip" hidden></div>`;

  // Tooltip: nächster Punkt zur Finger-/Mausposition
  const svg = el.querySelector('svg');
  const tip = el.querySelector('.chart-tip');
  const cursor = svg.querySelector('.cursor-line');
  const dot = svg.querySelector('.cursor-dot');
  const hide = () => {
    tip.hidden = true;
    cursor.setAttribute('visibility', 'hidden');
    dot.setAttribute('visibility', 'hidden');
  };
  const show = (clientX) => {
    const box = svg.getBoundingClientRect();
    const px = ((clientX - box.left) / box.width) * width;
    let best = all[0];
    for (const p of all) if (Math.abs(x(p.t) - px) < Math.abs(x(best.t) - px)) best = p;
    const cx = x(best.t);
    cursor.setAttribute('x1', cx);
    cursor.setAttribute('x2', cx);
    cursor.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', cx);
    dot.setAttribute('cy', y(best.v));
    dot.setAttribute('visibility', 'visible');
    const isForecast = best.lo !== undefined;
    tip.innerHTML = String(html`
      <div>${monthYear(new Date(best.t))}${isForecast ? ' · Prognose' : ''}</div>
      <strong class="amt">${eur0(best.v)}</strong>
      ${isForecast ? html`<div class="tip-row"><span>Spanne</span><span class="amt">${eurShort(best.lo)} – ${eurShort(best.hi)}</span></div>
      <div class="tip-row"><span>davon eingezahlt</span><span class="amt">${eurShort(best.paid)}</span></div>` : ''}`);
    tip.hidden = false;
    const left = (cx / width) * box.width;
    const tipWidth = tip.offsetWidth;
    tip.style.left = `${Math.max(0, Math.min(box.width - tipWidth, left - tipWidth / 2))}px`;
    tip.style.top = `${-tip.offsetHeight - 6}px`;
  };
  svg.addEventListener('pointermove', (e) => show(e.clientX));
  svg.addEventListener('pointerdown', (e) => show(e.clientX));
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('pointercancel', hide);
}

