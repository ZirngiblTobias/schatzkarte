'use strict';

/**
 * Vorschläge für die Einrichtung und Standard-Einstellungen.
 *
 * Die Renditen sind bewusst vorsichtige Annahmen (nominal, vor Steuern) und
 * lassen sich pro Kategorie und pro Position ändern. Sie sind keine Prognose
 * und keine Anlageberatung.
 */

const CATEGORY_PRESETS = [
  { key: 'etf', name: 'ETFs & Fonds', icon: '📈', color: '#3b6fe0', kind: 'asset', return_bp: 600 },
  { key: 'aktien', name: 'Aktien', icon: '🏢', color: '#7c5ce0', kind: 'asset', return_bp: 600 },
  { key: 'tagesgeld', name: 'Tagesgeld', icon: '🏦', color: '#14a38b', kind: 'asset', return_bp: 200 },
  { key: 'festgeld', name: 'Festgeld', icon: '🔒', color: '#0e8fb3', kind: 'asset', return_bp: 250 },
  { key: 'bar', name: 'Girokonto & Bargeld', icon: '💶', color: '#7a8699', kind: 'asset', return_bp: 0 },
  { key: 'krypto', name: 'Krypto', icon: '🪙', color: '#e8930c', kind: 'asset', return_bp: 0 },
  { key: 'vorsorge', name: 'Altersvorsorge', icon: '🧓', color: '#c2559d', kind: 'asset', return_bp: 300 },
  { key: 'edelmetalle', name: 'Edelmetalle', icon: '🥇', color: '#c9a227', kind: 'asset', return_bp: 200 },
  { key: 'immobilien', name: 'Immobilien', icon: '🏠', color: '#d0603a', kind: 'asset', return_bp: 200 },
  { key: 'schulden', name: 'Kredite & Schulden', icon: '💳', color: '#d23f4d', kind: 'liability', return_bp: 400 }
];

const DEFAULT_CATEGORY_KEYS = ['etf', 'aktien', 'tagesgeld', 'bar', 'vorsorge'];

/** Einstellungen mit Standardwert und Prüfung. Werte liegen als Text in der Tabelle settings. */
const SETTINGS = {
  income_cents: { default: 0, min: 0, max: 100_000_000, label: 'Das Netto-Einkommen', range: '0 bis 1 Mio. €' }, // pro Monat
  expenses_cents: { default: 0, min: 0, max: 100_000_000, label: 'Die Lebenskosten', range: '0 bis 1 Mio. €' }, // pro Monat (für die Freiheitszahl)
  inflation_bp: { default: 200, min: 0, max: 2000, label: 'Die Inflation', range: '0 bis 20 %' },
  dynamics_bp: { default: 0, min: 0, max: 2000, label: 'Die jährliche Erhöhung', range: '0 bis 20 %' }, // der Sparraten
  withdrawal_bp: { default: 400, min: 100, max: 1000, label: 'Die Entnahmerate', range: '1 bis 10 %' }, // 4-%-Regel
  horizon_years: { default: 20, min: 1, max: 60, label: 'Der Zeitraum', range: '1 bis 60 Jahre (ganze Jahre)' },
  redirect_freed: { default: 1, min: 0, max: 1, label: 'Die Einstellung „Raten weiter sparen“', range: 'an oder aus' } // abbezahlte Kreditrate weiter sparen
};

module.exports = { CATEGORY_PRESETS, DEFAULT_CATEGORY_KEYS, SETTINGS };
