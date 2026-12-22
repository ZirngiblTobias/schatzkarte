# Der Code erklärt

Dieses Dokument führt einmal durch das ganze Projekt: wie die Teile zusammenspielen, wie die Daten gespeichert werden und wie die Prognose rechnet. Es setzt Grundkenntnisse in JavaScript voraus, aber kein Express oder SQLite.

## Inhalt

1. [Überblick](#überblick)
2. [Ordnerstruktur](#ordnerstruktur)
3. [Der Weg einer Anfrage](#der-weg-einer-anfrage)
4. [Datenmodell](#datenmodell)
5. [Wertverlauf und Gesamtvermögen](#wertverlauf-und-gesamtvermögen)
6. [Die Rechenlogik (finance.js)](#die-rechenlogik-financejs)
7. [Die Oberfläche](#die-oberfläche)
8. [Sicherheit](#sicherheit)
9. [Browser-Demo](#browser-demo)
10. [Tests](#tests)
11. [Erweitern: ein neues Feld hinzufügen](#erweitern-ein-neues-feld-hinzufügen)

## Überblick

```
iPhone / Browser                     Server (Node.js, Docker)
┌──────────────────────┐   JSON     ┌───────────────────────────┐
│ public/index.html    │ ─────────► │ Express 5  (src/create-app)│
│ public/js/*.js       │ ◄───────── │ Routen     (src/routes/)  │
│  – zeichnet Ansichten│            │ Portfolio  (src/portfolio)│
│  – rechnet Prognose  │            │ SQLite     (data/*.db)    │
└──────────────────────┘            └───────────────────────────┘
```

- Der **Server** speichert und prüft: Kategorien, Positionen, Wertverlauf, Ziele, Einstellungen. Er rechnet nur eine Sache selbst aus: den Verlauf des Gesamtvermögens.
- Die **Oberfläche** lädt mit einer einzigen Anfrage (`GET /api/data`) alles und rechnet Summen, Sparquote und Prognose selbst. So reagieren die Regler in der Prognose sofort, ohne auf den Server zu warten.
- Es gibt **keinen Build-Schritt**: Die Dateien in `public/` werden so ausgeliefert, wie sie sind (ES-Module direkt im Browser).

## Ordnerstruktur

```
server.js                 Start: liest Umgebungsvariablen, startet den Server
src/
  create-app.js           baut die Express-App zusammen (Reihenfolge der Middleware!)
  db.js                   öffnet SQLite, legt Tabellen an, Migrationen
  presets.js              Kategorie-Vorschläge und Einstellungen mit Grenzen
  portfolio.js            Kernlogik: Stand speichern, aktueller Wert, Vermögensverlauf
  auth.js                 Sitzungs-Cookies, Login-Bremse
  crypto-utils.js         Passwort-Hash (scrypt), Tokens
  security.js             Sicherheits-Header (CSP …) und CSRF-Schutz
  validation.js           Eingaben prüfen: Beträge, Prozent, Datum, Texte
  dates.js                "heute" in der richtigen Zeitzone
  routes/
    account.js            Einrichtung, Login, Logout, Passwort
    data.js               GET /api/data, PATCH /api/settings
    categories.js         Kategorien
    assets.js             Positionen und Wertverlauf
    goals.js              Sparziele
    backup.js             Backup, Wiederherstellung, CSV-Export
public/
  index.html              Gerüst: Kopfzeile, Tab-Leiste, Sheet, Dialog
  styles.css              komplettes Design (Hell/Dunkel über CSS-Variablen)
  icons.svg               Symbol-Sprite (Lucide)
  manifest.json, icons/   App-Icon für den Home-Bildschirm
  js/
    main.js               Start, Tabs, Neuladen nach Änderungen
    finance.js            reine Rechenfunktionen (auch in den Tests genutzt)
    charts.js             SVG-Diagramme: Ring, Sparkline, Prognose
    forms.js              alle Formulare (Position, Stand, Sammel-Update, Kategorie, Ziel)
    auth.js               Einrichtungs-Assistent und Login
    state.js              geladene Daten, Summen, Diskret-Modus
    ui.js                 Toast, Bottom-Sheet, Bestätigungsdialog
    utils.js              Formatierung (Euro, Prozent, Datum), sicheres HTML
    fold.js               einklappbare Karten (Zustand im localStorage)
    api.js                fetch-Hülle mit Fehlerbehandlung
    views/                je Tab eine Datei: overview, assets, savings, forecast, more
test/                     node:test – API-Tests und Rechen-Tests
demo/                     Browser-Demo ohne Server (siehe unten)
```

## Der Weg einer Anfrage

Beispiel: Du trägst im Sammel-Update einen neuen Stand für dein Tagesgeld ein.

1. `forms.js → openQuickUpdate()` sammelt alle ausgefüllten Felder und ruft `post('/api/assets/values', {date, items})` auf.
2. `api.js` schickt die Anfrage mit `Content-Type: application/json`.
3. Auf dem Server läuft sie durch die Middleware in `create-app.js`:
   `securityHeaders` → `Cache-Control: no-store` → `csrfGuard` → JSON-Parser → `requireLogin` → `routes/assets.js`.
4. Die Route prüft jeden Wert (`validation.js → toCents`) und ruft für jede Position `portfolio.recordValue(id, date, cents)` auf, alles in **einer Transaktion**: Entweder werden alle Werte gespeichert oder keiner.
5. `recordValue` schreibt in `asset_values` und setzt danach den aktuellen Wert der Position auf den jüngsten Eintrag.
6. Die Oberfläche zeigt einen Toast und ruft `refreshAll()` auf: `GET /api/data` neu laden, Summen neu berechnen, aktuellen Tab neu zeichnen.

## Datenmodell

```
owner (1 Zeile)          sessions
categories ──< assets ──< asset_values
goals                    settings (Schlüssel/Wert)
```

| Tabelle | Wichtigste Spalten |
|---|---|
| `categories` | `name`, `icon`, `color`, `kind` (`asset`/`liability`), `return_bp`, `sort` |
| `assets` | `category_id`, `name`, `value_cents` + `value_date` (aktueller Stand), `quantity`, `invested_cents`, `monthly_cents`, `return_bp` (NULL = wie Kategorie), `archived` |
| `asset_values` | `asset_id`, `date`, `value_cents`, `quantity`. Primärschlüssel (asset_id, date): ein Eintrag pro Tag |
| `goals` | `name`, `icon`, `target_cents`, `target_date` |
| `settings` | `income_cents`, `expenses_cents`, `inflation_bp`, … (Grenzen in `presets.js`) |

**Warum Cent und Basispunkte?** Kommazahlen sind im Computer ungenau (`0.1 + 0.2 = 0.30000000000000004`). Ganze Zahlen nicht. Deshalb werden 12,50 € als `1250` gespeichert und 6,5 % als `650`. Umgerechnet wird nur bei Ein- und Ausgabe.

**Schulden** sind ganz normale Positionen in einer Kategorie mit `kind = 'liability'`. Ihr Wert ist die Restschuld (positiv). Erst beim Zusammenrechnen zählen sie negativ. `return_bp` ist dort der Zins, `monthly_cents` die Rate.

**Migrationen:** `db.js` legt das Grundschema an und führt dann alle Einträge aus `MIGRATIONS` aus, die noch nicht in `schema_migrations` stehen. Neue Spalten also nie im Grundschema ergänzen, sondern als neue Migration anhängen (Beispiel ganz unten).

## Wertverlauf und Gesamtvermögen

Jeder Stand landet in `asset_values`. Der **aktuelle Wert** einer Position ist immer der jüngste Eintrag (`portfolio.syncCurrent`). Deshalb ändert ein nachgetragener älterer Stand den aktuellen Wert nicht, und das Löschen des neuesten Eintrags macht den vorherigen wieder aktuell.

Das **Gesamtvermögen über die Zeit** (`portfolio.netWorthHistory`) entsteht so:

1. Alle Einträge aller Positionen nach Datum sortiert durchgehen.
2. Für jede Position den zuletzt gesehenen Wert merken.
3. Am Ende jedes Datums: Summe aller Vermögenswerte minus Summe aller Schulden = ein Punkt im Verlauf.

Positionen ohne Eintrag an einem Tag zählen also mit ihrem letzten bekannten Wert. Wird eine Position **aufgelöst**, bekommt sie einen Eintrag mit 0 € und fällt ab da aus der Summe, ohne dass die Vergangenheit verloren geht.

## Die Rechenlogik (finance.js)

Alle Rechnungen stehen als reine Funktionen in `public/js/finance.js`: ohne DOM, ohne Server. Das macht sie leicht testbar (`test/finance.test.js`).

### Summen und Sparquote

`summarize(data)` gruppiert die aktiven Positionen nach Kategorie und liefert Vermögen, Schulden, Gesamtvermögen, Summe der Sparpläne (`savings`) und Summe der Kreditraten (`repayment`).

```
Sparquote            = Sparpläne / Netto-Einkommen
Sparquote mit Tilgung = (Sparpläne + Kreditraten) / Netto-Einkommen
```

### Prognose: `project(positions, optionen)`

Gerechnet wird **Monat für Monat** und **für jede Position einzeln**, sodass das Tagesgeld mit 2 % und der ETF mit 6 % wächst und nicht alles mit einem Durchschnitt.

Aus der Jahresrendite wird zuerst die gleichwertige Monatsrendite:

```
r_monat = (1 + r_jahr)^(1/12) − 1        z. B. 6 % p. a. → 0,4868 % pro Monat
```

Dann für jeden Monat:

```
Anlage:  Wert = Wert × (1 + r_monat) + Sparrate × (1 + Dynamik)^(volle Jahre)
Kredit:  Rest = Rest × (1 + Zins_monat) − Rate       (nie unter 0)
```

Die Sparrate kommt am Monatsende dazu (nachschüssig), genau wie bei der klassischen Rentenformel. Die Tests prüfen, dass `project()` dasselbe Ergebnis liefert wie `FV = R × ((1+i)^n − 1) / i`.

**Optionen:**

| Option | Wirkung |
|---|---|
| `savingsFactor` | alle Sparpläne × Faktor (der Regler „Sparrate“ skaliert so deine echten Sparpläne) |
| `extraMonthly` | zusätzliche Sparrate ohne eigene Position. Fließt in einen eigenen „Topf“ mit der Durchschnittsrendite deiner Sparpläne (`blendedRate`) |
| `dynamics` | Sparraten steigen einmal pro Jahr um diesen Anteil |
| `returnFactor` | Renditen aller Anlagen × Faktor: 0,5 = „vorsichtig“, 1,5 = „optimistisch“ (Kreditzinsen bleiben) |
| `redirectFreed` | ist ein Kredit abbezahlt, wandert seine Rate in den Topf |
| `inflation` | Ergebnis durch `(1 + Inflation)^(Monate/12)` teilen = Wert in heutiger Kaufkraft |

Neben dem Vermögen zählt `project()` mit, wie viel **eingezahlt** wurde (Startvermögen + alle Sparraten + alle Tilgungen). Die Differenz zum Ergebnis sind die **Erträge**: Das ist die Aufteilung „Eingezahlt / Erträge“ in der Prognose.

### Meilensteine, Ziele, Freiheitszahl

- `monthReaching(series, ziel)`: erster Monat, in dem das Vermögen das Ziel erreicht.
- `autoMilestones(vermögen)`: die nächsten runden Beträge (1.000, 2.500, 5.000, 10.000 … 10 Mio.).
- `requiredExtra(positions, optionen, ziel, monate)`: Wie viel muss ich **zusätzlich** sparen, um das Ziel bis zum Datum zu erreichen? Gelöst per **Bisektion**: Sparrate halbieren, prüfen, ob es reicht, Intervall verkleinern, 40-mal. Das ist genau genug und funktioniert auch mit Krediten, Dynamik und unterschiedlichen Renditen, wo es keine einfache Formel mehr gibt.
- `freedomNumber(settings)`: `Lebenskosten × 12 / Entnahmerate`. Bei 2.300 €/Monat und 4 % sind das 690.000 €.

## Die Oberfläche

- `main.js` prüft beim Start `GET /api/auth/status`: nicht eingerichtet → Assistent (`auth.js`), nicht angemeldet → Login, sonst Daten laden und den Tab aus der Adresse (`#prognose`) zeichnen.
- Jeder Tab ist ein Modul in `views/` mit `title`, optional `fab` (Knopf unten rechts) und `render(element)`.
- **Sicheres HTML:** Alle Ansichten nutzen den Template-Tag `` html`…` `` aus `utils.js`. Er maskiert jeden eingesetzten Wert (`<` wird `&lt;`). Selbst eine Position namens `<script>` richtet so keinen Schaden an.
- **Formulare** öffnen sich als Bottom-Sheet (`ui.js → openSheet`). Wirft `onSubmit` einen Fehler, erscheint er im Sheet, ohne dass es sich schließt.
- **Diagramme** (`charts.js`) sind selbst gezeichnetes SVG: keine Bibliothek, keine externen Server. Das Prognose-Diagramm skaliert die Achsen auf „schöne“ Schritte (1, 2, 2,5, 5 × 10ⁿ) und zeigt beim Antippen einen Tooltip.
- **Diskret-Modus:** Beträge sind in `<span class="amt">` verpackt. Die Klasse `discreet` am `<body>` macht sie per CSS unscharf.

## Sicherheit

| Maßnahme | Wo |
|---|---|
| Passwort mit scrypt + Salz gehasht | `crypto-utils.js` |
| Sitzungs-Token zufällig (32 Byte), in der DB nur als SHA-256-Hash | `auth.js` |
| Cookie `HttpOnly`, `SameSite=Lax`, optional `Secure` | `auth.js` |
| Login-Bremse: 8 Fehlversuche pro IP, dann 15 Minuten Pause | `auth.js` |
| CSRF: ändernde Anfragen nur als JSON und von derselben Adresse | `security.js` |
| Content-Security-Policy: nur eigene Skripte, keine fremden Quellen | `security.js` |
| Eingaben serverseitig geprüft (Beträge, Datum, Längen, Farben) | `validation.js` |
| SQL nur mit Platzhaltern (`?`, `@name`), nie zusammengesetzte Werte | alle Routen |
| CSV-Export entschärft Formeln (`=`, `+`, `-`, `@`) | `routes/backup.js` |
| Backups ohne Passwort-Hash | `routes/backup.js` |

## Browser-Demo

`npm run build:demo` erzeugt `demo/dist/index.html`, eine einzige Datei, die ohne Server läuft:

- `esbuild` bündelt `demo/entry.js` mitsamt dem **echten** Server-Code aus `src/`.
- `better-sqlite3` wird durch `demo/shims/better-sqlite3.js` ersetzt, der dieselbe Schnittstelle auf **sql.js** (SQLite als WebAssembly) abbildet. Express wird durch einen Mini-Router ersetzt.
- `window.fetch` wird abgefangen: Anfragen an `/api/…` gehen an den Server im Browser.
- Die Datenbank wird im `localStorage` gespeichert. `demo/seed.js` erzeugt Beispieldaten mit 24 Monaten Verlauf.
- Passwort-Hashing ist in der Demo vereinfacht (`demo/shims/crypto-utils.js`). Der echte Server nutzt scrypt.

## Tests

```bash
npm test
```

- `test/finance.test.js` prüft die Rechenlogik gegen bekannte Formeln (Zinseszins, Rentenformel, Inflation, Tilgung, Bisektion).
- `test/edge.test.js` sucht gezielt nach Fehlern: Eingabeformate („0.085“ vs. „1.234“), Login-Bremse, ungültige Anfragen (nie ein 500er), Sammel-Update alles-oder-nichts, alte und kaputte Backups, lange Verläufe.
- `test/api.test.js` startet die echte App mit einer Datenbank im Arbeitsspeicher und einer **festen Uhr** (damit „heute“ in den Tests immer gleich ist) und prüft Einrichtung, Login, CSRF-Schutz, Positionen, Verlauf, Sammel-Update, Auflösen, Kategorien, Ziele, Einstellungen, Backup und CSV.

Die Tests laufen bei jedem Push auch auf GitHub (`.github/workflows/ci.yml`).

## Erweitern: ein neues Feld hinzufügen

Beispiel: eine ISIN pro Position.

1. **Datenbank** (`src/db.js`): Migration anhängen.

   ```js
   const MIGRATIONS = [
     { version: 1, name: 'initial', up() {} },
     { version: 2, name: 'assets_isin', up(db) { db.exec("ALTER TABLE assets ADD COLUMN isin TEXT NOT NULL DEFAULT ''"); } }
   ];
   ```

2. **Route** (`src/routes/assets.js → readMeta`): `if (body.isin !== undefined) out.isin = cleanText(body.isin, 12);`
3. **Ausgabe** (`src/routes/data.js`): `isin` in die `SELECT`-Liste aufnehmen.
4. **Backup** (`src/routes/backup.js`): `'isin'` in die Spaltenliste von `assets` und `isin: ''` in `DEFAULTS` (damit alte Backups weiter funktionieren).
5. **Formular** (`public/js/forms.js → openAssetForm`): Eingabefeld ergänzen und in `payload` mitschicken.
6. **Test** in `test/api.test.js` ergänzen, `npm test` und in `CHANGELOG.md` notieren.
