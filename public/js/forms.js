// Formulare als Bottom-Sheets: Position, Detailansicht, neuer Stand, Sammel-Update, Kategorie, Ziel.

import { $, $$, html, icon, eur, eur0, eurSigned, pct, bpLabel, centsToInput, bpToInput, parseNumber, roundHalf, formatDate, formatNumber, safeColor, amt, ageLabel } from './utils.js';
import { get, post, patch, del } from './api.js';
import { state, categoryById, assetById, isLiability, refreshAll } from './state.js';
import { openSheet, confirmAction, toast, attempt, wirePressGroup } from './ui.js';
import { returnOf } from './finance.js';
import { sparkline } from './charts.js';

export const CATEGORY_EMOJIS = ['📈', '🏢', '🏦', '🔒', '💶', '🪙', '🧓', '🥇', '🏠', '💳', '🌱', '🏛️', '💼', '🛡️', '🚗', '🎨', '⌚', '🧾', '📊', '💰', '🏗️', '🎓', '🤝', '💎'];
export const GOAL_EMOJIS = ['🎯', '🛟', '🏡', '🚗', '✈️', '🎓', '💍', '👶', '🏖️', '⛵', '🧓', '💎', '🚀', '🏝️', '🛠️', '🎉'];
export const COLORS = ['#3b6fe0', '#7c5ce0', '#14a38b', '#0e8fb3', '#7a8699', '#e8930c', '#c2559d', '#c9a227', '#d0603a', '#d23f4d', '#3f9d3f', '#5b6cff', '#1d9bd1', '#a35bd6', '#8a6a4f', '#e05f8c'];

const emojiPicker = (name, list, current) =>
  html`<div class="emoji-grid" data-picker="${name}">${list.map((e) => html`<button type="button" data-value="${e}" aria-pressed="${e === current}">${e}</button>`)}</div>`;
const colorPicker = (current) =>
  html`<div class="color-grid" data-picker="color">${COLORS.map((c) => html`<button type="button" data-value="${c}" aria-pressed="${c === current}" style="background:${c}" aria-label="Farbe ${c}"></button>`)}</div>`;
const picked = (form, name) => $(`[data-picker="${name}"] [aria-pressed="true"]`, form)?.dataset.value;
const wirePickers = (form) => $$('[data-picker]', form).forEach((g) => wirePressGroup(g, 'button'));

