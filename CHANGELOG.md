# Changelog

All notable changes to the Homey production automation are documented here.

## Home Control Center - 2.23.0 - 2026-12-14

### Changed

- `https://home.vincentblauw.nl/` stuurt direct door naar `/dashboard` als Homey
  gekoppeld is, anders naar `/auth/login` (302, niet gecachet). Cloudflare Access
  blijft daarvoor de eerste inlogstap.
- Na inloggen bij Homey (`/auth/callback`) meteen door naar het dashboard in plaats
  van een tekstpagina.
- Het oude overzicht (OAuth-status en endpoints) staat nu op `/status`.

## Home Control Center - 2.22.0 - 2026-12-13

### Added

- Energie: dynamische uurprijzen (EnergyZero + energiebelasting 2026 + opslag),
  kosten van stroom, gas en thuisladen per dag en maand (cron elke 15 min,
  KV `energy_tracker_v1`), prijsgrafiek vandaag/morgen.
- Slim laden: goedkoopste aaneengesloten venster tot 07:00 voor laden tot de
  laadlimiet; knop "Plan laden" pauzeert de Peblar en de cron start hem in het
  venster (`evcharger_charging`). Annuleren geeft de laadpaal weer vrij.
- Aandacht: lege batterijen (<= 20 %, auto uitgezonderd), offline apparaten en de
  Homey-tijdlijn.
- Verwarming: kosten per ruimte (gemeten vermogen x uurprijs).
- Buienradar: neerslag komende 2 uur in de weerkaart.
- Afvalkalender (HVC) en reistijd naar werk (TomTom, met file) als pills in de kop.
- Endpoints `/api/energy/debug` en `POST /api/action/smart-charge`.

### Changed

- Kaart "Live verbruik" opgegaan in de nieuwe kaart "Energie".

## Home Control Center - 2.21.0 - 2026-12-13

### Changed

- Status-pills (Thuis, klimaatstatus, verlichting) staan in de kop naast de titel;
  op smallere schermen eronder.

### Fixed

- Grafiek "Komende 24 uur" leeg direct na deploy: de weercache van vóór V2.20 had
  geen uurdata. Cachesleutel naar `open_meteo_hoorn_1625rc_v2`.

## Home Control Center - 2.20.0 - 2026-12-13

### Changed

- Snelknoppen alleen nog in het hamburgermenu (ook op desktop), als paneel rechtsboven;
  sluit met Esc of door ernaast te klikken.
- Geen lege ruimte meer in de bovenste kaarten: de temperatuurgrafiek vult de
  Klimaat-kaart en de Weer-kaart heeft een grafiek van de komende 24 uur
  (temperatuur en kans op neerslag).
- Auto: temperatuurtrend pas vanaf 10 ritdagen, 5 °C spreiding en R² >= 0,2;
  daarvoor rekent het voorspelde bereik met het gemeten gewogen gemiddelde
  (stippellijn in de grafiek).

## Home Control Center - 2.19.0 - 2026-12-13

### Changed

- Nieuwe indeling: bovenaan Klimaat woonkamer (met temperatuurverloop), Weer en Auto.
  Bediening, statusregel, Energie, Verlichting, Aanwezigheid, Airzone en
  Automatisering staan daaronder. Op mobiel: Weer, Auto, Klimaat; het menu met
  snelknoppen opent als overlay bovenin.
- Grafiek met het temperatuurverloop van de woonkamer en de comfortlijn.

### Added

- Auto: geschiedenis uit Homey Insights (accuniveau, kilometerstand, bereik,
  buitentemperatuur, Peblar-meter) wordt bij de eerste cron-run ingelezen, zodat het
  verbruik niet pas vanaf de eerste meting begint. Handmatig: `/api/car/backfill`
  (optioneel `?resolution=last14Days`).

### Fixed

- Thuislaadbeurt werd bij weinig meetpunten in tweeën geknipt (stilstand nu 60 min).
- Accuniveau dat na thuisladen later bijwerkt, werd als laden onderweg gezien
  (nu 3 uur speling na thuisladen).

## Home Control Center - 2.18.0 - 2026-12-13

### Added

- Foto van het huis als achtergrond (donker overlay, kaarten iets transparanter
  met blur zodat alles leesbaar blijft) en de ID.7 als banner in de Auto-kaart.
