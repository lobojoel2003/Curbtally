# Contributing to Curbtally

Thanks for helping towns count their curbs. Bug reports, ideas from people who have run parking studies, and pull requests are all welcome.

## Getting set up

You need Node.js 22 and Postgres with PostGIS (or Docker).

```bash
npm ci
```

```bash
cp .env.example .env
```

```bash
npm run migrate && npm run seed:demo && npm run dev
```

## Before opening a pull request

```bash
npm run lint && npm run check
```

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/curbtally_test npm run test:coverage
```

```bash
npm run build && DATABASE_URL=postgres://postgres:postgres@localhost:5432/curbtally_test npm run test:e2e
```

CI runs the same checks, plus a Docker build and smoke test.

## Guidelines

- Keep the analysis in `src/lib/analysis.ts` pure and covered by tests: the dashboard and the PDF report both depend on it, and councils will read its numbers.
- Findings must only state what the counts support. If you add a sentence to `src/lib/findings.ts`, add a test that pins its wording.
- Schema changes go in a new numbered file in `db/migrations/`; never edit a migration that has been released.
- The count screen must keep working offline. Anything a volunteer does goes through the IndexedDB outbox.
- Write user-facing text in plain language. Avoid jargon a council member would not know.
- Add an entry under `Unreleased` in `CHANGELOG.md` for any change people will notice.

## Releases

Maintainers bump the version in `package.json`, move the changelog notes under the new version and push a `vX.Y.Z` tag. The release workflow does the rest; see the README.

## Licence

By contributing you agree that your contributions are licensed under the GNU AGPL v3.0 or later, the project's licence.
