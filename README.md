# Schatzkarte

**Dein Vermögen auf einen Blick – auf deinem eigenen Server.** Schatzkarte zeigt alle deine Anlagen nach Kategorien, berechnet deine Sparquote und rechnet aus, wann du welches Vermögen erreichst. ETFs, Aktien, Tagesgeld, Bargeld, Krypto, Altersvorsorge, Immobilien und Kredite landen in einer Übersicht. Die App läuft im Heimnetz, fühlt sich auf dem iPhone wie eine echte App an und speichert alles in einer einzigen SQLite-Datei. Keine Bankverbindung, keine Cloud, kein Tracking, kein Abo.

<p align="center">
  <img src="docs/screenshots/uebersicht.png" alt="Übersicht mit Gesamtvermögen und Aufteilung" width="180">
  <img src="docs/screenshots/vermoegen.png" alt="Vermögen nach Kategorien" width="180">
  <img src="docs/screenshots/sparen.png" alt="Sparquote und Sparpläne" width="180">
  <img src="docs/screenshots/prognose.png" alt="Prognose mit Szenarien und Zielen" width="180">
  <img src="docs/screenshots/dunkel.png" alt="Dunkles Design" width="180">
</p>

## Funktionen

**🗺️ Übersicht**
- Gesamtvermögen (Vermögen minus Schulden) mit Veränderung der letzten 30 Tage und seit Jahresbeginn
- Verlauf als Mini-Diagramm, Aufteilung nach Kategorie als Ringdiagramm
- Sparquote, nächster Meilenstein und die größten Positionen
- Hinweis, wenn Werte länger als 45 Tage nicht aktualisiert wurden

**💼 Vermögen nach Kategorien**
- Vorschläge beim Einrichten: ETFs & Fonds, Aktien, Tagesgeld, Festgeld, Girokonto & Bargeld, Krypto, Altersvorsorge, Edelmetalle, Immobilien, Kredite & Schulden
- Eigene Kategorien mit Symbol, Farbe, Reihenfolge und erwarteter Rendite (bzw. Zins bei Schulden)
- **Positionen direkt in jeder Kategorie hinzufügen**: Betrag oder Stück × Kurs (auch Bruchstücke wie 0,085 Bitcoin), Bank/Depot, Sparplan, eingezahlter Betrag für Gewinn/Verlust, eigene Rendite-Annahme, Notiz
- **Wertverlauf** je Position: jeder neue Stand wird gespeichert, ältere Stände lassen sich nachtragen
- **„Werte aktualisieren“**: alle Positionen auf einer Seite, ideal für den Monatsanfang
- Verkauft oder abbezahlt? „Auflösen“ setzt den Wert ab heute auf 0, der Verlauf bleibt erhalten

**🐷 Sparen**
- Sparquote = Sparpläne ÷ Netto-Einkommen, wahlweise inklusive Tilgung
- Alle Sparpläne und Kreditraten auf einer Seite, direkt änderbar
- „Was ein bisschen mehr bewirkt“: zum Beispiel, was 1 % mehr Sparquote in 20 Jahren ausmacht

**📈 Prognose**
- Verlauf und Zukunft in einem Diagramm: erwarteter Verlauf plus Band von „vorsichtig“ (halbe Rendite) bis „optimistisch“ (anderthalbfache Rendite), eingezahltes Geld als eigene Linie
- Regler: Zeitraum (5–40 Jahre), Sparrate, jährliche Erhöhung, „in heutiger Kaufkraft“ (Inflation herausgerechnet), abbezahlte Kreditraten weiter sparen
- **Meilensteine**: wann du 100.000 €, 250.000 € … erreichst
- **Sparziele** mit Fortschritt, voraussichtlichem Datum und – bei Zieldatum – der nötigen zusätzlichen Sparrate
- **Freiheitszahl**: ab welchem Vermögen du nach der 4-%-Regel von deinen Lebenskosten leben könntest

