# Wijzigingslog

Alle noemenswaardige wijzigingen aan het Proefwerkenarchief. Versienummers volgen
[Semantic Versioning](https://semver.org/lang/nl/): MAJOR.MINOR.PATCH.

## 1.1.0 — 2026-12-01

Eenvoudiger en rustiger voor leerkrachten.

### Toegevoegd
- **Klassen**: bij het uploaden duidt de leerkracht aan voor welke klas(sen) het proefwerk is (keuzeknoppen per leerjaar). Leerjaar en richting worden automatisch afgeleid. Beheer via **Beheer → Klassen**.
- **Periodes** (Trimester 1–3, Herexamen, Doorlopend), beheerbaar via **Beheer → Periodes**.
- Zoeken en filteren op klas en periode; klas en periode zichtbaar in lijsten, fiche en CSV-export.

### Gewijzigd
- **Uploadpagina** herwerkt tot één scherm: bestand → titel (automatisch uit de bestandsnaam) → vak → periode → klas(sen). Type (standaard *Proefwerk*), schooljaar (standaard huidig), taal, omschrijving, tags en zichtbaarheid staan onder **Meer details**.
- Verplicht zijn nu enkel: bestand, titel, vak en klas.
- **Startpagina** rustiger: grote uploadknop, zoekbalk, *Mijn proefwerken*, *Nog in gebruik door mij* en *Recent toegevoegd* als compacte lijst.
- **Zoeken**: vijf basisfilters (vak, klas, schooljaar, periode, type); overige filters onder **Meer filters**. Compacte lijstweergave (of tabel).
- **Detailpagina** compacter: kerngegevens op één regel, opmerkingen en versiegeschiedenis inklapbaar.
- "Ontbrekende metadata" kijkt nu naar vak, klas, periode, schooljaar, type en bestand.

### Opgelost
- `HEAD`-aanvragen (bv. `curl -I`) op API-routes gaven 405.
- README: datamappen eerst aanmaken op Synology (`mkdir -p data/mysql data/files`).

### Migratie
- `002_klassen_periodes.sql` loopt automatisch bij de start. Bestaande demo-installaties (`SEED_DEMO=1`) krijgen demoklassen en het demomateriaal wordt eraan gekoppeld.

## 1.0.0 — 2026-12-01

Eerste werkende versie.

### Toegevoegd
- **Aanmelden met Smartschool** (OAuth2) volgens de ICT-paspoortflow: zelfde omgevingsvariabelen (`SS_PLATFORM`, `SS_CLIENT_ID`, `SS_SECRET`, `SS_REDIRECT`, `SUPERADMIN_SSO_IDS`), koppeling op Smartschool-ID en daarna gebruikersnaam. Extra: `state`-controle en weigering van leerling-/ouderaccounts.
- **Lokale testaccounts** (`LOCAL_LOGIN=1`): `leerkracht` / `vtiz` en `nick` / `admin`.
- **Rollen**: leerkracht, vakgroepbeheerder (per vak) en beheerder, met strikte server-side autorisatie op elke API-route en download.
- **Proefwerkenbibliotheek**: detailfiche met metadata, bestanden, versiegeschiedenis, tags, opmerkingen en gebruikstips.
- **Uploadflow** met slepen/kiezen, verplichte velden, tags (keuzelijsten + vrije tags), privacywaarschuwing en verplichte bevestiging.
- **Zoeken en filteren** op schooljaar, vak, leerjaar, graad, richting, type, taal, thema/leerplandoel, tags, auteur, "nog in gebruik door" en status; sorteren op recent, meest gebruikt, schooljaar of alfabetisch; kaart- en tabelweergave.
- **"Ik gebruik dit nog"**: meerdere actieve gebruikers per materiaal, zichtbaar op de fiche, zelf aan/af te zetten.
- **Favorieten** en startpagina met recent, veelgebruikt, favorieten en eigen materiaal.
- **Vakgroeppagina** voor vakgroepbeheerders: te controleren uploads, concepten en onvolledige metadata.
- **Apart beheerportaal** op `/beheer` (aparte bundle, enkel geserveerd aan beheerders): dashboard, lijstbeheer, tags samenvoegen, gebruikers en rollen, controle, dubbele uploads, ongebruikt/verouderd materiaal, archief, prullenbak, archiefregels, auditlog en CSV-rapporten.
- **Veiligheid**: extensie-allowlist + controle van de bestandsinhoud, groottelimiet, HttpOnly-sessiecookie, CSRF-header, rate limiting, CSP en security headers, controle op e-mailadressen/rijksregisternummers in metadata.
- **Archiveren i.p.v. wissen**: verwijderen gaat naar een herstelbare prullenbak; definitief wissen enkel door een beheerder met overtikken van de titel.
- Docker Compose (app + MariaDB 10.11), migraties, demodata, back-up- en restorescripts, basistests.
- GitHub Actions: CI (build + tests tegen MariaDB) en release-image naar `ghcr.io/nickb-vtiz/proefwerkenarchief` met `APP_VERSION` voor het app-dashboard.
