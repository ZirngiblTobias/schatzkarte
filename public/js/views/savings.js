// Bereich "Sparen": Sparquote, Einkommen, Sparpläne und Kreditraten, Wirkung von mehr Sparen.

import { $$, html, icon, eur0, eurShort, pct, amt, safeColor, centsToInput, parseNumber } from '../utils.js';
import { patch } from '../api.js';
import { state, refreshAll } from '../state.js';
import { attempt, toast } from '../ui.js';
import { gauge } from '../charts.js';
import { savingsRate, projectionInputs, project } from '../finance.js';
import { openAssetDetail } from '../forms.js';
import { foldCard, wireFolds } from '../fold.js';

export const title = 'Sparen';
export const fab = null;

function verdict(rate) {
  if (rate === null) return { title: 'Wie viel sparst du?', text: 'Trag dein monatliches Netto-Einkommen ein, dann berechne ich deine Sparquote.' };
  if (rate.rate >= 0.3) return { title: 'Sehr stark!', text: 'Mit über 30 % baust du richtig schnell Vermögen auf.' };
  if (rate.rate >= 0.2) return { title: 'Richtig gut', text: '20 % und mehr gelten als hervorragende Sparquote.' };
  if (rate.rate >= 0.1) return { title: 'Solide', text: 'Über 10 % ist ein guter Wert – jeder Prozentpunkt mehr wirkt langfristig enorm.' };
  if (rate.rate > 0) return { title: 'Guter Anfang', text: 'Schon kleine Erhöhungen machen über die Jahre einen großen Unterschied.' };
  return { title: 'Noch kein Sparplan', text: 'Hinterlege bei deinen Positionen, wie viel du monatlich einzahlst.' };
}

/** Welchen Unterschied macht `extra` Cent mehr pro Monat nach `years` Jahren? */
function effectOf(extra, years) {
  const positions = projectionInputs(state.data);
  const opts = { months: years * 12, dynamics: state.data.settings.dynamics_bp / 10000, redirectFreed: Boolean(state.data.settings.redirect_freed) };
  const base = project(positions, opts).at(-1).net;
  const more = project(positions, { ...opts, extraMonthly: extra }).at(-1).net;
  return more - base;
}

