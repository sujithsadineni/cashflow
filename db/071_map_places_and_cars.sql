-- ===========================================================
-- cashflow :: migration 071 — the Map (D446): places the owner gave, and each person's car
--
-- A purchase's place is read from its description each time it is needed
-- (api/src/places/parse-place.js, offline Census towns), so nothing is stored
-- for the rows it can read. Only the owner's own answers are kept here: the
-- town a row really happened in, or "not a place" (online, nothing to map).
-- Each person drives their own car on the map: a name they choose, one of a
-- few drawn shapes, and a colour.
-- ===========================================================

BEGIN;

CREATE TABLE transaction_place (
  transaction_id  INTEGER PRIMARY KEY REFERENCES transaction(id),
  how             TEXT NOT NULL CHECK (how IN ('town', 'none')),
  city            TEXT,
  state           CHAR(2),
  lat_e6          INTEGER,
  lng_e6          INTEGER,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (how = 'none' OR (city IS NOT NULL AND state IS NOT NULL AND lat_e6 IS NOT NULL AND lng_e6 IS NOT NULL))
);

ALTER TABLE person
  ADD COLUMN car_name  TEXT CHECK (char_length(car_name) <= 40),
  ADD COLUMN car_shape TEXT NOT NULL DEFAULT 'suv' CHECK (car_shape IN ('sedan', 'suv', 'hatchback', 'truck', 'van')),
  ADD COLUMN car_color TEXT CHECK (car_color ~ '^#[0-9a-f]{6}$');

COMMIT;
