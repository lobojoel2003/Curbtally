#!/bin/sh
# Container entrypoint: migrate, optionally seed the demo, then serve.
set -e

if [ -z "$DATABASE_URL" ]; then
	echo "DATABASE_URL is required" >&2
	exit 1
fi

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
	node scripts/migrate.js
fi

if [ "${SEED_DEMO:-false}" = "true" ]; then
	# The demo's organizer link is not printed: the demo is read-only by design.
	node scripts/seed-demo.js | grep -v 'organizer link' || true
fi

exec node build