/** Euro-Text prüfen (für sofortige Rückmeldung im Formular). */
function requireAmount(text, label, { allowEmpty = false } = {}) {
  if (allowEmpty && !String(text).trim()) return '';
  const n = parseNumber(text);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${label}: bitte einen gültigen Betrag eingeben.`);
  return text;
}

// ---------- Position anlegen / bearbeiten ----------

export function openAssetForm({ asset = null, categoryId = null } = {}) {
  const cats = state.data.categories;
  if (!cats.length) return toast('Lege zuerst unter „Mehr → Kategorien“ eine Kategorie an.', { type: 'error' });
  let catId = asset?.category_id ?? categoryId ?? cats[0].id;
  let mode = asset?.quantity ? 'units' : 'amount';
  const price = asset?.quantity ? asset.value_cents / 100 / asset.quantity : null;

  const body = html`
    <div class="field"><span>Kategorie</span>
      <div class="chip-row" data-picker="category">${cats.map((c) => html`<button type="button" class="chip" data-value="${c.id}" aria-pressed="${c.id === catId}">${c.icon} ${c.name}</button>`)}</div>
    </div>
    <label class="field"><span>Name</span><input name="name" maxlength="60" required value="${asset?.name ?? ''}" placeholder="z. B. MSCI World ETF"></label>
    <label class="field"><span>Bank / Depot</span><input name="institution" maxlength="60" value="${asset?.institution ?? ''}" placeholder="optional"></label>
    <div class="field">
      <span data-label="value">Aktueller Wert</span>
      <div class="segmented" data-mode>
        <button type="button" data-value="amount" aria-pressed="${mode === 'amount'}">Betrag</button>
        <button type="button" data-value="units" aria-pressed="${mode === 'units'}">Stück × Kurs</button>
      </div>
    </div>
    <div data-show="amount">
      <label class="field input-suffix" data-suffix="€"><input name="value" inputmode="decimal" value="${asset ? centsToInput(asset.value_cents) : ''}" placeholder="0"></label>
    </div>
    <div data-show="units" class="field-row">
      <label class="field"><span>Stück</span><input name="quantity" inputmode="decimal" value="${asset?.quantity ? formatNumber(asset.quantity) : ''}" placeholder="z. B. 12,5"></label>
      <label class="field input-suffix" data-suffix="€"><span>Kurs</span><input name="price" inputmode="decimal" value="${price !== null ? formatNumber(Math.round(price * 10000) / 10000) : ''}" placeholder="pro Stück"></label>
    </div>
    <p class="field-help" data-units-total></p>
    <div class="field-row">
      <label class="field input-suffix" data-suffix="€"><span data-label="monthly">Sparplan / Monat</span><input name="monthly" inputmode="decimal" value="${centsToInput(asset?.monthly_cents, { emptyIfZero: true })}" placeholder="0"></label>
      <label class="field input-suffix" data-suffix="%"><span data-label="return">Rendite p. a.</span><input name="return" inputmode="decimal" value="${bpToInput(asset?.return_bp)}"></label>
    </div>
    <label class="field input-suffix" data-suffix="€" data-only="asset"><span>Eingezahlt (optional)</span><input name="invested" inputmode="decimal" value="${centsToInput(asset?.invested_cents)}" placeholder="für Gewinn/Verlust"></label>
    <label class="field"><span>Notiz</span><textarea name="note" maxlength="500" placeholder="optional, z. B. ISIN oder Konditionen">${asset?.note ?? ''}</textarea></label>`;

  openSheet({
    title: asset ? 'Position bearbeiten' : 'Neue Position',
    body,
    submitLabel: asset ? 'Speichern' : 'Hinzufügen',
    setup(form) {
      const dirty = new Set();
      $$('input, textarea', form).forEach((i) => i.addEventListener('input', () => dirty.add(i.name)));
      form._dirty = dirty;
      const update = () => {
        const cat = categoryById(catId);
        const liability = cat?.kind === 'liability';
        $('[data-label="monthly"]', form).textContent = liability ? 'Rate / Monat' : 'Sparplan / Monat';
        $('[data-label="return"]', form).textContent = liability ? 'Zinssatz p. a.' : 'Rendite p. a.';
        $('[data-label="value"]', form).textContent = liability ? 'Restschuld' : 'Aktueller Wert';
        form.elements.return.placeholder = `wie Kategorie (${bpLabel(cat?.return_bp)})`;
        $$('[data-only="asset"]', form).forEach((el) => (el.hidden = liability));
        $$('[data-show]', form).forEach((el) => (el.hidden = el.dataset.show !== mode));
        const q = parseNumber(form.elements.quantity.value);
        const p = parseNumber(form.elements.price.value);
        $('[data-units-total]', form).textContent = mode === 'units' && q > 0 && p >= 0 ? `= ${eur(roundHalf(q * p * 100))}` : '';
      };
      wirePressGroup(form, '[data-picker="category"] .chip', (btn) => {
        catId = Number(btn.dataset.value);
        update();
      });
      wirePressGroup(form, '[data-mode] button', (btn) => {
        mode = btn.dataset.value;
        dirty.add('mode');
        update();
      });
      form.elements.quantity.addEventListener('input', update);
      form.elements.price.addEventListener('input', update);
      update();
    },
    async onSubmit(form) {
      const f = form.elements;
      const liability = categoryById(catId)?.kind === 'liability';
      const payload = {
        category_id: catId,
        name: f.name.value,
        institution: f.institution.value,
        monthly: requireAmount(f.monthly.value, liability ? 'Rate' : 'Sparplan', { allowEmpty: true }),
        return: f.return.value.trim(),
        invested: liability ? '' : requireAmount(f.invested.value, 'Eingezahlt', { allowEmpty: true }),
        note: f.note.value
      };
      if (payload.return && !Number.isFinite(parseNumber(payload.return))) throw new Error('Die Rendite ist keine gültige Zahl.');
      const dirty = form._dirty;
      const valueTouched = !asset || ['value', 'quantity', 'price', 'mode'].some((k) => dirty.has(k));
      if (valueTouched) {
        if (mode === 'units') {
          if (!(parseNumber(f.quantity.value) > 0)) throw new Error('Bitte gib die Stückzahl an.');
          payload.quantity = f.quantity.value;
          payload.price = requireAmount(f.price.value, 'Kurs');
        } else {
          payload.value = requireAmount(f.value.value, liability ? 'Restschuld' : 'Wert');
          payload.quantity = '';
        }
      }
      if (asset) await patch(`/api/assets/${asset.id}`, payload);
      else await post('/api/assets', payload);
      state.openCategories.add(catId);
      toast(asset ? 'Gespeichert' : 'Position hinzugefügt');
      await refreshAll();
    }
  });
}

// ---------- Detailansicht einer Position ----------

export async function openAssetDetail(id) {
  const asset = assetById(id);
  if (!asset) return;
  const cat = categoryById(asset.category_id);
  const liability = cat.kind === 'liability';
  let values = [];
  try {
    values = await get(`/api/assets/${id}/values`);
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
  const gain = !liability && asset.invested_cents !== null ? asset.value_cents - asset.invested_cents : null;
  const rate = returnOf(asset, cat);

  const body = html`
    <div class="row" style="border:0;padding-top:0">
      <span class="emoji-badge" style="background:${safeColor(cat.color)}22">${cat.icon}</span>
      <div class="row-main"><div class="row-sub">${cat.name}${asset.institution ? ` · ${asset.institution}` : ''}${asset.archived ? ' · aufgelöst' : ''}</div></div>
    </div>
    <div class="detail-value">${amt(eur(asset.value_cents))}</div>
    <p class="muted small">Stand ${formatDate(asset.value_date)} (${ageLabel(asset.value_date, state.data.today)})${asset.quantity ? ` · ${formatNumber(asset.quantity)} Stück à ${eur(asset.value_cents / asset.quantity)}` : ''}</p>
    ${gain !== null ? html`<p style="margin-top:6px"><span class="pill ${gain >= 0 ? 'good' : 'bad'}">${icon(gain >= 0 ? 'arrow-up-right' : 'arrow-down-right')} ${amt(eurSigned(gain))}${asset.invested_cents ? ` (${pct(gain / asset.invested_cents)})` : ''}</span> <span class="muted small">bei ${amt(eur0(asset.invested_cents))} eingezahlt</span></p>` : ''}
    ${values.length > 1 ? html`<div style="margin:14px 0 4px">${sparkline(values.map((v) => v.value_cents).reverse(), { color: liability ? 'var(--bad)' : 'var(--accent)' })}</div>` : ''}
    <div class="split">
      <div><div class="kpi-label">${liability ? 'Rate' : 'Sparplan'}</div><div class="kpi-value">${amt(asset.monthly_cents ? `${eur0(asset.monthly_cents)}/M.` : '–')}</div></div>
      <div><div class="kpi-label">${liability ? 'Zins' : 'Rendite'}</div><div class="kpi-value">${bpLabel(rate)}</div><div class="kpi-sub">${asset.return_bp === null ? 'wie Kategorie' : 'eigene Annahme'}</div></div>
    </div>
    ${asset.note ? html`<p class="small" style="white-space:pre-wrap;margin-bottom:10px">${asset.note}</p>` : ''}
    <div class="card-title" style="margin:16px 0 4px"><h2>Verlauf</h2><span class="muted small">${values.length} Einträge</span></div>
    <ul class="list">${values.slice(0, 12).map(
      (v) => html`<li class="row"><div class="row-main"><div class="row-title">${formatDate(v.date)}</div>${v.quantity ? html`<div class="row-sub">${formatNumber(v.quantity)} Stück</div>` : ''}</div>
        <div class="row-end">${amt(eur(v.value_cents))}</div>
        ${values.length > 1 ? html`<button type="button" class="icon-btn small flat" data-del-value="${v.date}" aria-label="Eintrag vom ${formatDate(v.date)} löschen">${icon('x')}</button>` : ''}</li>`
    )}</ul>
    ${values.length > 12 ? html`<p class="muted small">… und ${values.length - 12} ältere Einträge (im CSV-Export enthalten)</p>` : ''}
    <div class="detail-actions">
      <button type="button" class="btn btn-primary" data-act="value">${icon('refresh-cw')} Neuer Stand</button>
      <button type="button" class="btn" data-act="edit">${icon('pencil')} Bearbeiten</button>
      <button type="button" class="btn" data-act="archive">${icon(asset.archived ? 'archive-restore' : 'archive')} ${asset.archived ? 'Reaktivieren' : liability ? 'Abbezahlt' : 'Auflösen'}</button>
      <button type="button" class="btn btn-danger" data-act="delete">${icon('trash-2')} Löschen</button>
    </div>`;

  openSheet({
    title: asset.name,
    body,
    setup(form, close) {
      $('[data-act="value"]', form).addEventListener('click', () => openValueForm(asset));
      $('[data-act="edit"]', form).addEventListener('click', () => openAssetForm({ asset }));
      $('[data-act="archive"]', form).addEventListener('click', async () => {
        if (!asset.archived) {
          const ok = await confirmAction(
            liability
              ? 'Die Restschuld wird ab heute mit 0 € geführt und die Position ausgeblendet. Der Verlauf bleibt erhalten.'
              : 'Die Position wird ab heute mit 0 € geführt (z. B. verkauft oder Konto aufgelöst) und ausgeblendet. Der Verlauf bleibt erhalten.',
            { title: liability ? 'Als abbezahlt markieren?' : 'Position auflösen?', ok: liability ? 'Abbezahlt' : 'Auflösen', danger: false }
          );
          if (!ok) return;
        }
        if (await attempt(() => post(`/api/assets/${asset.id}/${asset.archived ? 'unarchive' : 'archive'}`), asset.archived ? 'Wieder aktiv – trag gleich den aktuellen Wert ein.' : 'Erledigt')) {
          close();
          await refreshAll();
        }
      });
      $('[data-act="delete"]', form).addEventListener('click', async () => {
        const ok = await confirmAction(`„${asset.name}“ und der komplette Verlauf werden gelöscht. Wenn du verkauft hast, ist „Auflösen“ meist besser – dann bleibt dein Vermögensverlauf korrekt.`, { title: 'Position löschen?', ok: 'Löschen' });
        if (ok && (await attempt(() => del(`/api/assets/${asset.id}`), 'Gelöscht'))) {
          close();
          await refreshAll();
        }
      });
      $$('[data-del-value]', form).forEach((btn) =>
        btn.addEventListener('click', async () => {
          const date = btn.dataset.delValue;
          if (!(await confirmAction(`Eintrag vom ${formatDate(date)} löschen?`, { ok: 'Löschen' }))) return;
          if (await attempt(() => del(`/api/assets/${asset.id}/values/${date}`), 'Eintrag gelöscht')) {
            await refreshAll();
            openAssetDetail(asset.id);
          }
        })
      );
    }
  });
}

// ---------- Neuer Stand für eine Position ----------

export function openValueForm(asset) {
  const liability = isLiability(asset);
  const units = Boolean(asset.quantity);
  openSheet({
    title: 'Neuer Stand',
    body: html`
      <p class="muted" style="margin-bottom:12px">${asset.name} · zuletzt ${amt(eur(asset.value_cents))} am ${formatDate(asset.value_date)}</p>
      ${units
        ? html`<div class="field-row">
            <label class="field input-suffix" data-suffix="€"><span>Kurs pro Stück</span><input name="price" inputmode="decimal" required placeholder="${formatNumber(Math.round((asset.value_cents / 100 / asset.quantity) * 10000) / 10000)}"></label>
            <label class="field"><span>Stück</span><input name="quantity" inputmode="decimal" value="${formatNumber(asset.quantity)}"></label>
          </div>`
        : html`<label class="field input-suffix" data-suffix="€"><span>${liability ? 'Restschuld' : 'Wert'}</span><input name="value" inputmode="decimal" required placeholder="${centsToInput(asset.value_cents)}"></label>`}
      <label class="field"><span>Stand vom</span><input name="date" type="date" value="${state.data.today}" max="${state.data.today}"></label>
      <p class="field-help">Ältere Stände kannst du nachtragen – sie erscheinen dann im Verlauf.</p>`,
    async onSubmit(form) {
      const f = form.elements;
      const payload = { date: f.date.value };
      if (units) {
        payload.price = requireAmount(f.price.value, 'Kurs');
        payload.quantity = f.quantity.value;
      } else payload.value = requireAmount(f.value.value, liability ? 'Restschuld' : 'Wert');
      await post(`/api/assets/${asset.id}/values`, payload);
      toast('Stand gespeichert');
      await refreshAll();
    }
  });
}

// ---------- Alle Werte auf einmal aktualisieren ----------

export function openQuickUpdate() {
  const groups = state.summary.groups.filter((g) => g.positions.length);
  if (!groups.length) return toast('Noch keine Positionen vorhanden.');
  openSheet({
    title: 'Werte aktualisieren',
    submitLabel: 'Alle speichern',
    body: html`
      <p class="muted" style="margin-bottom:6px">Trag die neuen Stände ein – leere Felder bleiben unverändert. Ideal einmal im Monat.</p>
      <label class="field"><span>Stand vom</span><input name="date" type="date" value="${state.data.today}" max="${state.data.today}"></label>
      ${groups.map(
        (g) => html`<div class="field-label" style="margin-top:20px">${g.category.icon} ${g.category.name}</div>
          ${g.positions.map(
            (a) => html`<label class="field input-suffix" data-suffix="${a.quantity ? '€/Stk.' : '€'}" style="margin-top:8px">
              <span style="font-weight:600;color:var(--ink)">${a.name} <span class="muted">· ${a.quantity ? `${formatNumber(a.quantity)} Stk., ` : ''}zuletzt ${eur0(a.value_cents)}</span></span>
              <input data-asset="${a.id}" data-units="${a.quantity ? '1' : ''}" inputmode="decimal" placeholder="${a.quantity ? formatNumber(Math.round((a.value_cents / 100 / a.quantity) * 100) / 100) : centsToInput(a.value_cents)}" style="${a.quantity ? 'padding-right:70px' : ''}">
            </label>`
          )}`
      )}`,
    async onSubmit(form) {
      const items = [];
      for (const input of $$('[data-asset]', form)) {
        const text = input.value.trim();
        if (!text) continue;
        requireAmount(text, 'Wert');
        items.push({ id: Number(input.dataset.asset), [input.dataset.units ? 'price' : 'value']: text });
      }
      if (!items.length) throw new Error('Du hast noch keinen neuen Wert eingetragen.');
      const r = await post('/api/assets/values', { date: form.elements.date.value, items });
      toast(`${r.saved} ${r.saved === 1 ? 'Wert' : 'Werte'} aktualisiert`);
      await refreshAll();
    }
  });
}

// ---------- Kategorie ----------

export function openCategoryForm(category = null) {
  let kind = category?.kind ?? 'asset';
  const others = state.data.categories.filter((c) => c.id !== category?.id);
  const count = category ? state.data.assets.filter((a) => a.category_id === category.id).length : 0;
  openSheet({
    title: category ? 'Kategorie bearbeiten' : 'Neue Kategorie',
    body: html`
      <label class="field"><span>Name</span><input name="name" maxlength="40" required value="${category?.name ?? ''}" placeholder="z. B. P2P-Kredite"></label>
      <div class="field"><span>Art</span>
        <div class="segmented" data-kind>
          <button type="button" data-value="asset" aria-pressed="${kind === 'asset'}">Vermögen</button>
          <button type="button" data-value="liability" aria-pressed="${kind === 'liability'}">Schulden</button>
        </div>
      </div>
      <label class="field input-suffix" data-suffix="%"><span data-label="return">${kind === 'liability' ? 'Zinssatz p. a.' : 'Erwartete Rendite p. a.'}</span><input name="return" inputmode="decimal" value="${bpToInput(category?.return_bp ?? 0)}"></label>
      <p class="field-help">Gilt für alle Positionen der Kategorie, die keine eigene Annahme haben. Für die Prognose – keine Garantie.</p>
      <div class="field"><span>Symbol</span>${emojiPicker('icon', CATEGORY_EMOJIS, category?.icon ?? '💰')}</div>
      <div class="field"><span>Farbe</span>${colorPicker(category?.color ?? COLORS[0])}</div>
      ${category && count
        ? html`<label class="field"><span>Beim Löschen verschieben nach</span><select name="move_to">${others.map((c) => html`<option value="${c.id}">${c.icon} ${c.name}</option>`)}</select></label>`
        : ''}`,
    extraActions: category ? html`<button type="button" class="btn btn-danger" data-delete>${icon('trash-2')}</button>` : '',
    setup(form, close) {
      wirePickers(form);
      wirePressGroup(form, '[data-kind] button', (btn) => {
        kind = btn.dataset.value;
        $('[data-label="return"]', form).textContent = kind === 'liability' ? 'Zinssatz p. a.' : 'Erwartete Rendite p. a.';
      });
      $('[data-delete]', form)?.addEventListener('click', async () => {
        if (count && !others.length) return toast('Es gibt keine andere Kategorie zum Verschieben.', { type: 'error' });
        const target = count ? others.find((c) => c.id === Number(form.elements.move_to.value)) : null;
        const text = count ? `Die ${count} Position(en) werden nach „${target.name}“ verschoben.` : 'Die Kategorie ist leer und wird gelöscht.';
        if (!(await confirmAction(text, { title: `„${category.name}“ löschen?`, ok: 'Löschen' }))) return;
        if (await attempt(() => del(`/api/categories/${category.id}${target ? `?move_to=${target.id}` : ''}`), 'Kategorie gelöscht')) {
          close();
          await refreshAll();
        }
      });
    },
    async onSubmit(form) {
      const payload = { name: form.elements.name.value, kind, return: form.elements.return.value || '0', icon: picked(form, 'icon'), color: picked(form, 'color') };
      if (category) await patch(`/api/categories/${category.id}`, payload);
      else {
        const created = await post('/api/categories', payload);
        state.openCategories.add(created.id);
      }
      toast('Gespeichert');
      await refreshAll();
    }
  });
}

// ---------- Ziel ----------

export function openGoalForm(goal = null) {
  openSheet({
    title: goal ? 'Ziel bearbeiten' : 'Neues Sparziel',
    body: html`
      <label class="field"><span>Name</span><input name="name" maxlength="60" required value="${goal?.name ?? ''}" placeholder="z. B. Eigenkapital fürs Haus"></label>
      <div class="field-row">
        <label class="field input-suffix" data-suffix="€"><span>Zielbetrag</span><input name="target" inputmode="decimal" required value="${goal ? centsToInput(goal.target_cents) : ''}" placeholder="50.000"></label>
        <label class="field"><span>Bis (optional)</span><input name="target_date" type="date" value="${goal?.target_date ?? ''}" min="${state.data.today}"></label>
      </div>
      <p class="field-help">Gemessen wird am Gesamtvermögen (Vermögen minus Schulden). Mit Datum siehst du, wie viel du dafür monatlich sparen müsstest.</p>
      <div class="field"><span>Symbol</span>${emojiPicker('icon', GOAL_EMOJIS, goal?.icon ?? '🎯')}</div>`,
    extraActions: goal ? html`<button type="button" class="btn btn-danger" data-delete>${icon('trash-2')}</button>` : '',
    setup(form, close) {
      wirePickers(form);
      $('[data-delete]', form)?.addEventListener('click', async () => {
        if (!(await confirmAction(`Ziel „${goal.name}“ löschen?`, { ok: 'Löschen' }))) return;
        if (await attempt(() => del(`/api/goals/${goal.id}`), 'Ziel gelöscht')) {
          close();
          await refreshAll();
        }
      });
    },
    async onSubmit(form) {
      const payload = { name: form.elements.name.value, target: requireAmount(form.elements.target.value, 'Zielbetrag'), target_date: form.elements.target_date.value, icon: picked(form, 'icon') };
      if (goal) await patch(`/api/goals/${goal.id}`, payload);
      else await post('/api/goals', payload);
      toast('Ziel gespeichert');
      await refreshAll();
    }
  });
}
