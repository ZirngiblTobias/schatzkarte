// Bereich "Übersicht": Gesamtvermögen, Veränderung, Aufteilung, Sparquote, nächster Meilenstein.

import { html, icon, eur0, eurShort, eurSigned, pct, amt, safeColor, isoMinusDays, daysBetween } from '../utils.js';
import { state } from '../state.js';
import { donut, sparkline } from '../charts.js';
import { changeSince, savingsRate, projectionInputs, project, autoMilestones, monthReaching, durationLabel } from '../finance.js';
import { openAssetForm, openQuickUpdate, openAssetDetail } from '../forms.js';
import { foldCard, wireFolds } from '../fold.js';

export const title = 'Übersicht';
export const fab = null;

const STALE_DAYS = 45;

function changePill(change, label) {
  if (!change) return '';
  const tone = change.diff > 0 ? 'good' : change.diff < 0 ? 'bad' : '';
  return html`<span class="pill ${tone}">${icon(change.diff >= 0 ? 'arrow-up-right' : 'arrow-down-right')} ${amt(eurSigned(change.diff))}${change.pct !== null ? ` · ${pct(change.pct)}` : ''} <span style="opacity:.75">${label}</span></span>`;
}

export function render(el) {
  const { data, summary } = state;
  const active = data.assets.filter((a) => !a.archived);

  if (!active.length) {
    el.innerHTML = html`
      <div class="card empty">
        <div class="big">🗺️</div>
        <h2>Deine Schatzkarte ist noch leer</h2>
        <p>Trag deine erste Position ein – zum Beispiel dein Tagesgeld, dein ETF-Depot oder das Girokonto. Danach siehst du hier dein Gesamtvermögen und wohin die Reise geht.</p>
        <button class="btn btn-primary" type="button" data-add>${icon('plus')} Erste Position anlegen</button>
      </div>`;
    el.querySelector('[data-add]').addEventListener('click', () => openAssetForm());
    return;
  }

  const today = data.today;
  const month = changeSince(data.history, isoMinusDays(today, 30), summary.net);
  const year = changeSince(data.history, `${Number(today.slice(0, 4)) - 1}-12-31`, summary.net);
  const sparkValues = data.history.slice(-120).map((p) => p.net);
  const rate = savingsRate(summary, data.settings.income_cents);
  const stale = active.filter((a) => daysBetween(a.value_date, today) > STALE_DAYS);

  // Nächster Meilenstein mit den hinterlegten Sparplänen und Renditen
  const positions = projectionInputs(data);
  const series = project(positions, { months: 600, dynamics: data.settings.dynamics_bp / 10000, redirectFreed: Boolean(data.settings.redirect_freed) });
  const next = autoMilestones(summary.net, 1)[0];
  const nextIn = next ? monthReaching(series, next) : null;

  const assetGroups = summary.groups.filter((g) => g.category.kind === 'asset' && g.total > 0).sort((a, b) => b.total - a.total);
  const catOf0 = (a) => data.categories.find((c) => c.id === a.category_id);
  const top = [...active].filter((a) => a.value_cents > 0 && catOf0(a)?.kind === 'asset').sort((a, b) => b.value_cents - a.value_cents).slice(0, 5);
  const catOf = (a) => data.categories.find((c) => c.id === a.category_id);

  el.innerHTML = html`
    <section class="hero">
      <div class="hero-label">Gesamtvermögen</div>
      <div class="hero-value">${amt(eur0(summary.net))}</div>
      <div class="hero-meta">
        ${changePill(month, '30 Tage')}
        ${changePill(year, 'seit Jahresbeginn')}
        ${!month && !year ? html`<span class="pill">${icon('history')} Verlauf entsteht mit jedem neuen Stand</span>` : ''}
      </div>
      ${sparkValues.length > 1 ? sparkline(sparkValues, { color: '#ffffff' }) : ''}
    </section>

    ${summary.liabilities > 0
      ? html`<div class="grid-2">
          <div class="card"><div class="kpi-label">Vermögen</div><div class="kpi-value">${amt(eur0(summary.assets))}</div></div>
          <div class="card"><div class="kpi-label">Schulden</div><div class="kpi-value neg">${amt(`−${eur0(summary.liabilities)}`)}</div></div>
        </div>`
      : ''}

    ${stale.length
      ? html`<div class="hint" style="margin-top:14px">${icon('calendar')}<span><strong>${stale.length} ${stale.length === 1 ? 'Wert ist' : 'Werte sind'}</strong> älter als ${STALE_DAYS} Tage.</span><button type="button" class="link-btn" data-update>Aktualisieren</button></div>`
      : ''}

    ${assetGroups.length ? foldCard({
        key: 'uebersicht.aufteilung',
        title: 'Aufteilung',
        extra: html`<span class="muted small">${assetGroups.length} Kategorien</span>`,
        body: html`
        <div class="donut-wrap">
          ${donut(
            assetGroups.map((g) => ({ value: g.total, color: safeColor(g.category.color) })),
            html`<strong class="amt">${eurShort(summary.assets)}</strong><span>Vermögen</span>`
          )}
          <ul class="list alloc-list">
            ${assetGroups.map(
              (g) => html`<li class="row"><span class="dot" style="background:${safeColor(g.category.color)}"></span>
                <div class="row-main"><div class="row-title">${g.category.icon} ${g.category.name}</div></div>
                <div class="row-end"><div class="amt small" style="font-weight:700">${eur0(g.total)}</div><div class="muted small">${pct(g.share)}</div></div></li>`
            )}
          </ul>
        </div>
        `
      }) : ''}

    <div class="grid-2">
      <a class="card" href="#sparen" style="text-decoration:none;color:inherit">
        <div class="kpi-label">${icon('piggy-bank')} Sparquote</div>
        <div class="kpi-value">${rate ? pct(rate.rate) : '–'}</div>
        <div class="kpi-sub">${rate ? html`${amt(eur0(summary.savings))} pro Monat` : 'Einkommen eintragen'}</div>
      </a>
      <a class="card" href="#prognose" style="text-decoration:none;color:inherit">
        <div class="kpi-label">${icon('flag')} Meilenstein</div>
        <div class="kpi-value amt">${next ? eurShort(next) : '–'}</div>
        <div class="kpi-sub">${nextIn !== null ? `in ca. ${durationLabel(nextIn)}` : 'mit Sparplan erreichbar'}</div>
      </a>
    </div>

    ${top.length ? foldCard({
        key: 'uebersicht.positionen',
        title: 'Größte Positionen',
        extra: html`<a class="link-btn" href="#vermoegen">Alle</a>`,
        body: html`
        <ul class="list">
          ${top.map((a) => {
            const c = catOf(a);
            return html`<li class="row pos-row" data-asset="${a.id}"><span class="emoji-badge" style="background:${safeColor(c.color)}22">${c.icon}</span>
              <div class="row-main"><div class="row-title">${a.name}</div><div class="row-sub">${c.name}${a.institution ? ` · ${a.institution}` : ''}</div></div>
              <div class="row-end"><div class="amt" style="font-weight:700">${eur0(a.value_cents)}</div><div class="muted small">${pct(summary.assets ? a.value_cents / summary.assets : 0)}</div></div></li>`;
          })}
        </ul>
        `
      }) : ''}`;

  wireFolds(el);
  el.querySelector('[data-update]')?.addEventListener('click', openQuickUpdate);
  el.querySelectorAll('[data-asset]').forEach((row) => row.addEventListener('click', () => openAssetDetail(Number(row.dataset.asset))));
}
