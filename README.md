<p align="center">
  <img src="docs/images/logo.svg" width="88" height="88" alt="Curbtally logo: tally marks over a painted curb">
</p>

<h1 align="center">Curbtally</h1>

<p align="center">
  <strong>Volunteer parking counts that add up to a parking study.</strong><br>
  Inventory every block face once, walk count sweeps with a phone, and get hour-by-hour occupancy maps and a council-ready report.
</p>

<p align="center">
  <a href="https://github.com/lobojoel2003/Curbtally/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/lobojoel2003/Curbtally/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/lobojoel2003/Curbtally/actions/workflows/codeql.yml"><img alt="CodeQL" src="https://github.com/lobojoel2003/Curbtally/actions/workflows/codeql.yml/badge.svg"></a>
  <a href="https://github.com/lobojoel2003/Curbtally/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/lobojoel2003/Curbtally?sort=semver"></a>
  <a href="LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-blue"></a>
  <a href="https://creativecommons.org/licenses/by/4.0/"><img alt="Data: CC BY 4.0" src="https://img.shields.io/badge/data-CC%20BY%204.0-lightgrey"></a>
</p>

![The results dashboard for the demo study: an occupancy map of downtown Ames at the Saturday noon peak, key figures and plain-language findings](docs/images/dashboard.png)

---

## Why

Downtown parking fights run on impressions: merchants say there is nowhere to park while lots sit half empty. A real study counts how full each block is at each hour, but small towns cannot afford a consultant every few years.

