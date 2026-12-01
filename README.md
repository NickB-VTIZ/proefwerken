# Proefwerkenarchief — VTI Zandhoven

**Versie 1.1.0** · zie [CHANGELOG.md](CHANGELOG.md) (ook zichtbaar in de app via de voettekst → *wijzigingslog*).

Webapplicatie waarin leerkrachten proefwerken, toetsen, taken, examens, verbetersleutels en ander
evaluatiemateriaal opslaan, terugvinden, raadplegen en hergebruiken — zodat waardevol materiaal niet
verloren gaat wanneer collega's veranderen, vertrekken of een vak overnemen.

- **Stack** (zelfde basis als het ICT-paspoort): Node.js (standaard `http`, geen framework) · React 18 + Vite · MariaDB 10.11 · Docker Compose
- **Aanmelden**: Smartschool OAuth2 (ICT-paspoortflow) + optioneel lokale testaccounts
- **Twee aparte frontends**: het archief op `/` en het beheerportaal op `/beheer` (aparte bundle, enkel geserveerd aan beheerders)

---

## Inhoud

1. [Rollen en rechten](#1-rollen-en-rechten)
2. [Snel starten (Docker)](#2-snel-starten-docker)
3. [Configuratie (.env)](#3-configuratie-env)
4. [Smartschool-koppeling](#4-smartschool-koppeling)
5. [Productie: Synology / VPS + Cloudflare Tunnel](#5-productie-synology--vps--cloudflare-tunnel)
6. [Database en migraties](#6-database-en-migraties)
7. [Back-up en restore](#7-back-up-en-restore)
8. [Beheer: eerste stappen en dagelijks gebruik](#8-beheer-eerste-stappen-en-dagelijks-gebruik)
9. [Releases en updaten](#9-releases-en-updaten)
10. [Ontwikkelen en testen](#10-ontwikkelen-en-testen)
11. [Beveiliging en privacy](#11-beveiliging-en-privacy)
12. [Projectstructuur](#12-projectstructuur)

---

## 1. Rollen en rechten

Alle rechten worden **server-side** gecontroleerd bij elke API-aanroep en elke download
(`server/access.js`). Een directe URL of API-aanroep geeft nooit meer dan de rol toelaat: materiaal
waar je geen toegang toe hebt geeft `404` (er lekt zelfs niet uit dat het bestaat).

| | Leerkracht | Vakgroepbeheerder | Beheerder |
|---|:-:|:-:|:-:|
| Zoeken, bekijken, downloaden (gepubliceerd + archief) | ✓ | ✓ | ✓ |
| Favorieten, "Ik gebruik dit nog", opmerkingen | ✓ | ✓ | ✓ |
| Eigen materiaal toevoegen en aanpassen (nieuwe versie) | ✓ | ✓ | ✓ |
| Concepten van anderen zien | – | eigen vakken | alles |
| Materiaal van anderen aanpassen, tags/metadata verbeteren | – | eigen vakken | alles |
| Controleren, archiveren, herstellen, naar prullenbak | – | eigen vakken | alles |
| Beheerportaal `/beheer` | – | – | ✓ |
| Prullenbak herstellen / definitief wissen | – | – | ✓ |

- **Superadmins**: Smartschool-ID's in `SUPERADMIN_SSO_IDS` zijn altijd beheerder (zoals in het ICT-paspoort, nooit op naam).
- Een beheerder kan zijn eigen beheerdersrol niet intrekken of zijn account deactiveren.
- Leerling- en ouderaccounts van Smartschool worden altijd geweigerd.

## 2. Snel starten (Docker)

```bash
unzip proefwerkenarchief-v1.0.0.zip && cd proefwerkenarchief
cp .env.example .env
nano .env                      # minstens DB_PASSWORD, DB_ROOT_PASSWORD en AUTH_SECRET invullen
mkdir -p data/mysql data/files backups   # Synology maakt bind-mountmappen niet zelf aan
#   AUTH_SECRET genereren:  openssl rand -base64 48
docker compose up -d --build
docker compose logs -f app     # wacht op "luistert op poort 3000"
```

Open `http://<server>:3010` (poort via `APP_PORT`).

**Testaccounts** (enkel actief met `LOCAL_LOGIN=1`, worden bij de eerste start aangemaakt):

| Login | Wachtwoord | Rol |
|---|---|---|
| `leerkracht` | `vtiz` | Leerkracht |
| `nick` | `admin` | Beheerder |

Met `SEED_DEMO=1` wordt bij de eerste start (lege database) **fictieve demodata** geladen: 18 vakken,
10 richtingen, 7 leerjaren, 6 schooljaren, 35 proefwerken met PDF's, tags, "in gebruik"-koppelingen,
een dubbele upload en enkele materialen met ontbrekende metadata. Demo-leerkrachten (`is_demo=1`)
kunnen nooit aanmelden.

> ⚠️ Zet `LOCAL_LOGIN=0` zodra Smartschool werkt, of wijzig minstens de wachtwoorden via
> **Beheer → Gebruikers & rollen**. Bestaande wachtwoorden worden bij herstarten nooit overschreven.

## 3. Configuratie (.env)

| Variabele | Standaard | Uitleg |
|---|---|---|
| `APP_PORT` | `3010` | Poort op de host |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_ROOT_PASSWORD` | – | MariaDB (container `db`) |
| `AUTH_SECRET` | – | **Verplicht**, ≥ 32 tekens. Ondertekent sessietokens. Wijzigen = iedereen afgemeld |
| `SESSION_HOURS` | `12` | Geldigheid van een sessie |
| `SS_PLATFORM` | – | bv. `vtiz.smartschool.be` |
| `SS_CLIENT_ID`, `SS_SECRET` | – | OAuth-gegevens uit Smartschool |
| `SS_REDIRECT` | – | `https://<domein>/sso/callback` — moet exact overeenkomen met Smartschool |
| `SS_SCOPE` | `userinfo` | OAuth-scope (de app probeert `fulluserinfo`, valt terug op `userinfo`) |
| `SUPERADMIN_SSO_IDS` | – | Smartschool-ID's (kommagescheiden) die altijd beheerder zijn |
| `SSO_AUTO_CREATE` | `1` | Nieuwe Smartschool-gebruikers automatisch aanmaken als leerkracht |
| `SSO_ALLOWED_BASISROLES` | – | Optionele allowlist van basisrollen (bv. `leerkracht,directie`) |
| `LOCAL_LOGIN` | `0` | `1` = lokale accounts (`leerkracht`/`vtiz`, `nick`/`admin`) |
| `MAX_UPLOAD_MB` | `50` | Maximale grootte per bestand |
| `MAX_FILES_PER_UPLOAD` | `10` | Maximaal aantal bestanden per upload |
| `SEED_DEMO` | `0` | `1` = demodata bij eerste start (enkel als er nog geen materiaal is) |
| `COOKIE_SECURE` | auto | `1` = cookies enkel over HTTPS. Automatisch aan als `SS_REDIRECT` met `https://` begint |
| `TRUST_PROXY` | `1` (compose) | IP uit `X-Forwarded-For`/`CF-Connecting-IP` vertrouwen (voor rate limiting en auditlog) |

> Lokaal testen via `http://` terwijl `SS_REDIRECT` al `https://` is? Zet dan tijdelijk `COOKIE_SECURE=0`,
> anders weigert de browser de sessiecookie.

## 4. Smartschool-koppeling

De koppeling werkt exact zoals in het ICT-paspoort — zelfde variabelen, zelfde endpoints, zelfde
gebruikerskoppeling. **Je moet enkel een (aparte) OAuth-applicatie aanvragen** in Smartschool:

1. Smartschool → *Beheer* → *Algemene configuratie* → *OAuth* (of via de Smartschool-beheerder) → nieuwe applicatie.
2. **Redirect-URL**: `https://<jouw-domein>/sso/callback` (bv. `https://proefwerken.vtiz.be/sso/callback`).
3. Scope: *userinfo* (of *fulluserinfo*).
4. Vul `SS_PLATFORM`, `SS_CLIENT_ID`, `SS_SECRET`, `SS_REDIRECT` in `.env` in → `docker compose up -d`.
5. In de logs zie je `Smartschool-aanmelding: actief`. De knop **Aanmelden met Smartschool** verschijnt op het aanmeldscherm.

Flow (identiek aan ICT-paspoort, `server/sso.js`):

```
GET  /api/sso/config        → authorize-URL (+ state-cookie)  → gebruiker naar https://SS_PLATFORM/OAuth
Smartschool → SS_REDIRECT   → /sso/callback?code=…&state=…
POST /api/sso/token {code}  → server: POST https://SS_PLATFORM/OAuth/index/token
                              → GET /Api/V1/fulluserinfo (fallback /Api/V1/userinfo)
                              → koppelen op sso_user_id, anders sso_username → sessiecookie
```

Bewaard uit Smartschool (dataminimalisatie): Smartschool-ID, gebruikersnaam, voornaam, naam, e-mail.

Toevoegingen t.o.v. ICT-paspoort: een `state`-parameter tegen CSRF op de callback, leerlingen/ouders
worden geweigerd, en de sessie zit in een HttpOnly-cookie (zelfde tokenformaat `userId.expires.signature`)
zodat downloads via gewone links beveiligd blijven.

## 5. Productie: Synology / VPS + Cloudflare Tunnel

```bash
# eenmalig
mkdir -p /volume1/docker/proefwerkenarchief && cd /volume1/docker/proefwerkenarchief   # of ~/apps/proefwerkenarchief op een VPS
unzip ~/proefwerkenarchief-v1.0.0.zip -d . && cp .env.example .env && nano .env
docker compose up -d --build
```

- **Cloudflare Tunnel** (bv. je `vtiz`-tunnel): public hostname `proefwerken.vtiz.be` → service `http://<NAS-IP>:3010`
  (of `http://proefwerkenarchief:3000` als cloudflared in hetzelfde Docker-netwerk zit).
- **Uploadgrootte**: Cloudflare (gratis plan) laat uploads tot 100 MB per request toe; houd `MAX_UPLOAD_MB` daaronder.
- **Synology reverse proxy** i.p.v. tunnel: bron `https://proefwerken.vtiz.be` → bestemming `http://localhost:3010`. Zorg voor een geldig certificaat (HTTPS is nodig voor de Smartschool-callback en veilige cookies).
- Alle gegevens staan in **`./data`**: `data/mysql` (database) en `data/files` (documenten). Neem die map mee in Hyper Backup.

## 6. Database en migraties

- Migraties staan in `server/migrations/NNN_omschrijving.sql` en worden **automatisch bij elke start** uitgevoerd
  (tabel `schema_migrations` houdt bij wat al toegepast is). Elke migratie draait één keer.
- Manueel: `docker compose exec app node server/migrate.js`
- Nieuwe migratie toevoegen: maak `server/migrations/002_iets.sql` (nooit een bestaande migratie wijzigen).
- Demodata achteraf toevoegen: `docker compose exec app node server/seed.js --force`

Belangrijkste tabellen: `classes` + `material_classes` (klassen), `periods`, `users`, `user_subjects` (vakgroepbeheerder ↔ vakken), `subjects`, `grades`,
`streams`, `school_years`, `material_types`, `languages`, `tag_categories`, `tags`, `materials`,
`material_streams`, `material_tags`, `material_files` (met `added_in_version`/`removed_in_version`),
`material_versions` (momentopname per versie), `material_users` ("nog in gebruik"),
`material_usage_events`, `favorites`, `material_comments`, `audit_log`, `settings`.

## 7. Back-up en restore

```bash
./scripts/backup.sh                    # → ./backups/JJJJ-MM-DD_UUMM/{database.sql.gz, files.tar.gz, SHA256SUMS}
KEEP_DAYS=30 ./scripts/backup.sh       # en back-ups ouder dan 30 dagen opruimen
./scripts/restore.sh ./backups/2026-12-01_0200   # vraagt bevestiging (typ HERSTEL), maakt eerst een veiligheidskopie
```

- Plan `backup.sh` dagelijks in: Synology *Taakplanner* → *Door gebruiker gedefinieerd script* →
  `cd /volume1/docker/proefwerkenarchief && KEEP_DAYS=30 ./scripts/backup.sh` (als root).
- Kopieer `./backups` naar een tweede locatie (Hyper Backup, externe schijf, cloud).
- De database-dump gebruikt `--single-transaction`: back-up nemen kan terwijl de app draait.
- Restore test je best eens op een testinstallatie.

## 8. Beheer: eerste stappen en dagelijks gebruik

**Eerste keer**
1. Meld aan als `nick` / `admin` → klik **Beheer** (rechtsboven) → `/beheer`.
2. **Klassen**: maak de klassen van dit schooljaar aan (bv. 3EM → leerjaar *3de jaar*, richting *Elektromechanische technieken*). Leerkrachten kiezen die bij elke upload. Klassen van vorig jaar zet je op inactief, niet verwijderen.
3. **Lijsten**: kijk vakken, periodes, richtingen, leerjaren, schooljaren en types na (demodata aanpassen of verwijderen; wat in gebruik is kan je enkel deactiveren). Markeer het huidige schooljaar.
4. **Tagcategorieën/Tags**: "Thema" en "Leerplandoel" zijn beheerde keuzelijsten (enkel beheerders voegen waarden toe); "Vrije tag" is vrij. Voeg samen wat dubbel is.
5. Na de Smartschool-koppeling: laat collega's aanmelden, en ken via **Gebruikers & rollen** vakgroepbeheerders hun vakken toe. Je kan accounts ook vooraf aanmaken (op Smartschool-gebruikersnaam).
6. Zet je eigen Smartschool-ID in `SUPERADMIN_SSO_IDS` en daarna `LOCAL_LOGIN=0`.
7. Demodata verwijderen voor de echte start: de eenvoudigste weg is een lege database
   (`docker compose down && rm -rf data && docker compose up -d` met `SEED_DEMO=0`) — **enkel vóór er echt materiaal in staat**.

**Opvolging** (beheerportaal)
- **Dashboard**: aantallen per vak, leerjaar, schooljaar, type en status; wat aandacht vraagt.
- **Controle & metadata**: nieuwe uploads ter controle, materiaal zonder omschrijving/tags/…
- **Dubbele uploads**: identieke bestanden (SHA-256) en vrijwel gelijke titels binnen een vak.
- **Ongebruikt & verouderd**: niemand meldt "in gebruik" + geen activiteit in X maanden, of lang niet gewijzigd.
- **Archiefregels**: termijnen instellen en (na voorbeeld) ongebruikt materiaal in één keer archiveren.
- **Archief / Prullenbak**: herstellen; definitief wissen vraagt het overtikken van de titel.
- **Auditlog**: alle aanmeldingen, wijzigingen, archiveringen, verwijderingen, exports en rolwijzigingen.
- **Rapporten**: CSV (puntkomma + UTF-8, opent correct in Excel).

"Nog in gebruik" is uitdrukkelijk **geen beoordelingsinstrument** voor leerkrachten, maar een hulpmiddel om actueel materiaal zichtbaar te maken.

## 9. Releases en updaten

**Nieuwe versie uitbrengen** (vanaf je pc):

```bash
# 1. beschrijf de wijzigingen bovenaan CHANGELOG.md onder "## X.Y.Z — datum"
npm version minor        # of patch / major → past package.json aan, commit + tag vX.Y.Z
git push --follow-tags
```

GitHub Actions doet de rest:
- `ci.yml` — bij elke push: build + alle tests (ook integratietests tegen MariaDB).
- `release-image.yml` — bij een tag `vX.Y.Z`: image `ghcr.io/nickb-vtiz/proefwerkenarchief:X.Y.Z` (+ `latest`) en een GitHub Release met de notes uit CHANGELOG.md.

**Updaten op de NAS** (of via het app-dashboard, dat `APP_VERSION` aanpast):

```bash
cd /volume1/docker/proefwerkenarchief
./scripts/backup.sh
sed -i 's/^APP_VERSION=.*/APP_VERSION=1.1.0/' .env
docker compose pull app && docker compose up -d app
docker compose logs --tail=50 app        # migraties lopen automatisch
```

Versienummer: `package.json` → zichtbaar in de voettekst, op het aanmeldscherm en via `/api/version` en `/api/health`.

## 10. Ontwikkelen en testen

```bash
npm install
# MariaDB lokaal (of: docker compose up -d db met een poortmapping)
export DB_HOST=localhost DB_USER=… DB_PASSWORD=… DB_NAME=proefwerken \
       AUTH_SECRET=$(openssl rand -hex 32) LOCAL_LOGIN=1 SEED_DEMO=1 DATA_DIR=./data/files
npm run start        # API + gebouwde frontend op :3000
npm run dev          # Vite-devserver op :5173 met proxy naar /api
npm run build
```

**Tests** (`node:test`, geen extra afhankelijkheden):

```bash
npm test                                             # unit-tests (rollen, auth, uploads, zoekfilters)
TEST_DB_NAME=proefwerken_test DB_USER=… DB_PASSWORD=… npm test   # + integratietests tegen MariaDB
```

De integratietests (⚠️ wissen alle tabellen in `TEST_DB_NAME`) testen o.a.: aanmelden, CSRF,
toegang tot beheer-API's per rol, concepten van collega's via directe URL/download, uploadvalidatie
(type, inhoud, grootte, verplichte velden), versiebeheer, vakgroepgrenzen, "nog in gebruik",
zoekfilters en sortering, prullenbak/herstel/definitief wissen + auditlog, CSV-export en de volledige
Smartschool-OAuth-flow tegen een gesimuleerd platform.

## 11. Beveiliging en privacy

- **Geen leerlinggegevens**: bij elke upload een duidelijke waarschuwing + verplichte bevestiging dat documenten geanonimiseerd zijn. Titel, omschrijving, tips, tags en opmerkingen worden gecontroleerd op e-mailadressen en rijksregisternummers.
- **Uploads**: extensie-allowlist (pdf, doc(x), ppt(x), xls(x), odt/ods/odp, zip, txt, png, jpg), controle dat de inhoud bij de extensie past (magic bytes), groottelimiet, bestandsnamen opgeschoond, opslag buiten de webroot onder een willekeurige naam.
- **Downloads** enkel via `/api/files/:id` na autorisatie, met `Content-Disposition: attachment` en een sandbox-CSP.
- **Sessies**: HMAC-ondertekend token in een HttpOnly + SameSite=Strict (+ Secure) cookie; rechten altijd opnieuw uit de database.
- **CSRF**: schrijfacties vereisen de header `X-Requested-With: proefwerkenarchief`; OAuth-callback met `state`.
- **Rate limiting** op aanmelden (SSO 20 / lokaal 10 pogingen per 10 min per IP).
- **Security headers**: strikte CSP (geen externe scripts of lettertypes), `X-Frame-Options: DENY`, `nosniff`, …
- **SQL**: uitsluitend geparametriseerde queries; sorteer-/filterwaarden via allowlists.
- **Auditlog** van alle beheer- en wijzigingsacties (wie, wat, wanneer, IP).
- **Archiveren i.p.v. wissen**; verwijderen gaat naar een herstelbare prullenbak.

Zie ook [docs/privacy.md](docs/privacy.md) voor het verwerkingsregister.

## 12. Projectstructuur

```
server/
  index.js            opstart: config-check, migraties, testaccounts, demodata, http-server
  app.js              routering, statische bestanden, /beheer-afscherming, CSRF, foutafhandeling
  config.js           alle omgevingsvariabelen
  auth.js             tokens, wachtwoorden (lokaal), requireUser/requireRole
  sso.js              Smartschool OAuth (ICT-paspoortflow)
  access.js           autorisatieregels (pure functies)
  search.js           opbouw zoekquery (pure functie)
  uploads.js          multipart, validatie, opslag
  materials.js        validatie metadata, versies, tags
  audit.js · seed.js · bootstrap.js · migrate.js
  migrations/         SQL-migraties
  routes/             core (auth, lookups), materials, admin
src/
  app/                archief-app (React)
  beheer/             beheerportaal (aparte bundle)
  shared/             API-client, UI-componenten, stijlen
scripts/              backup.sh, restore.sh
test/                 unit- en integratietests
docker/entrypoint.sh  zet rechten van ./data/files en start als gebruiker node
```
