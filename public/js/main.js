// Start der App: Anmeldestatus prüfen, Daten laden, Bereiche (Tabs) schalten.

import { $, $$, html, icon } from './utils.js';
import { get, post, setUnauthorizedHandler } from './api.js';
import { state, setData, setRefresher, isDiscreet, setDiscreet } from './state.js';
import { setupSheet, sheetIsOpen, toast } from './ui.js';
import { renderSetup, renderLogin } from './auth.js';
import * as overview from './views/overview.js';
import * as assets from './views/assets.js';
import * as savings from './views/savings.js';
import * as forecast from './views/forecast.js';
import * as more from './views/more.js';

const VIEWS = { uebersicht: overview, vermoegen: assets, sparen: savings, prognose: forecast, mehr: more };

// ---------- Start ----------

async function boot() {
  $('#shell').hidden = true;
  $('#tabbar').hidden = true;
  $('#fab').hidden = true;

  let status;
  try {
    status = await get('/api/auth/status');
  } catch (err) {
    $('#auth').hidden = false;
    $('#auth').innerHTML = html`<div class="auth-card"><h1>Keine Verbindung</h1><p class="lead">${err.message}<br>Läuft der Server? Seite neu laden, um es erneut zu versuchen.</p></div>`;
    return;
  }
  if (!status.setupDone) return renderSetup(status, boot);
  if (!status.loggedIn) return renderLogin(boot);

  try {
    setData(await get('/api/data'));
  } catch (err) {
    toast(err.message, { type: 'error' });
    return;
  }
  $('#auth').hidden = true;
  $('#auth').replaceChildren();
  $('#shell').hidden = false;
  $('#tabbar').hidden = false;
  showTab(tabFromHash(), { animate: false });
}

const tabFromHash = () => (location.hash.slice(1) in VIEWS ? location.hash.slice(1) : 'uebersicht');

// ---------- Bereiche ----------

function showTab(name, { animate = true } = {}) {
  state.tab = name;
  const view = VIEWS[name];
  $('#viewTitle').textContent = view.title;
  $$('#tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === name));
  const fab = $('#fab');
  fab.hidden = !view.fab;
  if (view.fab) {
    fab.innerHTML = html`${icon(view.fab.icon)} ${view.fab.label}`;
    fab.onclick = view.fab.onClick;
  }
  if (animate) {
    const main = $('#view');
    main.classList.remove('view');
    void main.offsetWidth; // Animation neu starten
    main.classList.add('view');
    window.scrollTo({ top: 0 });
  }
  draw();
}

/** Aktuellen Bereich zeichnen. Ein fokussiertes Eingabefeld bleibt fokussiert (z. B. beim Sparplan-Ändern). */
function draw() {
  const main = $('#view');
  const focused = document.activeElement;
  const focusKey =
    focused && main.contains(focused)
      ? ['data-plan', 'data-setting', 'data-asset', 'data-ctl'].map((a) => focused.getAttribute(a) && `[${a}="${CSS.escape(focused.getAttribute(a))}"]`).find(Boolean)
      : null;
  main._cleanup?.();
  main._cleanup = null;
  VIEWS[state.tab].render(main, { logout });
  if (focusKey) main.querySelector(focusKey)?.focus();
}

/** Daten neu laden und neu zeichnen – nach jeder Änderung. */
async function refreshAll() {
  try {
    setData(await get('/api/data'));
    draw();
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

async function logout() {
  try {
    await post('/api/auth/logout');
  } finally {
    state.data = null;
    location.hash = '';
    boot();
  }
}

// ---------- Ereignisse ----------

window.addEventListener('hashchange', () => {
  if (!state.data) return;
  if (sheetIsOpen()) $('#sheet').close();
  showTab(tabFromHash());
});

// Beim Zurückkehren in die App (z. B. vom Home-Bildschirm) frisch laden
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.data && !sheetIsOpen()) refreshAll();
});

$('#discreetBtn').addEventListener('click', () => {
  const on = !document.body.classList.contains('discreet');
  setDiscreet(on);
  updateDiscreetButton();
});
function updateDiscreetButton() {
  const on = document.body.classList.contains('discreet');
  const btn = $('#discreetBtn');
  btn.setAttribute('aria-pressed', on);
  btn.setAttribute('aria-label', on ? 'Beträge zeigen' : 'Beträge verbergen');
  btn.innerHTML = String(icon(on ? 'eye-off' : 'eye'));
}

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  let choice = 'system';
  try {
    choice = localStorage.getItem('schatzkarte-theme') || 'system';
  } catch {
    /* privater Modus */
  }
  if (choice === 'system') more.applyTheme('system');
});

setUnauthorizedHandler(() => {
  state.data = null;
  boot();
});
setRefresher(refreshAll);
setupSheet();
setDiscreet(isDiscreet());
updateDiscreetButton();
boot();