[Main Street America](https://es.mainstreet.org/the-latest/news/main-spotlight-understanding-the-parking-debate) calls data collection "the most important factor" in judging a parking problem, and tells local programs to inventory every space by hand and repeat the counts every two to three years. The [Parking Reform Network](https://parkingreform.org/) tracks more than 6,000 places that have reformed parking rules, and each change starts with a council debate that real counts would inform.

Curbtally lets a Main Street program, a planning office or a few neighbours run the same occupancy study a consultant would, and publish the numbers so anyone can check them.

## What it does

|                        |                                                                                                                                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Draw and inventory** | Outline the study area on an OpenStreetMap base and trace each block face and lot once. Record spaces, time limits, accessible stalls, pricing, and who owns each lot. Unmarked curbs get a capacity estimate from their measured length. Import existing curb data as GeoJSON. |
| **Schedule sweeps**    | Pick count days and start times (say every two hours from 8 AM to 6 PM on a Thursday and a Saturday), in the study's own time zone. Group them into periods to compare before and after a rule change.                                                                          |
| **Count offline**      | Volunteers open a link, walk their route and tap plus or minus per block face. Every tap is saved on the phone first and syncs when there is signal; if two people count the same face, the later count wins.                                                                   |
| **Hour-by-hour maps**  | Scrub or play through the day and watch each block face fill up. Click any face for its numbers. A heat table shows every face in every sweep.                                                                                                                                  |
| **Peak-hour summary**  | Peak occupancy, empty spaces at the peak (added up face by face, so an overfull block never hides an empty one), faces at or over the 85% target, and breakdowns by type of parking and time limit, with findings written out in plain language.                                |
| **Council-ready PDF**  | A printable report with the key findings, the peak-hour map, occupancy through the day, breakdowns, the method in plain language, limitations, and an appendix of every block face.                                                                                             |
| **Before and after**   | Compare periods: change maps, time-of-day overlays and the faces that moved most.                                                                                                                                                                                               |
| **Open data**          | CSV and GeoJSON exports under CC BY 4.0. Volunteer names are never published.                                                                                                                                                                                                   |

## Screenshots

<table>
  <tr>
    <td width="66%"><img src="docs/images/inventory.png" alt="Inventory editor with a block face selected on Main Street and its form open"></td>
    <td width="17%"><img src="docs/images/count-phone.png" alt="Count screen on a phone with plus and minus buttons per block face"></td>
    <td width="17%"><img src="docs/images/count-phone-map.png" alt="Count map on a phone: counted faces in blue, faces still to count as yellow dashes"></td>
  </tr>
  <tr>
    <td><em>Inventory: trace a face along the curb; capacity is estimated from its length.</em></td>
    <td colspan="2"><em>Counting on a phone, list and map. Works without signal.</em></td>
  </tr>
</table>

<img src="docs/images/results-detail.png" alt="Occupancy through the day for two count days, breakdowns at the peak, and a heat table of every block face in every sweep">

<table>
  <tr>
    <td width="50%"><img src="docs/images/before-after.png" alt="Before and after view: faces that emptied in blue, faces that filled in red"></td>
    <td width="50%"><img src="docs/images/sweeps.png" alt="Sweep scheduler with periods, days and per-sweep progress"></td>
  </tr>
  <tr>
    <td><em>Before and after: a year later, the city lots filled and Main Street eased.</em></td>
    <td><em>Schedule sweeps and follow each one's progress.</em></td>
  </tr>
</table>

**The PDF report** (cover with findings, peak-hour map, before-and-after page):

![Three pages of the generated PDF report](docs/images/report.png)

> The demo study follows real downtown streets in Ames, Iowa, traced from OpenStreetMap, but **every count in it is simulated**. It is labelled as such in the app and on every page of its report.

## Quick start

### With Docker (recommended)

```bash
git clone https://github.com/lobojoel2003/Curbtally.git
```

```bash
cd Curbtally && docker compose up -d
```

Open <http://localhost:3000>. The compose file starts Postgres with PostGIS, runs the migrations and seeds the demo study. Or run the published image against your own PostGIS database:

```bash
docker run -p 3000:3000 -e DATABASE_URL=postgres://user:pass@host:5432/curbtally -e ORIGIN=https://parking.example.org ghcr.io/lobojoel2003/curbtally:latest
```

### From source

You need Node.js 22 and Postgres 14+ with the PostGIS extension.

```bash
npm ci
```

```bash
cp .env.example .env
```

```bash
npm run migrate && npm run seed:demo
```

```bash
npm run dev
```

## How a study works

1. **Start a study** at `/new`. There are no accounts: you get an **organizer link** (full control, stored only as a hash) and a **volunteer link** (enter counts, see results). Keep the first, share the second.
2. **Inventory.** Draw the study area, then add each block face (one side of one street between two cross streets) along its curb, and each off-street lot. The list order is the walking order volunteers see; a route label splits the walk between people.
3. **Schedule sweeps** in the Sweeps tab. Lock a sweep once it is done so nothing changes afterwards.
4. **Count.** Volunteers open their link on a phone, pick the sweep, put in their name and walk. Counts sync on their own.
5. **Publish** the study in Settings when you are ready; results, the report and the open data then become public at the study's address.

The full method, with definitions, is in the app at `/method` and in every report.

### Definitions

| Term         | Meaning                                                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Occupancy    | Parked vehicles divided by legal spaces, over the faces and lots counted in a sweep.                                           |
| Coverage     | Share of the inventory's spaces counted in a sweep. Sweeps under 80% coverage are shown but kept out of the peak and averages. |
| Peak         | The sweep with the highest overall occupancy.                                                                                  |
| Target       | 85% by default, the common rule of thumb for practical capacity. Configurable per study.                                       |
| Empty spaces | Summed face by face: `max(0, spaces − parked)`.                                                                                |

## Architecture

```mermaid
flowchart LR
  subgraph Phone or browser
    UI[SvelteKit pages<br/>MapLibre maps]
    SW[Service worker<br/>app shell, pages, tiles]
    IDB[(IndexedDB outbox<br/>pending counts)]
    UI <--> IDB
    UI --- SW
  end
  UI -- JSON API, cookies per study --> API[SvelteKit server<br/>Node adapter]
  API --> DB[(Postgres + PostGIS)]
  API --> PDF[PDF report<br/>pdfkit, vector maps]
  API --> OD[CSV and GeoJSON<br/>CC BY 4.0]
  UI -. tiles .-> OSM[OpenStreetMap<br/>tile server]
```

- **SvelteKit 2 + Svelte 5** with the Node adapter; one process serves pages, the JSON API, the PDF report and exports.
- **MapLibre GL** draws a desaturated OpenStreetMap raster basemap with the inventory on top. A small built-in sketch tool handles drawing and vertex editing.
- **Postgres + PostGIS** stores geometry (`LineString` for curbs, `Polygon` for lots), validates it (`ST_IsValid`) and measures curb length and lot area on the spheroid.
- **Offline first**: the service worker precaches the app and keeps study pages and map tiles seen online; counts go to an IndexedDB outbox and sync with last-write-wins on `counted_at`, so devices can upload in any order and retries are safe.
- **Analysis** (`src/lib/analysis.ts`) is a set of pure functions shared by the dashboard and the PDF, so the screen and the report always agree.
- **Access** uses capability links: 192-bit keys in an httpOnly, SameSite cookie per study (or a `Bearer` header). Cross-site writes are refused and a strict Content Security Policy is set.

```
src/
  lib/
    analysis.ts       occupancy per sweep, peak, profiles, before/after
    findings.ts       plain-language findings built from those numbers
    offline/          IndexedDB outbox and merge rules
    map/              MapLibre layers and the sketch tool
    server/           repository (SQL), access, PDF report, exports
  routes/             pages and the JSON API (/api/...)
db/migrations/        SQL migrations, applied in order
scripts/              migrate, seed the demo, screenshots
tests/                fixtures, PostGIS integration tests, Playwright
```

The JSON API is documented in [docs/api.md](docs/api.md).

## Configuration

| Variable                  | Default                      | Purpose                                                                             |
| ------------------------- | ---------------------------- | ----------------------------------------------------------------------------------- |
| `DATABASE_URL`            | (required)                   | Postgres connection string. The database needs the PostGIS extension available.     |
| `ORIGIN`                  |                              | Public URL of the app, e.g. `https://parking.example.org`. Required behind a proxy. |
| `PORT` / `HOST`           | `3000` / `0.0.0.0`           | Where the Node server listens.                                                      |
| `COOKIE_SECURE`           | `false`                      | Set `true` behind HTTPS (also inferred from an `https:` origin).                    |
| `PUBLIC_TILE_URL`         | OpenStreetMap                | Raster tile template, `{z}/{x}/{y}`.                                                |
| `PUBLIC_TILE_ATTRIBUTION` | © OpenStreetMap contributors | Attribution shown on maps.                                                          |
| `PUBLIC_MAP_STYLE_URL`    |                              | A full MapLibre style URL; wins over the tile settings.                             |
| `PUBLIC_GEOCODER_URL`     | Nominatim                    | Place search used to jump to a town in the inventory editor.                        |
| `RUN_MIGRATIONS`          | `true`                       | Docker only: apply migrations on start.                                             |
| `SEED_DEMO`               | `false`                      | Docker only: (re)create the demo study on start.                                    |
| `DATABASE_POOL_MAX`       | `10`                         | Connection pool size.                                                               |

> **Basemap usage.** The default tiles come from the OpenStreetMap Foundation's servers, which are fine for small studies under their [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). For heavier use, point `PUBLIC_TILE_URL` or `PUBLIC_MAP_STYLE_URL` at your own or a commercial tile service.

## Development

```bash
npm run dev            # dev server on :5173
```

```bash
npm run lint           # Prettier and ESLint
```

```bash
npm run check          # svelte-check (TypeScript)
```

```bash
npm test               # unit tests, plus PostGIS tests when TEST_DATABASE_URL is set
```

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/curbtally_test npm run test:coverage
```

```bash
npm run build && DATABASE_URL=postgres://postgres:postgres@localhost:5432/curbtally_test npm run test:e2e
```

The Playwright suite creates a study, draws a block face and a lot on the map, schedules sweeps, counts on a phone-sized browser, drops the network mid-sweep and checks that the count syncs when it returns, then checks the results, report, exports and privacy. Tiles and place search are stubbed, so it needs no network.

`npm run screenshots` regenerates the images in `docs/images` from a running instance.

## Versioning and releases

Curbtally follows [Semantic Versioning](https://semver.org/) and keeps a [changelog](CHANGELOG.md).

- Every build carries its **version**, a **build number** (the CI run number) and the **commit**. They appear in the footer, in `GET /api/health`, in the PDF metadata and in the Docker image labels.
- Pushing a tag `vX.Y.Z` runs the [release workflow](.github/workflows/release.yml): it checks the tag matches `package.json` and the changelog, runs the full CI, builds a Node bundle (`curbtally-X.Y.Z.tar.gz` with SHA-256 checksums), publishes a multi-arch Docker image to GHCR with provenance and an SBOM, and creates the GitHub release with notes from the changelog.
- Images are tagged `X.Y.Z`, `X.Y`, `X`, `latest` and `build-N`.

To cut a release:

```bash
npm version minor --no-git-tag-version
```

Then move the `Unreleased` notes in `CHANGELOG.md` under the new version, commit, and tag:

```bash
git tag -a v1.1.0 -m "Curbtally v1.1.0" && git push origin main --follow-tags
```

## Data and licences

- **Software:** [GNU Affero General Public License v3.0 or later](LICENSE). If you run a modified Curbtally for others, share your changes.
- **Published counts and inventories:** [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). Exports carry the licence and attribution.
- **Map data:** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Geometry traced from the OpenStreetMap basemap derives from OpenStreetMap data, available under the Open Database License.
- **Privacy:** volunteer names are stored so organizers can follow up, but they are never shown publicly or exported.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and [SECURITY.md](SECURITY.md) to report a vulnerability privately.
