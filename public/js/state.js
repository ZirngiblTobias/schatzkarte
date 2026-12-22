// Gemeinsamer Zustand der Oberfläche: geladene Daten, berechnete Summen, Diskret-Modus.

import { summarize } from './finance.js';

export const state = {
  data: null, // Antwort von GET /api/data
  summary: null, // summarize(data)
  tab: 'uebersicht',
  openCategories: new Set(), // aufgeklappte Kategorien im Bereich "Vermögen"
  forecast: null // Regler-Stellungen der Prognose (nur bis zum Neuladen der Seite)
};

export function setData(data) {
  state.data = data;
  state.summary = summarize(data);
}

export const categoryById = (id) => state.data.categories.find((c) => c.id === id);
export const assetById = (id) => state.data.assets.find((a) => a.id === id);
export const isLiability = (asset) => categoryById(asset.category_id)?.kind === 'liability';

// Nach Änderungen alles neu laden und den aktuellen Bereich neu zeichnen (setzt main.js).
let refresher = async () => {};
export const setRefresher = (fn) => (refresher = fn);
export const refreshAll = () => refresher();

// Diskret-Modus: Beträge verschwimmen (Einstellung bleibt im Browser gespeichert)
const DISCREET_KEY = 'schatzkarte-discreet';
export function isDiscreet() {
  try {
    return localStorage.getItem(DISCREET_KEY) === '1';
  } catch {
    return false;
  }
}
export function setDiscreet(on) {
  try {
    localStorage.setItem(DISCREET_KEY, on ? '1' : '0');
  } catch {
    /* privater Modus */
  }
  document.body.classList.toggle('discreet', on);
}
