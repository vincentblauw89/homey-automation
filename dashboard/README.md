# Home Control Center (Cloudflare Worker)

Dashboard en API voor Homey Pro, live op
https://home.vincentblauw.nl/dashboard (custom domain; het oude workers.dev-adres werkt ook nog)

- `worker.js`: de volledige Worker (API, OAuth met Homey, Open-Meteo, en de dashboard-HTML).
- `wrangler.jsonc`: Cloudflare-configuratie (naam, KV-koppeling).

## Instellingen in Cloudflare

| Naam | Soort | Waar |
|---|---|---|
| `HOMEY_CLIENT_ID` | Secret | `wrangler secret put` of Cloudflare-dashboard |
| `HOMEY_CLIENT_SECRET` | Secret | `wrangler secret put` of Cloudflare-dashboard |
| `HOMEY_KV` | KV-namespace | ID in `wrangler.jsonc` |

Geheimen komen nooit in Git.

## Deployen

Tot nu toe is de Worker in de Cloudflare-editor bewerkt. Vanaf nu is deze map de bron:

1. Vul in `wrangler.jsonc` het KV-namespace-ID en de compatibility date in (zie de TODO's).
2. `cd dashboard && npx wrangler deploy`

Of plak `worker.js` in de Cloudflare-editor en klik op Deploy.

## Auto-kaart (V2.14)

Een Cron Trigger (`*/15 * * * *`) legt elke 15 minuten de stand van de ID.7 en de
Peblar vast in KV (`car_tracker_v1`, één sleutel, ca. 96 schrijfacties per dag).

- **Verbruik**: daling van het accuniveau buiten het laden x 77 kWh (bruikbare
  accu ID.7 Pro, `CAR.usableCapacityKwh`), gedeeld door de gereden km.
  Stilstandverbruik (voorverwarmen) telt mee.
- **Laden thuis**: de kWh-meter van de Peblar loopt op. Sessie klaar na 30 min stilstand.
  Toont + % in de accu en het laadrendement.
- **Laden onderweg**: accuniveau stijgt terwijl de Peblar stil staat. Telt niet als
  verbruik en wordt apart getoond.
- **Voorspeld bereik**: gewogen lineaire regressie van kWh/100 km per dag tegen de
  buitentemperatuur van de auto (laatste 120 dagen, vanaf 5 ritdagen van 10+ km),
  toegepast op de verwachte temperatuur van vandaag (Open-Meteo).

Geschiedenis: bij de eerste cron-run wordt 7 dagen Homey Insights ingelezen;
opnieuw met `/api/car/backfill` (vervangt de opgeslagen auto-data).

Controle: `/api/car/debug` toont welke Homey-capabilities gekoppeld zijn;
`/api/car/debug?sample=1` legt meteen een meting vast. `/api/car` geeft de samenvatting.

Bij deployen via de Cloudflare-editor: voeg de cron toe onder
Settings -> Triggers -> Cron Triggers.

## Cache (V2.15)

- Snelle cache (30 s): Cloudflare Cache API, kost geen KV-schrijfacties.
- Noodkopie in KV (`homey_dashboard_with_airzone_v1`): hooguit eens per 10 minuten,
  gebruikt als Homey tijdelijk onbereikbaar is (tot 15 minuten oud).
- `/cache/clear` wist beide.

## Afbeeldingen (V2.18)

Bronbestanden in `dashboard/assets/` (`house-bg.webp` achtergrond, `id7.webp` Auto-kaart).
Na vervangen: `node tools/embed-assets.js` en `ASSET_VERSION` in `worker.js` ophogen
(bijv. `v2`, ook in de CSS-URL's), zodat browsers de nieuwe versie laden.

## Energie en extra's (V2.22)

- Uurprijzen: EnergyZero (spot incl. btw) + energiebelasting 2026 + opslag
  (Zonneplan: `ENERGY.supplierMarkupKwh` 0,0199/kWh en `supplierMarkupM3` 0,08/m³ incl. btw).
- Cron houdt elke 15 min P1 (stroom/gas), Peblar en verwarming bij in `energy_tracker_v1`.
- Slim laden: `ENERGY.chargerKw` (11 kW) en `readyHour` (07:00) bepalen het venster.
- Reistijd: zet de secret `TOMTOM_API_KEY` (gratis key via developer.tomtom.com).
  Bestemmingen in `TRAVEL_DESTINATIONS`.
- Afvalkalender: HVC, adres in `WASTE`.
- Controle: `/api/energy/debug` (P1, verwarmingsapparaten, laadpaalbesturing, prijzen).

KV-schrijfacties per dag ca. 420 (dashboard 144, auto 96, energie 96, weer 48,
prijzen ~30, afval 2), onder de gratis 1.000.

## Endpoints

`/` (door naar `/dashboard`, of `/auth/login` als Homey niet gekoppeld is), `/status`, `/dashboard`, `/api/dashboard`, `/api/devices`, `/api/zones`, `/api/logic`,
`/api/homeys`, `/api/session`, `/api/car`, `/api/car/debug`, `/api/action/*`, `/auth/login`, `/auth/callback`,
`/auth/status`, `/auth/logout`, `/cache/clear`.
