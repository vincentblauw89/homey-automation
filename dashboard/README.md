# Home Control Center (Cloudflare Worker)

Dashboard en API voor Homey Pro, live op
https://homey-api.vincentblauw89.workers.dev/dashboard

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

## Endpoints

`/dashboard`, `/api/dashboard`, `/api/devices`, `/api/zones`, `/api/logic`,
`/api/homeys`, `/api/session`, `/api/action/*`, `/auth/login`, `/auth/callback`,
`/auth/status`, `/auth/logout`, `/cache/clear`.
