# HTTP-API

Alle Endpunkte liegen unter `/api` und sprechen JSON. Geldbeträge **liefert** die API immer als ganze Cent (`value_cents: 1234567` = 12.345,67 €) und Prozentwerte als Basispunkte (`return_bp: 650` = 6,5 %). **Senden** darfst du Beträge so, wie man sie eintippt: `"12.345,67"`, `"12345.67"` oder `12345.67`.

## Allgemeines

- **Anmeldung:** Cookie `schatzkarte_session` (HttpOnly). Ohne gültige Sitzung antworten alle Endpunkte außer `/api/auth/*` und `/api/health` mit `401`.
- **Ändernde Anfragen** (`POST`, `PATCH`, `DELETE`) müssen `Content-Type: application/json` senden. Kommt ein `Origin`-Header mit, muss er zur eigenen Adresse passen (CSRF-Schutz), sonst `415` bzw. `403`.
- **Fehler** haben die Form `{"error": "Text für Menschen"}` mit passendem Status (`400` ungültige Eingabe, `404` nicht gefunden, `409` Konflikt, `429` zu viele Login-Versuche).

## Anmeldung

| Methode | Pfad | Body | Antwort |
|---|---|---|---|
| GET | `/api/health` | – | `{"ok": true}` (für Docker-Healthcheck) |
| GET | `/api/auth/status` | – | `{setupDone, loggedIn}`; vor der Einrichtung zusätzlich `presets` und `defaultPresets` |
| POST | `/api/auth/setup` | `{password, categories: ["etf", …], income?}` | `201`, startet Sitzung. Nur solange nicht eingerichtet, sonst `409` |
| POST | `/api/auth/login` | `{password}` | `{ok}` + Cookie. Nach 8 Fehlversuchen pro IP 15 Minuten Sperre |
| POST | `/api/auth/logout` | – | `{ok}` |
| POST | `/api/auth/password` | `{current, next}` | `{ok}`, beendet alle anderen Sitzungen |

## Daten

### `GET /api/data`

Alles in einer Antwort. Summen, Sparquote und Prognose berechnet die Oberfläche daraus (`public/js/finance.js`).

```json
{
  "today": "2026-12-04",
  "settings": { "income_cents": 340000, "expenses_cents": 230000, "inflation_bp": 200, "dynamics_bp": 0,
                "withdrawal_bp": 400, "horizon_years": 20, "redirect_freed": 1 },
  "categories": [{ "id": 1, "name": "ETFs & Fonds", "icon": "📈", "color": "#3b6fe0", "kind": "asset", "return_bp": 600, "sort": 0 }],
  "assets": [{ "id": 1, "category_id": 1, "name": "MSCI World", "institution": "Trade Republic", "note": "",
               "value_cents": 3392000, "value_date": "2026-12-04", "quantity": null, "invested_cents": 2640000,
               "monthly_cents": 40000, "return_bp": null, "archived": 0 }],
  "goals": [{ "id": 1, "name": "Eigenkapital Haus", "icon": "🏡", "target_cents": 10000000, "target_date": "2030-06-01" }],
  "history": [{ "date": "2024-12-04", "assets": 5123400, "liabilities": 1120000, "net": 4003400 }]
}
```

- `kind`: `asset` (Vermögen) oder `liability` (Schulden: `value_cents` ist die Restschuld, `return_bp` der Zins, `monthly_cents` die Rate)
- `return_bp` einer Position: `null` = Rendite der Kategorie
- `history`: Gesamtvermögen an jedem Tag mit mindestens einem Eintrag. Bei mehr als 400 Punkten wird alles, was älter als 90 Tage ist, auf einen Punkt pro Woche verdichtet

### `PATCH /api/settings`

Beliebige Teilmenge, z. B. `{"income_cents": "3.400", "inflation_bp": "2,5", "horizon_years": 30, "redirect_freed": false}`. `*_cents` werden als Euro gesendet, `*_bp` als Prozent. Antwort: alle Einstellungen.

| Schlüssel | Bereich | Bedeutung |
|---|---|---|
| `income_cents` | ≥ 0 | Netto-Einkommen pro Monat |
| `expenses_cents` | ≥ 0 | Lebenskosten pro Monat (Freiheitszahl) |
| `inflation_bp` | 0–20 % | für „in heutiger Kaufkraft“ |
| `dynamics_bp` | 0–20 % | jährliche Erhöhung der Sparraten |
| `withdrawal_bp` | 1–10 % | Entnahmerate (4-%-Regel) |
| `horizon_years` | 1–60 | Standard-Zeitraum der Prognose |
| `redirect_freed` | 0/1 | abbezahlte Kreditrate danach weiter sparen |