- Afbeeldingen staan in `dashboard/assets/` (kenteken onleesbaar gemaakt) en worden
  met `node tools/embed-assets.js` als base64 in `worker.js` gezet; de Worker serveert
  ze op `/assets/v1/...` met een jaar browsercache.

## Home Control Center - 2.17.0 - 2026-12-13

### Changed

- Auto-kaart toont direct bruikbare waarden zolang het model nog leert:
  verbruik en bereik bij laadlimiet afgeleid uit bereik/accu% van de auto (met ~).
- Nieuwe regel met kilometerstand, buitentemperatuur en tijdstip van de autodata.
- Lege velden leggen uit waarop ze wachten (aantal metingen, eerste rit).

## Home Control Center - 2.16.0 - 2026-12-13

### Changed

- Dashboard draait op https://home.vincentblauw.nl (custom domain van de Worker).
- Homey OAuth-callback is nu `https://home.vincentblauw.nl/auth/callback`;
  `/auth/login` via het workers.dev-adres stuurt eerst door naar het nieuwe adres.

## Home Control Center - 2.15.0 - 2026-12-13

### Changed

- Dashboardcache zuiniger: de snelle cache (30 s) staat nu in de Cloudflare Cache API
  in plaats van KV. KV is alleen nog een noodkopie, hooguit eens per 10 minuten
  geschreven (max. 144 per dag in plaats van 2.880 bij een dashboard dat de hele dag open staat).
- Quick actions wissen alleen de snelle cache; geen KV-delete meer per actie.
- Totaal KV-schrijfacties per dag nu ca. 290 (dashboard 144, weer 48, auto 96),
  ruim onder de gratis limiet van 1.000.

## Home Control Center - 2.14.0 - 2026-12-12

### Added

- Auto-kaart: voorspeld bereik bij de temperatuur van vandaag, accuniveau,
  verbruik vandaag en gemiddeld over 7 en 30 dagen, laatste laadbeurt (thuis of
  onderweg) met bereik erna, en een grafiek van verbruik tegen buitentemperatuur.
- Cron Trigger elke 15 minuten die ID.7 en Peblar vastlegt in KV.
- Laden onderweg wordt herkend (accuniveau stijgt, Peblar staat stil) en niet als
  verbruik geteld.
- Endpoints `/api/car` en `/api/car/debug` (met `?sample=1`).

## Home Control Center - 2.13.0 - 2026-12-12

### Added

- Cloudflare Worker `homey-api` (dashboard V2.13) onder versiebeheer gebracht in
  `dashboard/`, ongewijzigd overgenomen uit de Cloudflare-editor.
- `dashboard/wrangler.jsonc` voor deployen met `npx wrangler deploy`
  (KV-namespace-ID en compatibility date nog invullen).

## KPN Radio - 1.2.0 - 2026-12-12

### Fixed

- Home als voortoets verwijderd: het startscherm negeert zendernummers.
- Voortoets kiesbaar via het argument ("810 back", "810 ok", "810 geen") en
  `CFG.testArgument` om in de editor te testen.

## KPN Radio - 1.1.0 - 2026-12-12

### Fixed

- Eerst Home sturen (1,2 s wachten) zodat de melding "Verder met live tv kijken?"
  sluit; daarna pas het zendernummer. Instelbaar via `preKeys`/`preWaitMs`.

## KPN Radio - 1.0.0 - 2026-12-12

### Added

- Nieuw script `scripts/media/kpn-radio.js`: stuurt het KPN TV+ kastje (DIW7022)
  via de Homey Android TV-app snel naar een radiozender. De cijfers gaan direct
  na elkaar (150 ms), omdat losse flowkaarten te traag zijn voor de zenderinvoer.
- Argument: zendernummer (standaard 810). Vindt het apparaat zelf.

## Nuki Oppasherkenning - 1.2.0 - 2026-12-03

### Fixed

- Het verzamel-endpoint `/smartlock/log` gaf 0 regels terug. Het script haalt
  nu eerst de sloten op (`/smartlock`) en daarna per slot het log.
- `diagnose` toont welke sloten het token ziet en vergelijkt beide endpoints.

