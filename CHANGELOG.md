# Änderungen

Alle wichtigen Änderungen an Schatzkarte. Versionen nach [Semantic Versioning](https://semver.org/lang/de/).

## [0.1.3] – 2026-12-05

### Behoben
- Rundung: 1,005 € wurde als 1,00 € gespeichert, 0,285 € als 0,28 €. Jetzt wird kaufmännisch gerundet, auch bei Kurs × Stückzahl und Prozentwerten
- Backup einspielen: Der Server prüft erst die Anmeldung und liest danach die (bis zu 25 MB große) Datei

### Tests
- 4 zusätzliche Tests: Rundung, zu große Anfragen, Backups anderer Apps, Schutz gegen fremde Webseiten (CSRF)

## [0.1.2] – 2026-12-05

### Geändert
- Neues Icon: Schatztruhe auf goldgelbem Verlauf, im Stil von Hauskontor und Nestwerk
- App-Design in Gelb/Bernstein statt Blau (hell und dunkel); Ziele und Meilensteine in Violett, damit sie sich abheben

## [0.1.1] – 2026-12-05

### Neu
- Karten in Übersicht, Sparen und Prognose lassen sich über die Überschrift einklappen; der Zustand bleibt gespeichert
- „Alle zuklappen / aufklappen“ für die Kategorien im Bereich Vermögen
- Prognose zeigt „Zinskosten“, wenn Kreditzinsen die Erträge übersteigen
- 14 zusätzliche Tests für Randfälle (Eingabeformate, Login-Bremse, alles-oder-nichts beim Sammel-Update, alte Backups, lange Verläufe, Prognose mit Schulden/negativer Rendite)

### Behoben
- Aufteilung: Beträge rutschten auf breiten iPhones (Pro Max/Plus) aus der Karte
- Prognose zeigte bei reinen Krediten „Erträge +0 €“ statt der Zinskosten
- Leere Aufteilung („0 Kategorien“), wenn nur Kredite eingetragen sind
- Milliardenbeträge werden als „Mrd. €“ statt „33.055,7 Mio. €“ angezeigt
- Verständliche Fehlermeldungen bei ungültigen Einstellungen statt interner Feldnamen
- Fokus springt nach dem Ändern eines Sparplans mit Tab nicht mehr ins Leere
- Kein Fehler-Hinweis mehr, wenn die Sitzung abläuft – es erscheint direkt der Login
- Platzprobleme auf sehr kleinen iPhones (320 px): Überschriften, Knöpfe im Detail-Sheet, Kacheln
- Ziel-Markierung „knapp“ heißt jetzt „nicht im Plan“

## [0.1.0] – 2026-12-04

Erste Version.

- Einrichtungs-Assistent mit Kategorie-Vorschlägen (ETFs, Aktien, Tagesgeld, Festgeld, Bargeld, Krypto, Altersvorsorge, Edelmetalle, Immobilien, Kredite) und Passwort
- Positionen je Kategorie: Betrag oder Stück × Kurs, Bank/Depot, Sparplan bzw. Kreditrate, eingezahlter Betrag, eigene Rendite, Notiz
- Wertverlauf je Position mit Nachtragen und Löschen von Ständen, Sammel-Update „Werte aktualisieren“, Auflösen statt Löschen
- Übersicht mit Gesamtvermögen, Veränderung (30 Tage, seit Jahresbeginn), Verlauf, Aufteilung, Sparquote und nächstem Meilenstein
- Sparen: Sparquote (auch inkl. Tilgung), Einkommen und Lebenskosten, Sparpläne direkt änderbar, Wirkung von mehr Sparen
- Prognose pro Position mit monatlichem Zinseszins, Szenario-Band, Reglern für Zeitraum, Sparrate, Dynamik, Kaufkraft und frei werdende Kreditraten
- Meilensteine, Sparziele mit nötiger Sparrate, Freiheitszahl nach der Entnahmeregel
- Eigene Kategorien mit Symbol, Farbe, Reihenfolge und Rendite-Annahme
- Diskret-Modus, Hell/Dunkel, Backup/Wiederherstellung, CSV-Export
- Docker, GitHub Actions, Tests, Browser-Demo
