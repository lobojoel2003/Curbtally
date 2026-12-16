-- Curbtally schema, version 1.
-- A study inventories facilities (curb block faces and off-street lots) once,
-- then volunteers count how many spaces are occupied during scheduled sweeps.

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE OR REPLACE FUNCTION curbtally_touch_updated_at() RETURNS trigger AS $$
BEGIN
	NEW.updated_at := now();
	RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE studies (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{2,63}$'),
	name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
	place text NOT NULL CHECK (char_length(place) BETWEEN 1 AND 160),
	organization text NOT NULL DEFAULT '' CHECK (char_length(organization) <= 160),
	description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 4000),
	timezone text NOT NULL DEFAULT 'UTC',
	area geometry(Polygon, 4326),
	target_occupancy double precision NOT NULL DEFAULT 0.85
		CHECK (target_occupancy >= 0.5 AND target_occupancy <= 1),
	stall_length_m double precision NOT NULL DEFAULT 6.1
		CHECK (stall_length_m >= 3 AND stall_length_m <= 12),
	published boolean NOT NULL DEFAULT false,
	is_demo boolean NOT NULL DEFAULT false,
	-- The organizer key is stored only as a SHA-256 hash. The volunteer key is
	-- kept as is so organizers can re-share the counting link at any time; it
	-- only allows entering counts.
	organizer_key_hash text NOT NULL,
	volunteer_key text NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER studies_touch BEFORE UPDATE ON studies
	FOR EACH ROW EXECUTE FUNCTION curbtally_touch_updated_at();

-- A facility is one countable unit: a curb block face (LineString drawn along
-- the curb) or an off-street lot (Polygon).
CREATE TABLE facilities (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	study_id uuid NOT NULL REFERENCES studies (id) ON DELETE CASCADE,
	kind text NOT NULL CHECK (kind IN ('curb', 'lot')),
	label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 160),
	street text NOT NULL DEFAULT '' CHECK (char_length(street) <= 120),
	side text NOT NULL DEFAULT '' CHECK (side IN ('', 'N', 'S', 'E', 'W')),
	cross_from text NOT NULL DEFAULT '' CHECK (char_length(cross_from) <= 120),
	cross_to text NOT NULL DEFAULT '' CHECK (char_length(cross_to) <= 120),
	geom geometry(Geometry, 4326) NOT NULL,
	spaces integer NOT NULL CHECK (spaces >= 0 AND spaces <= 5000),
	accessible_spaces integer NOT NULL DEFAULT 0 CHECK (accessible_spaces >= 0),
	time_limit_minutes integer CHECK (time_limit_minutes > 0 AND time_limit_minutes <= 1440),
	pricing text NOT NULL DEFAULT 'free' CHECK (pricing IN ('free', 'paid', 'permit')),
	access text NOT NULL DEFAULT 'public' CHECK (access IN ('public', 'customer', 'private')),
	owner text NOT NULL DEFAULT '' CHECK (char_length(owner) <= 160),
	route text NOT NULL DEFAULT '' CHECK (char_length(route) <= 60),
	position integer NOT NULL DEFAULT 0,
	notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	CONSTRAINT facilities_accessible_le_spaces CHECK (accessible_spaces <= spaces),
	CONSTRAINT facilities_geom_matches_kind CHECK (
		(kind = 'curb' AND GeometryType(geom) = 'LINESTRING')
		OR (kind = 'lot' AND GeometryType(geom) = 'POLYGON')
	),
	CONSTRAINT facilities_geom_valid CHECK (ST_IsValid(geom))
);

CREATE INDEX facilities_study_idx ON facilities (study_id, position);
CREATE INDEX facilities_geom_idx ON facilities USING gist (geom);

CREATE TRIGGER facilities_touch BEFORE UPDATE ON facilities
	FOR EACH ROW EXECUTE FUNCTION curbtally_touch_updated_at();

-- A period groups sweeps that belong together, such as a baseline before a
-- rule change and a follow-up after it.
CREATE TABLE periods (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	study_id uuid NOT NULL REFERENCES studies (id) ON DELETE CASCADE,
	name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
	description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
	position integer NOT NULL DEFAULT 0,
	created_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (study_id, name)
);

CREATE INDEX periods_study_idx ON periods (study_id, position);

-- A sweep is one pass over the study area starting at a set time.
CREATE TABLE sweeps (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	study_id uuid NOT NULL REFERENCES studies (id) ON DELETE CASCADE,
	period_id uuid NOT NULL REFERENCES periods (id) ON DELETE CASCADE,
	starts_at timestamptz NOT NULL,
	locked boolean NOT NULL DEFAULT false,
	note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
	created_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (period_id, starts_at)
);

CREATE INDEX sweeps_study_idx ON sweeps (study_id, starts_at);

-- One row per facility per sweep. occupied IS NULL is a tombstone: a
-- volunteer cleared a count they had entered. Rows are merged last-write-wins
-- on counted_at so offline devices can sync in any order.
CREATE TABLE counts (
	sweep_id uuid NOT NULL REFERENCES sweeps (id) ON DELETE CASCADE,
	facility_id uuid NOT NULL REFERENCES facilities (id) ON DELETE CASCADE,
	study_id uuid NOT NULL REFERENCES studies (id) ON DELETE CASCADE,
	occupied integer CHECK (occupied >= 0 AND occupied <= 5000),
	counter text NOT NULL DEFAULT '' CHECK (char_length(counter) <= 80),
	counted_at timestamptz NOT NULL,
	received_at timestamptz NOT NULL DEFAULT now(),
	PRIMARY KEY (sweep_id, facility_id)
);

CREATE INDEX counts_study_idx ON counts (study_id);
CREATE INDEX counts_facility_idx ON counts (facility_id);
