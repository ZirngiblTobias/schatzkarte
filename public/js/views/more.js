// Bereich "Mehr": Kategorien, Annahmen, Darstellung, Daten (Backup/CSV), Passwort, Abmelden.

import { $, $$, html, icon, bpLabel, bpToInput, parseNumber, safeColor } from '../utils.js';
import { post, patch } from '../api.js';
import { state, refreshAll } from '../state.js';
import { attempt, confirmAction, openSheet, toast } from '../ui.js';
import { openCategoryForm } from '../forms.js';

export const title = 'Mehr';
export const fab = null;

const THEME_KEY = 'schatzkarte-theme';
const themeChoice = () => {
  try {
    return localStorage.getItem(THEME_KEY) || 'system';
  } catch {
    return 'system';
  }
};
export function applyTheme(choice) {
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {
    /* privater Modus */
  }
  const dark = choice === 'dark' || (choice === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

function openAssumptions() {
  const s = state.data.settings;
  openSheet({
    title: 'Annahmen',
    body: html`
      <label class="field input-suffix" data-suffix="%"><span>Inflation pro Jahr</span><input name="inflation_bp" inputmode="decimal" value="${bpToInput(s.inflation_bp)}"></label>
      <p class="field-help">Für „in heutiger Kaufkraft“ in der Prognose.</p>
      <label class="field input-suffix" data-suffix="%"><span>Jährliche Erhöhung der Sparraten</span><input name="dynamics_bp" inputmode="decimal" value="${bpToInput(s.dynamics_bp)}"></label>
      <label class="field input-suffix" data-suffix="%"><span>Entnahmerate für die Freiheitszahl</span><input name="withdrawal_bp" inputmode="decimal" value="${bpToInput(s.withdrawal_bp)}"></label>
      <p class="field-help">Die bekannte „4-%-Regel“: Pro Jahr 4 % des Vermögens entnehmen. Vorsichtiger sind 3–3,5 %.</p>
      <label class="field"><span>Standard-Zeitraum der Prognose</span>
        <select name="horizon_years">${[5, 10, 15, 20, 25, 30, 40, 50].map((y) => html`<option value="${y}" ${y === s.horizon_years ? 'selected' : ''}>${y} Jahre</option>`)}</select></label>
      <p class="field-help">Die erwarteten Renditen stellst du je Kategorie ein (Mehr → Kategorien) oder pro Position.</p>`,
    async onSubmit(form) {
      const f = form.elements;
      for (const name of ['inflation_bp', 'dynamics_bp', 'withdrawal_bp']) {
        if (!Number.isFinite(parseNumber(f[name].value))) throw new Error('Bitte gültige Prozentwerte eingeben.');
      }
      await patch('/api/settings', {
        inflation_bp: f.inflation_bp.value,
        dynamics_bp: f.dynamics_bp.value,
        withdrawal_bp: f.withdrawal_bp.value,
        horizon_years: Number(f.horizon_years.value)
      });
      state.forecast = null;
      toast('Gespeichert');
      await refreshAll();
    }
  });
}

function openPassword() {
  openSheet({
    title: 'Passwort ändern',
    body: html`
      <label class="field"><span>Aktuelles Passwort</span><input name="current" type="password" autocomplete="current-password" required></label>
      <label class="field"><span>Neues Passwort</span><input name="next" type="password" autocomplete="new-password" minlength="8" required></label>
      <label class="field"><span>Neues Passwort wiederholen</span><input name="again" type="password" autocomplete="new-password" required></label>
      <p class="field-help">Alle anderen Geräte werden danach abgemeldet.</p>`,
    async onSubmit(form) {
      const f = form.elements;
      if (f.next.value !== f.again.value) throw new Error('Die neuen Passwörter stimmen nicht überein.');
      await post('/api/auth/password', { current: f.current.value, next: f.next.value });
      toast('Passwort geändert');
    }
  });
}

async function restoreFrom(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return toast('Die Datei ist kein gültiges Backup.', { type: 'error' });
  }
  const ok = await confirmAction('Alle aktuellen Daten werden durch das Backup ersetzt. Dein Passwort bleibt gleich.', { title: 'Backup einspielen?', ok: 'Einspielen' });
  if (ok && (await attempt(() => post('/api/restore', data), 'Backup eingespielt'))) {
    state.forecast = null;
    await refreshAll();
  }
}

export function render(el, { logout }) {
  const { data } = state;
  const theme = themeChoice();
  el.innerHTML = html`
    <div class="section-head" style="margin-top:4px"><h2>Kategorien</h2><button type="button" class="link-btn" data-new-cat>${icon('plus')} Neu</button></div>
    <div class="card">
      <ul class="list">${data.categories.map(
        (c, i) => html`<li class="row">
          <span class="emoji-badge" style="background:${safeColor(c.color)}22">${c.icon}</span>
          <button type="button" class="row-main" data-cat="${c.id}" style="border:0;background:none;padding:0;text-align:left">
            <div class="row-title">${c.name}</div>
            <div class="row-sub">${c.kind === 'liability' ? `Schulden · ${bpLabel(c.return_bp)} Zins` : `${bpLabel(c.return_bp)} Rendite p. a.`}</div>
          </button>
          <button type="button" class="icon-btn small flat" data-move="${c.id}" data-dir="-1" aria-label="${c.name} nach oben" ${i === 0 ? 'disabled' : ''}>${icon('arrow-up')}</button>
          <button type="button" class="icon-btn small flat" data-move="${c.id}" data-dir="1" aria-label="${c.name} nach unten" ${i === data.categories.length - 1 ? 'disabled' : ''}>${icon('arrow-down')}</button>
        </li>`
      )}</ul>
    </div>

    <div class="section-head section"><h2>Einstellungen</h2></div>
    <div class="card menu">
      <ul class="list">
        <li class="row" data-open="assumptions" role="button" tabindex="0">${icon('gauge', 'lead')}<div class="row-main"><div class="row-title">Annahmen</div><div class="row-sub">Inflation ${bpLabel(data.settings.inflation_bp)} · Entnahme ${bpLabel(data.settings.withdrawal_bp)} · ${data.settings.horizon_years} Jahre</div></div>${icon('chevron-right', 'chev')}</li>
        <li class="row" style="cursor:default">${icon('moon', 'lead')}<div class="row-main"><div class="row-title">Design</div></div>
          <div class="segmented" data-theme-pick style="min-width:200px">
            <button type="button" data-value="light" aria-pressed="${theme === 'light'}">Hell</button>
            <button type="button" data-value="dark" aria-pressed="${theme === 'dark'}">Dunkel</button>
            <button type="button" data-value="system" aria-pressed="${theme === 'system'}">Auto</button>
          </div></li>
      </ul>
    </div>

    <div class="section-head section"><h2>Deine Daten</h2></div>
    <div class="card menu">
      <ul class="list">
        <li><a class="row" id="backupBtn" href="/api/backup" download style="color:inherit;text-decoration:none">${icon('download', 'lead')}<div class="row-main"><div class="row-title">Backup herunterladen</div><div class="row-sub">Alle Daten als JSON-Datei</div></div></a></li>
        <li class="row" id="restoreBtn" role="button" tabindex="0">${icon('upload', 'lead')}<div class="row-main"><div class="row-title">Backup einspielen</div><div class="row-sub">Ersetzt alle aktuellen Daten</div></div></li>
        <li><a class="row" id="csvPositions" href="/api/export/positions.csv" download style="color:inherit;text-decoration:none">${icon('file-spreadsheet', 'lead')}<div class="row-main"><div class="row-title">Positionen als CSV</div><div class="row-sub">Für Excel, Numbers oder die Steuer</div></div></a></li>
        <li><a class="row" id="csvHistory" href="/api/export/history.csv" download style="color:inherit;text-decoration:none">${icon('history', 'lead')}<div class="row-main"><div class="row-title">Wertverlauf als CSV</div><div class="row-sub">Jeder gespeicherte Stand</div></div></a></li>
      </ul>
      <input type="file" accept="application/json,.json" data-restore-file hidden>
    </div>

    <div class="section-head section"><h2>Sicherheit</h2></div>
    <div class="card menu">
      <ul class="list">
        <li class="row" data-open="password" role="button" tabindex="0">${icon('key-round', 'lead')}<div class="row-main"><div class="row-title">Passwort ändern</div></div>${icon('chevron-right', 'chev')}</li>
        <li class="row" data-open="logout" role="button" tabindex="0">${icon('log-out', 'lead')}<div class="row-main"><div class="row-title">Abmelden</div></div></li>
      </ul>
    </div>

    <div class="privacy-note">${icon('shield-check')}<span>Deine Daten liegen ausschließlich auf deinem eigenen Server. Keine Cloud, kein Tracking, keine Kursdienste von Dritten.</span></div>
    <p class="about">Schatzkarte · Open Source (MIT)<br>Prognosen sind Rechenbeispiele, keine Anlageberatung.</p>`;

  $('[data-new-cat]', el).addEventListener('click', () => openCategoryForm());
  $$('[data-cat]', el).forEach((b) => b.addEventListener('click', () => openCategoryForm(data.categories.find((c) => c.id === Number(b.dataset.cat)))));
  $$('[data-move]', el).forEach((b) =>
    b.addEventListener('click', async () => {
      if (await attempt(() => post(`/api/categories/${b.dataset.move}/move`, { direction: Number(b.dataset.dir) }))) await refreshAll();
    })
  );
  $$('[data-theme-pick] button', el).forEach((b) =>
    b.addEventListener('click', () => {
      applyTheme(b.dataset.value);
      $$('[data-theme-pick] button', el).forEach((x) => x.setAttribute('aria-pressed', x === b));
    })
  );
  const actions = { assumptions: openAssumptions, password: openPassword, logout };
  $$('[data-open]', el).forEach((row) => {
    const run = () => actions[row.dataset.open]();
    row.addEventListener('click', run);
    row.addEventListener('keydown', (e) => e.key === 'Enter' && run());
  });
  const fileInput = $('[data-restore-file]', el);
  $('#restoreBtn', el).addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    if (fileInput.files[0]) restoreFrom(fileInput.files[0]);
    fileInput.value = '';
  });
}
