// Bereich "Vermögen": alle Positionen, gruppiert nach Kategorie, mit Hinzufügen je Kategorie.

import { html, icon, eur0, eurSigned, pct, amt, safeColor, ageLabel, daysBetween, formatNumber } from '../utils.js';
import { state } from '../state.js';
import { openAssetForm, openAssetDetail, openQuickUpdate, openCategoryForm } from '../forms.js';

export const title = 'Vermögen';
export const fab = { icon: 'plus', label: 'Position', onClick: () => openAssetForm() };

let showArchived = false;

function positionRow(a, cat, today) {
  const liability = cat.kind === 'liability';
  const gain = !liability && a.invested_cents !== null && a.invested_cents !== undefined ? a.value_cents - a.invested_cents : null;
  const age = daysBetween(a.value_date, today);
  const sub = [
    a.institution,
    a.quantity ? `${formatNumber(a.quantity)} Stk.` : '',
    a.monthly_cents ? `${liability ? 'Rate' : 'Sparplan'} ${eur0(a.monthly_cents)}/M.` : ''
  ].filter(Boolean);
  return html`<li class="row pos-row" data-asset="${a.id}" role="button" tabindex="0">
    <div class="row-main">
      <div class="row-title">${a.name}</div>
      <div class="row-sub">${a.archived ? 'aufgelöst · ' : ''}${sub.join(' · ')}${sub.length ? ' · ' : ''}<span class="${age > 45 && !a.archived ? 'stale' : ''}">${ageLabel(a.value_date, today)}</span></div>
    </div>
    <div class="row-end">
      <div class="amt ${liability ? 'neg' : ''}">${liability && a.value_cents ? '−' : ''}${eur0(a.value_cents)}</div>
      ${gain !== null ? html`<div class="gain amt ${gain >= 0 ? 'pos' : 'neg'}">${eurSigned(gain)}${a.invested_cents ? ` · ${pct(gain / a.invested_cents)}` : ''}</div>` : ''}
    </div>
  </li>`;
}

export function render(el) {
  const { data, summary } = state;
  const archivedCount = data.assets.filter((a) => a.archived).length;
  const hasPositions = data.assets.some((a) => !a.archived);
  if (!state.categoriesInitialized) {
    // Beim ersten Öffnen alle Kategorien mit Positionen aufklappen
    summary.groups.filter((g) => g.positions.length).forEach((g) => state.openCategories.add(g.category.id));
    state.categoriesInitialized = true;
  }

  el.innerHTML = html`
    <div class="card assets-head">
      <div>
        <div class="kpi-label">Gesamtvermögen</div>
        <div class="kpi-value amt">${eur0(summary.net)}</div>
      </div>
      ${hasPositions ? html`<button type="button" class="btn btn-small" data-quick>${icon('refresh-cw')} Werte aktualisieren</button>` : ''}
    </div>
    <div class="cat-toolbar">
      <span class="muted small">${summary.groups.length} Kategorien</span>
      <button type="button" class="link-btn" data-fold-all>${icon(state.openCategories.size ? 'chevron-up' : 'chevron-down')} ${state.openCategories.size ? 'Alle zuklappen' : 'Alle aufklappen'}</button>
    </div>

    ${summary.groups.map((g) => {
      const c = g.category;
      const open = state.openCategories.has(c.id);
      const archived = showArchived ? g.archived : [];
      const gain = g.invested ? g.investedCovered - g.invested : null;
      return html`<section class="card cat-card ${open ? 'open' : ''}" data-cat="${c.id}">
        <button type="button" class="cat-head" data-toggle aria-expanded="${open}">
          <span class="emoji-badge" style="background:${safeColor(c.color)}22">${c.icon}</span>
          <div class="row-main">
            <div class="row-title">${c.name}</div>
            <div class="row-sub">${g.positions.length} ${g.positions.length === 1 ? 'Position' : 'Positionen'}${g.total ? ` · ${pct(g.share)}` : ''}${g.monthly ? html` · ${amt(`${eur0(g.monthly)}/M.`)}` : ''}</div>
          </div>
          <div class="row-end">
            <div class="amt ${c.kind === 'liability' && g.total ? 'neg' : ''}" style="font-weight:800">${c.kind === 'liability' && g.total ? '−' : ''}${eur0(g.total)}</div>
            ${gain !== null ? html`<div class="gain amt small ${gain >= 0 ? 'pos' : 'neg'}">${eurSigned(gain)}</div>` : ''}
          </div>
          ${icon('chevron-right', 'chev')}
        </button>
        <div class="cat-share"><span style="width:${(g.share * 100).toFixed(1)}%;background:${safeColor(c.color)}"></span></div>
        <div class="cat-body">
          <ul class="list">${g.positions.map((a) => positionRow(a, c, data.today))}${archived.map((a) => positionRow(a, c, data.today))}</ul>
          ${!g.positions.length && !archived.length ? html`<p class="muted small" style="padding:12px 0 4px">Noch keine Position in dieser Kategorie.</p>` : ''}
          <div class="cat-actions">
            <button type="button" class="btn btn-small btn-primary" data-add>${icon('plus')} Position</button>
            <button type="button" class="btn btn-small" data-edit-cat>${icon('pencil')} Kategorie</button>
          </div>
        </div>
      </section>`;
    })}

    <div class="cat-actions" style="justify-content:center;margin-top:16px">
      <button type="button" class="btn btn-small btn-ghost" data-new-cat>${icon('plus')} Neue Kategorie</button>
      ${archivedCount ? html`<button type="button" class="btn btn-small btn-ghost" data-archived>${icon('archive')} ${showArchived ? 'Aufgelöste ausblenden' : `Aufgelöste anzeigen (${archivedCount})`}</button>` : ''}
    </div>`;

  el.querySelector('[data-quick]')?.addEventListener('click', openQuickUpdate);
  el.querySelector('[data-fold-all]').addEventListener('click', () => {
    if (state.openCategories.size) state.openCategories.clear();
    else summary.groups.forEach((g) => state.openCategories.add(g.category.id));
    render(el);
  });
  el.querySelector('[data-new-cat]').addEventListener('click', () => openCategoryForm());
  el.querySelector('[data-archived]')?.addEventListener('click', () => {
    showArchived = !showArchived;
    render(el);
  });
  el.querySelectorAll('[data-cat]').forEach((card) => {
    const id = Number(card.dataset.cat);
    card.querySelector('[data-toggle]').addEventListener('click', () => {
      const open = !card.classList.contains('open');
      card.classList.toggle('open', open);
      card.querySelector('[data-toggle]').setAttribute('aria-expanded', open);
      if (open) state.openCategories.add(id);
      else state.openCategories.delete(id);
      const all = el.querySelector('[data-fold-all]');
      all.innerHTML = String(html`${icon(state.openCategories.size ? 'chevron-up' : 'chevron-down')} ${state.openCategories.size ? 'Alle zuklappen' : 'Alle aufklappen'}`);
    });
    card.querySelector('[data-add]').addEventListener('click', () => openAssetForm({ categoryId: id }));
    card.querySelector('[data-edit-cat]').addEventListener('click', () => openCategoryForm(data.categories.find((c) => c.id === id)));
  });
  el.querySelectorAll('[data-asset]').forEach((row) => {
    const openIt = () => openAssetDetail(Number(row.dataset.asset));
    row.addEventListener('click', openIt);
    row.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), openIt()));
  });
}
