# Installation und Betrieb

## Inhalt

1. [Voraussetzungen](#voraussetzungen)
2. [Installation mit Docker](#installation-mit-docker)
3. [Mehrere Apps auf einem Server](#mehrere-apps-auf-einem-server)
4. [Erster Start](#erster-start)
5. [Auf dem iPhone einrichten](#auf-dem-iphone-einrichten)
6. [Der Monats-Rhythmus](#der-monats-rhythmus)
7. [Zugriff von unterwegs](#zugriff-von-unterwegs)
8. [HTTPS](#https)
9. [Updates](#updates)
10. [Backups](#backups)
11. [Ohne Docker](#ohne-docker)
12. [Fehlersuche](#fehlersuche)

## Voraussetzungen

Ein Linux-Server (z. B. Ubuntu) mit fester IP im Heimnetz sowie [Docker Engine und Compose-Plugin](https://docs.docker.com/engine/install/ubuntu/).

## Installation mit Docker

```bash
git clone https://github.com/ZirngiblTobias/schatzkarte.git
cd schatzkarte
cp .env.example .env
nano .env                      # BIND_IP und APP_PORT prüfen (siehe unten)
docker compose up -d --build
docker compose ps              # Status sollte "healthy" werden
curl http://192.168.178.50:3004/api/health   # -> {"ok":true}
```

Die Daten liegen im Docker-Volume `schatzkarte_data` (im Container `/data/schatzkarte.db`). Neustarts und Updates lassen es unangetastet. **Niemals `docker compose down -v`** ausführen, das löscht das Volume.

### Einstellungen in der `.env`

| Variable | Standard | Bedeutung |
|---|---|---|
| `BIND_IP` | `0.0.0.0` | Über welche Netzwerkverbindung die App erreichbar ist (siehe unten) |
| `APP_PORT` | `3004` | Port auf dem Server |
| `APP_TIMEZONE` | `Europe/Berlin` | Zeitzone für „heute“ (Stand der Werte) |
| `COOKIE_SECURE` | `false` | `true`, sobald die App nur noch per HTTPS erreichbar ist |
| `TRUST_PROXY` | `false` | `true` hinter einem Reverse-Proxy (echte Client-IP für die Login-Bremse) |
| `DATA_VOLUME` | `schatzkarte_data` | Name des Docker-Volumes |

### Welche `BIND_IP`?

| Wert | Bedeutung | Wann |
|---|---|---|
| `0.0.0.0` | alle Netzwerkverbindungen | Server zu Hause hinter der Fritzbox ohne Portfreigabe |
| `192.168.178.50` (LAN-IP) | nur aus dem Heimnetz | zusätzliche Absicherung zu Hause |
| `127.0.0.1` | nur vom Server selbst | ein Reverse-Proxy (Caddy, Nginx) sitzt davor |
| Tailscale-/WireGuard-IP | nur über VPN | Zugriff ausschließlich per VPN |

**Wichtig:** Docker umgeht die Firewall des Servers (`ufw`). Freigegebene Ports trägt Docker direkt in iptables ein. Bei einem Server mit öffentlicher IP (VPS, Root-Server) deshalb **nie** `0.0.0.0` verwenden, sonst stehen deine Finanzdaten im Internet.

## Mehrere Apps auf einem Server

Jede App braucht einen eigenen Port und einen eigenen Ordner. Im Container läuft jede auf 3000, Docker leitet den äußeren Port weiter. Beispiel:

| App | Ordner | `APP_PORT` |
|---|---|---|
| Hauskontor | `~/hauskontor` | 3000 |
| Nestwerk | `~/nestwerk` | 3001 |
| … | … | 3002, 3003 |
| Schatzkarte | `~/schatzkarte` | 3004 |

Vorher prüfen, ob der Port frei ist: `ss -tlnp | grep ':300'`. Weil jede App einen eigenen Port hat, trennt der Browser Logins und Cookies automatisch.

## Erster Start

`http://SERVER-IP:3004` öffnen. Ein Assistent führt in drei Schritten durch die Einrichtung:

1. **Willkommen**: Was die App kann und dass alles auf deinem Server bleibt.
2. **Kategorien wählen**: Vorschläge von ETFs bis Kredite, jeweils mit einer vorsichtigen Rendite-Annahme. Alles lässt sich später ändern.
3. **Passwort** (mindestens 8 Zeichen) und optional dein Netto-Einkommen für die Sparquote.

Danach unter **Vermögen** in jeder Kategorie mit **+ Position** deine Konten und Depots anlegen. Tipps:

- **ETFs/Aktien:** Entweder den Depotwert als Betrag eintragen oder „Stück × Kurs“ wählen. Mit „Eingezahlt“ siehst du Gewinn oder Verlust.
- **Sparplan:** monatlicher Betrag. Daraus entstehen Sparquote und Prognose.
- **Kredite:** Restschuld als Wert, Rate als „Rate / Monat“, Zinssatz als Rendite-Feld.
- **Rendite:** Leer lassen heißt „wie die Kategorie“. Eigene Werte z. B. für eine Betriebsrente mit Garantiezins.

Unter **Sparen** trägst du Netto-Einkommen und Lebenskosten ein. Mit den Lebenskosten berechnet die Prognose deine **Freiheitszahl**.

## Auf dem iPhone einrichten

Safari öffnen → `http://SERVER-IP:3004` → **Teilen → Zum Home-Bildschirm**. Die App startet dann im Vollbild mit eigenem Icon. Eine Anmeldung hält 30 Tage pro Gerät. Das Auge oben rechts schaltet den **Diskret-Modus** ein, der alle Beträge verschwimmen lässt.

## Der Monats-Rhythmus

Kurse und Kontostände holt die App bewusst nicht aus dem Internet, so verlassen keine Daten deinen Server. So bleibt der Aufwand klein:

1. Einmal im Monat **Vermögen → Werte aktualisieren** öffnen.
2. Neue Stände aus Banking-App und Depot eintragen. Leere Felder bleiben unverändert, bei Stück-Positionen trägst du nur den Kurs ein.
3. **Alle speichern**. Der Verlauf in Übersicht und Prognose wächst mit jedem Monat.

Nach 45 Tagen ohne neuen Stand erinnert die Übersicht dich daran.

## Zugriff von unterwegs

Bitte **keine Portweiterleitung** einrichten. Besser:

- **Tailscale** auf Server und iPhone installieren. Der Server ist dann überall unter seiner Tailscale-Adresse erreichbar, mit `tailscale serve` sogar per HTTPS.
- **WireGuard**, z. B. direkt auf der Fritzbox.

## HTTPS

Im Heimnetz läuft die App über HTTP. Für HTTPS einen Reverse-Proxy davorsetzen, z. B. [Caddy](https://caddyserver.com) oder Tailscale Serve, und `BIND_IP=127.0.0.1` setzen. Danach in der `.env`:

```env
COOKIE_SECURE=true
TRUST_PROXY=true
```

und `docker compose up -d`. Mit `COOKIE_SECURE=true` funktioniert die Anmeldung **nur noch über HTTPS**.

## Updates

```bash
cd schatzkarte
git pull
docker compose up -d --build
```

Datenbank-Änderungen laufen beim Start automatisch. Vorher am besten ein Backup ziehen.

## Backups

**In der App:** Mehr → Backup herunterladen. Das ergibt eine JSON-Datei mit allen Daten, aber **ohne Passwort**. *Backup einspielen* ersetzt alle Daten. Danach gilt weiter das Passwort der Installation, in die du es einspielst.

**Automatisch per Cron**, als Kopie des Volumes:

```bash
docker compose stop
docker run --rm -v schatzkarte_data:/data -v "$PWD":/backup alpine tar -czf /backup/schatzkarte-$(date +%F).tar.gz -C /data .
docker compose start
```

Backups enthalten private Finanzdaten. Bewahre sie sicher auf. Die `.gitignore` hält sie aus dem Repository fern.

**CSV-Export:** Mehr → Positionen als CSV bzw. Wertverlauf als CSV. Die Dateien sind semikolon-getrennt mit deutschem Dezimalkomma und lassen sich direkt in Excel oder Numbers öffnen.

## Ohne Docker

```bash
npm ci --omit=dev
PORT=3004 DB_PATH=/var/lib/schatzkarte/schatzkarte.db node server.js
```

Als Dienst eine systemd-Unit anlegen, analog zu dieser:

```ini
[Service]
WorkingDirectory=/opt/schatzkarte
ExecStart=/usr/bin/node server.js
Environment=PORT=3004 HOST=192.168.178.50 DB_PATH=/var/lib/schatzkarte/schatzkarte.db
User=schatzkarte
Restart=on-failure
```

## Fehlersuche

| Problem | Lösung |
|---|---|
| Seite lädt nicht | `docker compose ps` und `docker compose logs schatzkarte` prüfen, Port in der `.env` kontrollieren |
| „port is already allocated“ | Eine andere App nutzt den Port: `APP_PORT` ändern |
| Anmeldung klappt nicht, sofort wieder abgemeldet | Läuft die App über HTTP, obwohl `COOKIE_SECURE=true` gesetzt ist? |
| „Zu viele Fehlversuche“ | Nach 8 falschen Passwörtern 15 Minuten warten (oder Container neu starten) |
| „Heute“ stimmt nicht | `APP_TIMEZONE` prüfen |
| Passwort vergessen | Siehe unten |

**Passwort zurücksetzen** (temporäres Passwort `schatzkarte-reset`, danach in der App unter Mehr → Passwort ändern):

```bash
docker compose exec schatzkarte node -e "
const db=require('better-sqlite3')('/data/schatzkarte.db');
const {hashPassword}=require('./src/crypto-utils');
db.prepare('UPDATE owner SET password_hash=? WHERE id=1').run(hashPassword('schatzkarte-reset'));
db.prepare('DELETE FROM sessions').run();
console.log('ok');"
```
