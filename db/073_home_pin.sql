-- ===========================================================
-- cashflow :: migration 073 — the owner's own pin for a home (D464)
--
-- A home's spot on the Map is found from its mailing address (TIGER address
-- ranges, D452), which lands on the right block but not always on the house:
-- an apartment complex is one address spread over many buildings. The owner
-- can drag the pin to the house; that spot is kept here, by the address's
-- key (placeKey: house number and ZIP), so it's the same for everyone who
-- lives there and survives rebuilding the map data. Changed in place,
-- audited (home.pin_set); never deleted.
-- ===========================================================

BEGIN;

CREATE TABLE home_pin (
  place_key   TEXT PRIMARY KEY CHECK (place_key ~ '^[0-9A-Z-]*\|[0-9]{5}$'),
  lat_e6      INTEGER NOT NULL CHECK (lat_e6 BETWEEN -90000000 AND 90000000),
  lng_e6      INTEGER NOT NULL CHECK (lng_e6 BETWEEN -180000000 AND 180000000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMIT;
