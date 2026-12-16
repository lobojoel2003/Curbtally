# Changelog

All notable changes to Curbtally are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] - 2026-12-16

The first release: everything a town needs to run its own parking occupancy study.

### Added

- **Studies without accounts.** Each study has an organizer link (stored only as a SHA-256 hash) and a re-shareable volunteer link; keys can be replaced at any time. Studies stay private until published.
- **Inventory editor** on an OpenStreetMap basemap: draw the study area, trace block faces along the curb and outline lots, then drag vertices to adjust. Records spaces, accessible spaces, time limits, pricing, access and lot owners. Capacity of unmarked curb is estimated from its length; place search jumps to a town.
- **GeoJSON import** of existing curb or lot layers, with common property names recognised and missing capacities estimated.
- **Sweep scheduling** in the study's time zone, grouped into periods for before-and-after comparisons, with notes and locking.
- **Offline count screen** for phones: big plus and minus buttons, typed counts for large lots, list and map views, routes, an IndexedDB outbox that syncs last-write-wins, and a service worker that keeps the app, study pages and map tiles available without signal.
- **Results dashboard:** hour-by-hour occupancy map with a time slider and playback, peak-hour figures, plain-language findings, occupancy through the day, breakdowns by type and time limit, and a heat table of every face in every sweep.
- **Before and after:** compare two periods with a change map, time-of-day overlay and the faces that changed most.
- **Council-ready PDF report** with key findings, a vector peak-hour map, charts, tables, the method, limitations and an appendix.
- **Open data exports** in CSV and GeoJSON under CC BY 4.0; volunteer names are never exported.
- **Demo study** on real downtown streets in Ames, Iowa, with clearly labelled simulated counts.
- **Operations:** Docker image with migrations on start and a health check, Docker Compose with PostGIS, build number and commit in the footer, `/api/health`, PDF metadata and image labels.
- **Quality:** unit tests, PostGIS integration tests and a Playwright end-to-end test that counts through a network outage; CI with linting, type checks, coverage thresholds, an image smoke test and CodeQL; tagged releases publish a Node bundle and a multi-arch image to GHCR.

[Unreleased]: https://github.com/lobojoel2003/Curbtally/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/lobojoel2003/Curbtally/releases/tag/v1.0.0
