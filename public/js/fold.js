// Einklappbare Karten: Überschrift antippen = Karte minimieren. Der Zustand bleibt im Browser gespeichert.

import { html, icon } from './utils.js';

const KEY = 'schatzkarte-folds';

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

export function isOpen(key, fallback = true) {
  const saved = load();
  return key in saved ? saved[key] : fallback;
}

function remember(key, open) {
  const saved = load();
  saved[key] = open;
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    /* privater Modus: dann eben nur bis zum Neuladen */
  }
}

/**
 * Karte mit einklappbarem Inhalt.
 *   key    eindeutiger Name, unter dem der Zustand gespeichert wird (z. B. "sparen.plaene")
 *   title  Überschrift (Text oder html``)
 *   extra  rechts neben der Überschrift, bleibt auch eingeklappt sichtbar (z. B. Summe)
 *   open   Standard, solange der Nutzer nichts umgeschaltet hat
 */
export function foldCard({ key, title, extra = '', body, open = true }) {
  const o = isOpen(key, open);
  return html`<section class="card fold ${o ? '' : 'is-collapsed'}" data-fold="${key}">
    <div class="card-title">
      <h2><button type="button" class="fold-toggle" aria-expanded="${o}"><span class="fold-label">${title}</span>${icon('chevron-down', 'chev')}</button></h2>
      ${extra}
    </div>
    <div class="fold-body">${body}</div>
  </section>`;
}

/** Klicks auf die Überschriften aller Karten in `root` verdrahten. */
export function wireFolds(root, onToggle) {
  root.querySelectorAll('[data-fold] > .card-title .fold-toggle').forEach((btn) =>
    btn.addEventListener('click', () => {
      const card = btn.closest('[data-fold]');
      const open = card.classList.toggle('is-collapsed') === false;
      btn.setAttribute('aria-expanded', open);
      remember(card.dataset.fold, open);
      onToggle?.(card.dataset.fold, open);
    })
  );
}