## Kategorien

| Methode | Pfad | Body |
|---|---|---|
| POST | `/api/categories` | `{name, icon?, color?, kind?, return?}` → `201` + Kategorie |
| PATCH | `/api/categories/:id` | beliebige Felder wie oben |
| POST | `/api/categories/:id/move` | `{direction: -1 \| 1}` – eine Stelle nach oben/unten |
| DELETE | `/api/categories/:id?move_to=ID` | `204`. Enthält die Kategorie Positionen, werden sie nach `move_to` verschoben; ohne `move_to` → `409` |

`return` in Prozent (−50 bis 50), `color` als `#rrggbb`.

## Positionen

| Methode | Pfad | Body / Antwort |
|---|---|---|
| POST | `/api/assets` | Position anlegen (siehe unten) → `201` |
| PATCH | `/api/assets/:id` | Felder ändern. Enthält der Body `value`, `price` oder `quantity` und ändert sich dadurch der Wert, wird er als Stand von heute gespeichert |
| DELETE | `/api/assets/:id` | `204`, löscht auch den Verlauf |
| POST | `/api/assets/:id/archive` | auflösen: Stand 0 € ab heute, Sparplan 0, ausgeblendet |
| POST | `/api/assets/:id/unarchive` | wieder einblenden |
| GET | `/api/assets/:id/values` | Verlauf `[{date, value_cents, quantity}]`, neuester zuerst |
| POST | `/api/assets/:id/values` | neuer Stand `{value \| price, quantity?, date?}` → `201` |
| DELETE | `/api/assets/:id/values/:date` | Eintrag löschen. Der letzte verbleibende Eintrag kann nicht gelöscht werden (`409`) |
| POST | `/api/assets/values` | Sammel-Update `{date?, items: [{id, value \| price}]}` → `{saved}`. Leere Werte werden übersprungen |

**Felder beim Anlegen:**

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `category_id` | ja | Kategorie |
| `name` | ja | max. 60 Zeichen |
| `value` | ja* | aktueller Wert in Euro |
| `quantity` + `price` | ja* | alternativ: Stückzahl × Kurs (Wert wird berechnet, Stückzahl gespeichert) |
| `institution`, `note` | – | Bank/Depot, Notiz |
| `monthly` | – | Sparplan bzw. Rate pro Monat |
| `invested` | – | eingezahlt (für Gewinn/Verlust), leer = unbekannt |
| `return` | – | eigene Rendite in Prozent, leer = wie Kategorie |
| `date` | – | Stand vom (Standard heute, nicht in der Zukunft) |

\* entweder `value` oder `quantity` + `price`

Pro Position und Tag gibt es höchstens einen Eintrag im Verlauf; ein zweiter am selben Tag überschreibt den ersten. Der aktuelle Wert einer Position ist immer der jüngste Eintrag. Ein nachgetragener älterer Stand ändert ihn also nicht.

## Ziele

| Methode | Pfad | Body |
|---|---|---|
| POST | `/api/goals` | `{name, target, icon?, target_date?}` → `201` |
| PATCH | `/api/goals/:id` | beliebige Felder; `target_date: ""` entfernt das Datum |
| DELETE | `/api/goals/:id` | `204` |

## Backup und Export

| Methode | Pfad | Antwort |
|---|---|---|
| GET | `/api/backup` | JSON-Datei mit allen Tabellen (ohne Passwort und Sitzungen) |
| POST | `/api/restore` | Body = Backup-JSON (max. 25 MB). Ersetzt **alle** Daten, das Passwort bleibt |
| GET | `/api/export/positions.csv` | Positionen mit aktuellem Wert |
| GET | `/api/export/history.csv` | jeder gespeicherte Stand |

Die CSV-Dateien sind UTF-8 mit BOM, semikolon-getrennt, mit deutschem Dezimalkomma. Zellen, die mit `=`, `+`, `-` oder `@` beginnen, bekommen ein `'` vorangestellt, damit Excel sie nicht als Formel ausführt.