## Nuki Oppasherkenning - 1.1.0 - 2026-12-03

### Added

- Argument `diagnose`: toont de laatste 8 logregels van Nuki Web (tijd, leeftijd,
  naam, action/trigger/source), zonder iets te schakelen.
- Vindt het script geen recente ontgrendeling, dan logt het de laatst bekende
  ontgrendeling met naam en leeftijd.

## Nuki Oppasherkenning - 1.0.0 - 2026-12-03

### Added

- Nieuw script `scripts/security/nuki-oppas.js`: wordt de voordeur ontgrendeld
  met de keypadcode van Gradarieke, Carla of Warda, dan gaat de Killswitch
  (oppasmodus) automatisch aan, met een timeline-melding.
- Leest wie ontgrendelde uit het activiteitenlog van Nuki Web, omdat de
  Matter-koppeling van de Smart Lock Ultra dat niet meldt.
- Probeert drie keer met 6 s ertussen; een tweede run na 1 minuut vangt een
  trage Nuki Web-synchronisatie op. Een logregel wordt maar één keer verwerkt.

### Requires

- Nuki Web actief voor de Smart Lock Ultra en een Nuki Web API-token.
- Homey Logic tekstvariabele `Nuki API token`.
- Flow: Smart Lock Ultra ontgrendeld → dit script, en na 1 minuut nogmaals.
## Central Lighting Controller - 11.5.0 - 2026-12-03

### Added

- Handmatige override beneden. Verander je zelf het licht in woonkamer,
  eetkamer of keuken (bijvoorbeeld een Hue-scène als Focus), dan blijft het
  script van de verlichting beneden af. Hal en buiten blijven geregeld.
- De override stopt als alle lampen beneden uit zijn, bij Slapen, als niemand
  meer thuis is, bij Vakantie, als Koken wijzigt of na maximaal 4 uur.
- Herkenning op aan/uit en helderheid (≥ 15%) van 13 Hue-lampen beneden; na een
  eigen schakelactie wacht het script 90 s voor een nieuwe referentie.
- Timeline: "✋ Beneden handmatig" en "↩️ Beneden weer automatisch (reden)".

## Central Lighting Controller - 11.4.0 - 2026-11-26

### Added

- Thuiskomst via het Nuki-slot: nieuw scriptargument `arrival`. Wordt de
  voordeur ontgrendeld terwijl Homey nog denkt dat niemand thuis is, dan gaat
  de verlichting direct naar de normale stand in plaats van te wachten op
  Smart Presence (wifi), die vaak 30 s tot enkele minuten later reageert.
- De aangenomen aanwezigheid geldt maximaal 10 minuten of tot Homey-aanwezigheid
  het bevestigt; zonder bevestiging gaat de volgende run terug naar afwezig.
- Bij Vakantie of als er al iemand thuis is doet `arrival` niets extra's.
- Timeline-item "🔑 Thuiskomst (slot)".

### Requires

- Flow: Nuki Smart Lock ontgrendeld → HomeyScript centrale verlichting met
  argument `arrival`, plus na 11 minuten nog een gewone run (`evaluate`).

## Airzone Controller - 2.4.0 - 2026-11-26

### Added

- Override ook 's avonds en 's nachts, tijdens het programma van een zone.
  Verander je het doel van een zone die aan staat met minstens 0,5 °C, of zet
  je een zone aan die het script uit liet, dan blijft het script van die zone
  af. Zo kun je 's nachts warmer zetten zonder dat het script de zone bij
  17,2 °C uitzet of het doel terugzet naar 17 °C.

### Changed

- Een override loopt nu tot het eerstvolgende schakelmoment van de zone:
  Master 18:00/06:00, Abel en Hugo 18:00/07:30, Badkamer 18:00/21:30/06:00/07:30.
  Overdag gedraagt het zich dus als in 2.3 (tot 18:00, badkamer 's nachts tot
  06:00).
- Timeline-melding noemt het nieuwe doel en de eindtijd, bijvoorbeeld
  "Abel handmatig op 19.0 °C gezet (was 17.0 °C); override tot 07:30".
- Lopende overrides uit 2.3 worden automatisch overgenomen.

## Eurom Werkkamers Controller - 1.4.0 - 2026-12-14

### Fixed