**🔒 Rundherum**
- Aufgeräumt: Karten lassen sich einklappen, die App merkt sich, was du sehen willst
- Diskret-Modus: Beträge mit einem Tipp unkenntlich machen, z. B. wenn jemand mitschaut
- Backup und Wiederherstellung (JSON), Export als CSV (Positionen und kompletter Verlauf) für Excel oder Numbers
- Hell, Dunkel oder automatisch, iPhone-optimiert mit Home-Bildschirm-Icon

## Datenschutz

- **Selbst gehostet:** Alle Daten liegen in `schatzkarte.db` auf deinem Server. Die App lädt nichts aus dem Internet nach: keine Schriften, keine Skripte, keine Kursdienste, keine Analyse. Werte trägst du selbst ein.
- **Passwort** mit scrypt gehasht, Sitzungs-Tokens nur als SHA-256-Hash gespeichert. Backups enthalten kein Passwort.
- **Cookies** sind `HttpOnly` und `SameSite=Lax`, mit HTTPS zusätzlich `Secure`.
- **Schutz vor Angriffen:** CSRF-Schutz, Content-Security-Policy, Login-Bremse gegen Passwort-Raten, Eingabeprüfung auf dem Server.

Gedacht für das private Heimnetz. Für den Zugriff von unterwegs: VPN (WireGuard, Tailscale) statt Portweiterleitung, siehe [Installation](docs/INSTALLATION.md#zugriff-von-unterwegs).

## Schnellstart mit Docker

```bash
git clone https://github.com/ZirngiblTobias/schatzkarte.git
cd schatzkarte
cp .env.example .env          # Port und BIND_IP prüfen
docker compose up -d --build
```

`http://SERVER-IP:3004` öffnen, Kategorien wählen und ein Passwort festlegen. Auf dem iPhone über **Teilen → Zum Home-Bildschirm** als App ablegen.

Ausführliche Anleitung: **[docs/INSTALLATION.md](docs/INSTALLATION.md)**

## Entwicklung

```bash
npm install
npm run dev          # Server mit automatischem Neustart
npm test             # Tests (API, Randfälle und Rechenlogik)
npm run build:demo   # Browser-Demo ohne Server -> demo/dist/index.html
```

Node.js 22 oder neuer. Technik: Node.js, Express 5, SQLite (better-sqlite3), Vanilla JavaScript mit ES-Modulen ohne Build-Schritt, selbst gezeichnete SVG-Diagramme, Docker.

## Dokumentation

| Dokument | Inhalt |
|---|---|
| [docs/INSTALLATION.md](docs/INSTALLATION.md) | Server, iPhone, HTTPS, Updates, Backups, Fehlersuche |
| [docs/CODE-ERKLAERT.md](docs/CODE-ERKLAERT.md) | Aufbau, Datenmodell und die Rechnung hinter der Prognose |
| [docs/API.md](docs/API.md) | Alle HTTP-Endpunkte |
| [docs/GITHUB-VEROEFFENTLICHEN.md](docs/GITHUB-VEROEFFENTLICHEN.md) | Projekt auf GitHub bringen |

## Hinweis

Die Prognosen sind Rechenbeispiele auf Basis deiner eigenen Annahmen: vor Steuern und Kosten, ohne Garantie. Sie sind keine Anlageberatung.

## Entstehung

Idee, Konzept und Funktionsumfang stammen von mir, ebenso der Rahmen: eigener Server oder Programm, alle Daten lokal. Softwarearchitektur, Code, Tests, Texte und Grafiken sind nach meinen Vorgaben mit KI entstanden (Claude Opus 5.6, Vibe Coding). Der Code ist automatisch getestet, aber nicht vollständig von einem Menschen geprüft.

## Lizenz

[MIT](LICENSE). Icons von [Lucide](https://lucide.dev) (ISC), siehe [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
