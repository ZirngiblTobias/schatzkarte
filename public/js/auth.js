// Einrichtung beim ersten Start (3 Schritte) und Anmeldung.

import { $, $$, html, icon, parseNumber, bpLabel } from './utils.js';
import { post } from './api.js';

const LOGO = '/icons/icon.svg';

export function renderSetup(status, done) {
  const root = $('#auth');
  root.hidden = false;
  const chosen = new Set(status.defaultPresets);
  let step = 1;
  let income = '';

  const draw = () => {
    const steps = html`<div class="steps">${[1, 2, 3].map((n) => html`<span class="${n <= step ? 'on' : ''}"></span>`)}</div>`;
    if (step === 1) {
      root.innerHTML = html`<div class="auth-card">${steps}
        <img class="auth-logo" src="${LOGO}" alt="">
        <h1>Willkommen bei deiner Schatzkarte</h1>
        <p class="lead">Behalte dein gesamtes Vermögen im Blick – ETFs, Aktien, Konten, Altersvorsorge und Kredite – und sieh, wohin deine Reise geht.</p>
        <ul class="list">
          <li class="row">${icon('wallet')}<div class="row-main">Alle Anlagen nach Kategorien</div></li>
          <li class="row">${icon('piggy-bank')}<div class="row-main">Sparpläne und Sparquote</div></li>
          <li class="row">${icon('trending-up')}<div class="row-main">Prognose mit Zielen und Meilensteinen</div></li>
        </ul>
        <div class="privacy-note">${icon('shield-check')}<span>Alles bleibt auf deinem eigenen Server. Keine Bankverbindung, keine Cloud, kein Tracking.</span></div>
        <div class="sheet-actions"><button type="button" class="btn btn-primary" data-next>Los geht’s ${icon('chevron-right')}</button></div>
      </div>`;
    } else if (step === 2) {
      root.innerHTML = html`<div class="auth-card">${steps}
        <h1>Was besitzt du?</h1>
        <p class="lead">Wähle deine Kategorien. Du kannst sie später jederzeit ändern, umbenennen oder eigene anlegen.</p>
        <div class="preset-grid">${status.presets.map(
          (p) => html`<button type="button" class="preset" data-key="${p.key}" aria-pressed="${chosen.has(p.key)}"><span class="e">${p.icon}</span><span>${p.name}<br><span class="muted small">${p.kind === 'liability' ? 'Schulden' : bpLabel(p.return_bp)}</span></span></button>`
        )}</div>
        <p class="form-error" role="alert"></p>
        <div class="sheet-actions"><button type="button" class="btn btn-ghost" data-back>Zurück</button><button type="button" class="btn btn-primary" data-next>Weiter</button></div>
      </div>`;
      $$('[data-key]', root).forEach((b) =>
        b.addEventListener('click', () => {
          const on = b.getAttribute('aria-pressed') !== 'true';
          b.setAttribute('aria-pressed', on);
          if (on) chosen.add(b.dataset.key);
          else chosen.delete(b.dataset.key);
        })
      );
    } else {
      root.innerHTML = html`<div class="auth-card">${steps}
        <h1>Fast fertig</h1>
        <p class="lead">Lege ein Passwort fest. Damit schützt du deine Daten, falls jemand anderes die Adresse aufruft.</p>
        <form novalidate>
          <label class="field"><span>Passwort (mind. 8 Zeichen)</span><input name="password" type="password" autocomplete="new-password" minlength="8" required></label>
          <label class="field"><span>Passwort wiederholen</span><input name="again" type="password" autocomplete="new-password" required></label>
          <label class="field input-suffix" data-suffix="€"><span>Netto-Einkommen pro Monat (optional)</span><input name="income" inputmode="decimal" value="${income}" placeholder="für deine Sparquote"></label>
          <p class="form-error" role="alert"></p>
          <div class="sheet-actions"><button type="button" class="btn btn-ghost" data-back>Zurück</button><button type="submit" class="btn btn-primary">Schatzkarte öffnen</button></div>
        </form>
      </div>`;
      const form = $('form', root);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = form.elements;
        const error = $('.form-error', root);
        income = f.income.value;
        if (f.password.value.length < 8) return (error.textContent = 'Das Passwort braucht mindestens 8 Zeichen.');
        if (f.password.value !== f.again.value) return (error.textContent = 'Die Passwörter stimmen nicht überein.');
        if (income.trim() && !(parseNumber(income) >= 0)) return (error.textContent = 'Das Einkommen ist keine gültige Zahl.');
        const btn = form.querySelector('[type=submit]');
        btn.disabled = true;
        try {
          await post('/api/auth/setup', { password: f.password.value, categories: [...chosen], income: income.trim() });
          done();
        } catch (err) {
          error.textContent = err.message;
          btn.disabled = false;
        }
      });
    }
    $('[data-next]', root)?.addEventListener('click', () => {
      if (step === 2 && !chosen.size) {
        $('.form-error', root).textContent = 'Bitte wähle mindestens eine Kategorie.';
        return;
      }
      step++;
      draw();
    });
    $('[data-back]', root)?.addEventListener('click', () => {
      if (step === 3) income = $('[name="income"]', root).value;
      step--;
      draw();
    });
  };
  draw();
}

export function renderLogin(done) {
  const root = $('#auth');
  root.hidden = false;
  root.innerHTML = html`<div class="auth-card">
    <img class="auth-logo" src="${LOGO}" alt="">
    <h1>Schatzkarte</h1>
    <p class="lead">Bitte melde dich an.</p>
    <form novalidate>
      <label class="field"><span>Passwort</span><input name="password" type="password" autocomplete="current-password" required></label>
      <p class="form-error" role="alert"></p>
      <div class="sheet-actions"><button type="submit" class="btn btn-primary">${icon('lock')} Anmelden</button></div>
    </form>
  </div>`;
  const form = $('form', root);
  if (!matchMedia('(pointer: coarse)').matches) form.elements.password.focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      await post('/api/auth/login', { password: form.elements.password.value });
      done();
    } catch (err) {
      $('.form-error', root).textContent = err.message;
      btn.disabled = false;
    }
  });
}