- Sensor werd onterecht als "weg" gezien ("xx min geen update"): Homey werkt
  `lastUpdated` alleen bij als de waarde verandert, dus bij een stabiele
  temperatuur verliep de 45-minutengrens. Nu telt de meest recente update van
  temperatuur, luchtvochtigheid of batterij, en is de sensor pas na 3 uur zonder
  enige update weg.
- Ochtendverwarming (04:00, werkkamer boven) werd overgeslagen bij een verouderde
  sensor. Nu wordt de laatste plausibele waarde gebruikt; zonder waarde gaat de
  convector aan op zijn eigen thermostaat.

## Eurom Werkkamers Controller - 1.3.1 - 2026-11-25

### Fixed

- Convectoren gingen na uitzetten steeds vanzelf weer aan: na handmatig uit,
  na de failsafe om 17:00/21:00 en na het einde van de ochtendverwarming (05:50).
  Oorzaak: het script zette direct na het uitzetten het oude setpoint terug, en
  een setpoint-wijziging zet de Eurom weer aan. De volgende run zag een
  convector die aan stond en startte een nieuwe sessie (ook het
  infraroodpaneel ging dan weer aan).
- Het script schrijft nooit meer een setpoint naar een convector die uit staat.
- Zet het script de convector zelf uit (failsafe, einde ochtend), dan eerst het
  oude setpoint terug terwijl hij nog aan staat, daarna pas uit.
- Zet je hem zelf uit, dan wordt het oude setpoint onthouden en bij de
  volgende start als "oud setpoint" gebruikt; de convector blijft onaangeroerd.

## Eurom Werkkamers Controller - 1.3.0 - 2026-11-25

### Added

- Infrarood-booster werkkamer beneden: het Eurom Mon Soleil DSP 770-paneel
  (770 W) helpt bij het opwarmen naast de convector van 1500 W, alleen zolang
  de convector aan staat. Aan bij ≥ 1,5 °C tekort, uit bij ≤ 0,5 °C.
- Het script zet het paneel alleen uit als het script het aanzette; zelf
  uitzetten tijdens een booster blijft gerespecteerd tot de convector uit gaat.
- Failsafe 17:00/21:00, convector uit en sensoruitval zetten de booster uit.

## Eurom Werkkamers Controller - 1.2.0 - 2026-11-25

### Added

- Ochtendverwarming werkkamer boven (sporten): om 04:00 lokale tijd eenmalig
  controleren; kamer < 12 °C en convector uit → convector aan met doel 19 °C.
  Om 05:50 weer uit, alleen als het script hem aanzette. Zelf uitzetten stopt
  de ochtendverwarming. Venster van 15 minuten voor gemiste runs.

## Eurom Werkkamers Controller - 1.1.0 - 2026-11-25

### Added

- Failsafe om 17:00 en 21:00 lokale tijd (Europe/Amsterdam; zomer- en
  wintertijd automatisch): beide convectoren uit als ze aan staan, oude
  setpoint terug, één timeline-melding per kamer.
- Elk moment één keer per dag binnen een venster van 15 minuten (vangt een
  gemiste run op). Na de failsafe weer handmatig aanzetten blijft gerespecteerd
  tot het volgende moment. Mislukt het uitzetten, dan volgende minuut opnieuw.

## Eurom Werkkamers Controller - 1.0.0 - 2026-11-25

### Added

- Slimme regeling voor de Eurom-convectoren in de werkkamer boven en beneden,
  op basis van de Sonoff SNZB-02P-sensoren in die kamers.
- Handmatig starten: alleen actief zolang de convector aan staat. Uitzetten
  stopt de regeling en zet het oorspronkelijke setpoint terug.
- Tijdsproportionele PI-regeling (cyclus 10 min) via het setpoint van de
  interne thermostaat (warmen = comfort + 4 °C, pauze = 5 °C). Het script
  schakelt de convector nooit zelf aan of uit.
- Fallback op de eigen thermostaat (comfortsetpoint) bij een sensor zonder
  update > 45 min.
- Comfort per kamer 20,5 °C, optioneel via getal-variabele
  "Werkkamer boven doel" / "Werkkamer beneden doel".
- State in HomeyScript global storage; geen extra variabelen nodig.