export function render(el) {
  const { data, summary } = state;
  const s = data.settings;
  const rate = savingsRate(summary, s.income_cents);
  const v = verdict(rate);
  const byCat = new Map(data.categories.map((c) => [c.id, c]));
  const active = data.assets.filter((a) => !a.archived);
  const savers = active.filter((a) => byCat.get(a.category_id)?.kind === 'asset').sort((a, b) => b.monthly_cents - a.monthly_cents || b.value_cents - a.value_cents);
  const loans = active.filter((a) => byCat.get(a.category_id)?.kind === 'liability');
  const onePercent = s.income_cents ? Math.round(s.income_cents / 100) : 5000;
  const years = s.horizon_years;
  const leftover = s.income_cents ? s.income_cents - summary.savings - summary.repayment : null;

  const planRow = (a) => {
    const c = byCat.get(a.category_id);
    return html`<li class="row">
      <span class="emoji-badge" style="background:${safeColor(c.color)}22">${c.icon}</span>
      <button type="button" class="row-main" data-asset="${a.id}" style="border:0;background:none;padding:0;text-align:left">
        <div class="row-title">${a.name}</div><div class="row-sub">${c.name}</div>
      </button>
      <label class="input-suffix plan-wrap" data-suffix="€"><input class="input plan-input amt" data-plan="${a.id}" inputmode="decimal" value="${centsToInput(a.monthly_cents, { emptyIfZero: true })}" placeholder="0" aria-label="Monatlich für ${a.name}"></label>
    </li>`;
  };

  el.innerHTML = html`
    <div class="card rate-card">
      ${gauge(rate ? rate.rate : null, rate ? pct(rate.rate) : '–')}
      <div class="rate-text">
        <h2>${v.title}</h2>
        <p>${v.text}</p>
        ${rate ? html`<p>${amt(eur0(summary.savings))} von ${amt(eur0(s.income_cents))} netto${summary.repayment ? html` · mit Tilgung ${pct(rate.withRepayment)}` : ''}</p>` : ''}
      </div>
    </div>

    ${foldCard({
      key: 'sparen.einkommen',
      title: 'Einkommen',
      extra: s.income_cents ? html`<span class="muted small amt">${eur0(s.income_cents)} netto</span>` : '',
      open: !s.income_cents,
      body: html`
      <div class="field-row">
        <label class="field input-suffix" data-suffix="€"><span>Netto pro Monat</span><input data-setting="income_cents" class="amt" inputmode="decimal" value="${centsToInput(s.income_cents, { emptyIfZero: true })}" placeholder="z. B. 3.200"></label>
        <label class="field input-suffix" data-suffix="€"><span>Lebenskosten / Monat</span><input data-setting="expenses_cents" class="amt" inputmode="decimal" value="${centsToInput(s.expenses_cents, { emptyIfZero: true })}" placeholder="z. B. 2.100"></label>
      </div>
      <p class="field-help">Die Lebenskosten brauche ich für deine „Freiheitszahl“ in der Prognose. Beides bleibt auf deinem Server.</p>
      ${leftover !== null ? html`<div class="split" style="margin-top:14px">
        <div><div class="kpi-label">Gespart & getilgt</div><div class="kpi-value amt">${eur0(summary.savings + summary.repayment)}</div></div>
        <div><div class="kpi-label">Bleibt zum Leben</div><div class="kpi-value amt ${leftover < 0 ? 'neg' : ''}">${eur0(leftover)}</div></div>
      </div>` : ''}
      `
    })}

    ${foldCard({
      key: 'sparen.plaene',
      title: 'Sparpläne',
      extra: html`<span class="muted small amt">${eur0(summary.savings)} / Monat</span>`,
      open: true,
      body: html`
      ${savers.length
        ? html`<ul class="list">${savers.map(planRow)}</ul><p class="field-help">Beträge direkt ändern – sie werden beim Verlassen des Feldes gespeichert.</p>`
        : html`<p class="muted">Lege zuerst unter „Vermögen“ Positionen an.</p>`}
      `
    })}

    ${loans.length
      ? foldCard({
          key: 'sparen.kredite',
          title: 'Kreditraten',
          extra: html`<span class="muted small amt">${eur0(summary.repayment)} / Monat</span>`,
          body: html`<ul class="list">${loans.map(planRow)}</ul>`
        })
      : ''}

    ${foldCard({
      key: 'sparen.wirkung',
      title: html`${icon('sparkles')} Was mehr Sparen bewirkt`,
      extra: '',
      open: false,
      body: html`
      <ul class="list">
        <li class="row"><div class="row-main"><div class="row-title">+${eur0(onePercent)} im Monat</div><div class="row-sub">${s.income_cents ? '1 % deines Einkommens' : 'zum Beispiel'}</div></div>
          <div class="row-end"><div class="amt pos" style="font-weight:800">+${eurShort(effectOf(onePercent, years))}</div><div class="muted small">nach ${years} Jahren</div></div></li>
        <li class="row"><div class="row-main"><div class="row-title">+${eur0(onePercent * 5)} im Monat</div><div class="row-sub">${s.income_cents ? '5 % deines Einkommens' : 'zum Beispiel'}</div></div>
          <div class="row-end"><div class="amt pos" style="font-weight:800">+${eurShort(effectOf(onePercent * 5, years))}</div><div class="muted small">nach ${years} Jahren</div></div></li>
      </ul>
      <p class="field-help">Berechnet mit der durchschnittlichen Rendite deiner Sparpläne. Mehr Szenarien unter „Prognose“.</p>
      `
    })}`;

  wireFolds(el);

  // Einstellungen speichern, wenn das Feld verlassen wird
  $$('[data-setting]', el).forEach((input) =>
    input.addEventListener('change', async () => {
      const text = input.value.trim();
      if (text && !(parseNumber(text) >= 0)) return toast('Bitte einen gültigen Betrag eingeben.', { type: 'error' });
      if (await attempt(() => patch('/api/settings', { [input.dataset.setting]: text || '0' }), 'Gespeichert')) await refreshAll();
    })
  );
  $$('[data-plan]', el).forEach((input) =>
    input.addEventListener('change', async () => {
      const text = input.value.trim();
      if (text && !(parseNumber(text) >= 0)) return toast('Bitte einen gültigen Betrag eingeben.', { type: 'error' });
      if (await attempt(() => patch(`/api/assets/${input.dataset.plan}`, { monthly: text || '0' }), 'Sparplan gespeichert')) await refreshAll();
    })
  );
  $$('[data-asset]', el).forEach((btn) => btn.addEventListener('click', () => openAssetDetail(Number(btn.dataset.asset))));
}
