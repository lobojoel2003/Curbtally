# Curbtally JSON API

All endpoints live under the same origin as the app and speak JSON. Errors come back as `{"message": "..."}` with a 4xx or 5xx status.

## Authentication

A study is opened with a **key**, sent either as the study's httpOnly cookie (set by visiting `/s/{slug}/k/{key}`) or as a header:

```
Authorization: Bearer {key}
```

| Role      | Key                   | Can                                |
| --------- | --------------------- | ---------------------------------- |
| organizer | organizer key         | everything                         |
| volunteer | volunteer key         | read the study, enter counts       |
| viewer    | none, study published | read the study, report and exports |

Cross-site requests that change data are refused.

## Health

`GET /api/health` returns `200` with `{status, database, version, buildNumber, commit, builtAt}`, or `503` when the database is unreachable.

## Studies

| Method   | Path                 | Role      | Body                                                                                                  |
| -------- | -------------------- | --------- | ----------------------------------------------------------------------------------------------------- |
| `POST`   | `/api/studies`       | anyone    | `{name, place, timezone, organization?, description?}`                                                |
| `GET`    | `/api/s/{slug}`      | viewer    | returns `{study, facilities, periods, sweeps, counts, role}`                                          |
| `PATCH`  | `/api/s/{slug}`      | organizer | any of `{name, place, organization, description, timezone, targetOccupancy, stallLengthM, published}` |
| `DELETE` | `/api/s/{slug}`      | organizer |                                                                                                       |
| `PUT`    | `/api/s/{slug}/area` | organizer | `{area: GeoJSON Polygon or null}`                                                                     |
| `POST`   | `/api/s/{slug}/keys` | organizer | `{which: "organizer" or "volunteer"}`, returns the new key once                                       |

`POST /api/studies` returns `201` with `{study, organizerKey, volunteerKey, organizerLink, volunteerLink}`.

## Facilities (block faces and lots)

| Method   | Path                              | Role      | Body                                     |
| -------- | --------------------------------- | --------- | ---------------------------------------- |
| `GET`    | `/api/s/{slug}/facilities`        | viewer    |                                          |
| `POST`   | `/api/s/{slug}/facilities`        | organizer | facility                                 |
| `PATCH`  | `/api/s/{slug}/facilities/{id}`   | organizer | any facility field except `kind`         |
| `DELETE` | `/api/s/{slug}/facilities/{id}`   | organizer |                                          |
| `PUT`    | `/api/s/{slug}/facilities/order`  | organizer | `{ids: [...]}`, the walking order        |
| `POST`   | `/api/s/{slug}/facilities/import` | organizer | a GeoJSON FeatureCollection (up to 5 MB) |

A facility:

```json
{
  "kind": "curb",
  "label": "Main St, north side, 1st Ave to 2nd Ave",
  "street": "Main St",
  "side": "N",
  "crossFrom": "1st Ave",
  "crossTo": "2nd Ave",
  "geom": {
    "type": "LineString",
    "coordinates": [
      [-93.615, 42.0255],
      [-93.6135, 42.0255]
    ]
  },
  "spaces": 18,
  "accessibleSpaces": 1,
  "timeLimitMinutes": 120,
  "pricing": "free",
  "access": "public",
  "owner": "",
  "route": "A",
  "notes": ""
}
```

Curbs are `LineString`s and lots are `Polygon`s; self-intersecting shapes are refused. Responses add `id`, `position`, `lengthM` (curbs) and `areaM2` (lots), measured by PostGIS.

The importer recognises common property names (`name`, `capacity`, `stalls`, `time_limit`, `operator`, `zone` and others), accepts time limits such as `"2 hr"` or `"90 min"`, and estimates capacity from length or area when it is missing.

## Periods and sweeps

| Method   | Path                         | Role      | Body                                                             |
| -------- | ---------------------------- | --------- | ---------------------------------------------------------------- |
| `POST`   | `/api/s/{slug}/periods`      | organizer | `{name, description?}`                                           |
| `PATCH`  | `/api/s/{slug}/periods/{id}` | organizer | `{name?, description?, position?}`                               |
| `DELETE` | `/api/s/{slug}/periods/{id}` | organizer | deletes its sweeps and counts; a study keeps at least one period |
| `POST`   | `/api/s/{slug}/sweeps`       | organizer | `{periodId, date: "YYYY-MM-DD", times: ["08:00", "10:00"]}`      |
| `PATCH`  | `/api/s/{slug}/sweeps/{id}`  | organizer | `{locked?, note?, periodId?}`                                    |
| `DELETE` | `/api/s/{slug}/sweeps/{id}`  | organizer |                                                                  |

Sweep times are wall-clock times in the study's time zone; existing sweeps at the same time are skipped.

## Counts

| Method | Path                              | Role      | Body                          |
| ------ | --------------------------------- | --------- | ----------------------------- |
| `GET`  | `/api/s/{slug}/counts?sweep={id}` | viewer    |                               |
| `POST` | `/api/s/{slug}/counts`            | volunteer | `{counts: [...]}`, up to 1000 |

```json
{
  "counts": [
    {
      "sweepId": "…",
      "facilityId": "…",
      "occupied": 7,
      "counter": "Rosa",
      "countedAt": "2026-06-06T17:04:12.381Z"
    }
  ]
}
```

`occupied: null` clears a count. For each facility and sweep the newest `countedAt` wins, so uploads are idempotent and can arrive in any order; timestamps more than five minutes in the future are capped. The response is `{accepted, rejected: [{sweepId, facilityId, reason}]}` with `reason` one of `locked`, `unknown-sweep` or `unknown-facility`.

## Reports and open data

| Path                                                       | Role   | Returns                                          |
| ---------------------------------------------------------- | ------ | ------------------------------------------------ |
| `/s/{slug}/report.pdf?period={id}&compare={id}&download=1` | viewer | the PDF report                                   |
| `/s/{slug}/data/counts.csv`                                | viewer | one row per facility per sweep                   |
| `/s/{slug}/data/inventory.csv`                             | viewer | the inventory                                    |
| `/s/{slug}/data/inventory.geojson`                         | viewer | the inventory with geometry and licence metadata |