## Sensibo Climate Controller - 14.3.0 - 2026-11-24

### Fixed

- Verwarmingsfan uit 14.2 schakelde te vroeg terug (quiet al bij 20,55 °C) en
  wachtte daarna 10 min voor hij weer omhoog mocht. Bij vorst (24 nov 05:30–10:00,
  buiten −1 tot −2 °C) schommelde de kamer daardoor in golven van ±35 min tussen
  19,8 en 20,55 °C (gem. 20,23 °C; 24 % van de tijd onder 20,0 °C).
- Nieuwe grenzen (dag, comfort 20,7): medium ≤ 20,5 (terug > 20,6), low ≤ 20,6
  (quiet pas > 20,8). Omhoog direct, omlaag pas na 15 min.
- Bij buiten < 0 °C geen quiet zolang de kamer onder comfort + 0,3 °C is.

Modulatie, minimale uit-tijd, afwezigheidsvertraging en rustige timeline uit 14.2
blijven ongewijzigd.

## Sensibo Climate Controller - 14.2.0 - 2026-11-23

### Changed (alleen verwarmen)

- Modulerend verwarmen: waar v14.1 overdag op 21,0 °C uitschakelde, zakt het
  setpoint nu stapsgewijs (22 → 21 → 20, minimaal 15 min per stap omlaag).
  Uitschakelen pas boven 21,5 °C (`day.heatStop` 21,0 → 21,5).
  's Nachts (setpoint 18 = comfort) verandert er niets.
- Minimale uit-tijd van 20 minuten na het bereiken van het verwarmingsdoel,
  tenzij de kamer onder heatStart − 0,5 °C komt.
- Verwarmingsfan: grenzen medium ≥ 0,4 °C / low ≥ 0,15 °C tekort (was 0,2 / 0,1),
  hysterese 0,1 °C en minimaal 10 minuten tussen wisselingen
  (direct omhoog bij ≥ 0,5 °C tekort).
- Afwezigheidsvertraging: pas na 20 minuten niemand thuis naar AWAY.
- Timeline alleen bij aan/uit- en moduswissels; setpoint- en fanbijsturing
  staan alleen in het log (`timelineQuietAdjustments`).

### Aanleiding

Timeline 21–23 nov: overdag uit op 21,1 °C en na 17–51 min weer aan;
69 fanwissels in twee dagen (19 binnen 10 min); airco 5 min uit bij kort weg.

## Central Lighting Controller - 11.3.0 - 2026-11-23

### Fixed

- Killswitch (oppasmodus) werkte niet als niemand thuis was. Het script ging
  dan altijd naar de afwezigheidsregeling, die bij een actieve Killswitch
  alleen "geblokkeerd" logde en niets deed. De verlichting bleef daardoor in
  de afwezigheidsstand (gedimde keuken, hal nacht) of uit. Nu draait met de
  Killswitch aan de normale binnenregeling, alsof er iemand thuis is.
- Logtijden staan nu in Nederlandse tijd in plaats van UTC (alleen weergave;
  de regeling zelf gebruikt geen kloktijd).

## Airzone Controller - 2.3.0 - 2026-11-23

### Added

- Handmatige override in de winterregeling voor Master, Abel, Hugo en Badkamer.
  Zet je een zone buiten zijn programma zelf aan (thermostaat of Airzone-app),
  dan laat het script die zone met rust.
- Override eindigt automatisch zodra het programma van de zone start
  (Master/Abel/Hugo 18:00; Badkamer 06:00 of 18:00), als de zone handmatig
  wordt uitgezet, na maximaal 24 uur, of bij vakantie/zomer.
- Timeline-meldingen bij start en einde van een override.

### Requires

- Homey Logic tekstvariabele `Airzone override state` (mag leeg zijn).
  Ontbreekt die, dan werkt het script als v2.2 zonder override.

## Production Baseline - 2026-11-23

### Sensibo Climate Controller - 14.1.0

- Initial production baseline
- Sensibo API key externalized to Homey Logic
- Predictive climate control
- Comfort Boost
- Presence-aware control
- Vacation protection
- Sliding-door protection
- Cold protection

### Airzone Controller - 2.2.0

- Initial production baseline

### Central Lighting Controller - 11.2.0

- Initial production baseline
