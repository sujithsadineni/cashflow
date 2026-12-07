-- ===========================================================
-- cashflow :: migration 074 — the owner can pick the store itself (D466)
--
-- A purchase's store is matched from its line (D454); by name alone it's a
-- guess among a chain's locations (98 Chipotles within 50 miles of home).
-- The Map's "Driving to …" menu lists the chain's other locations and the
-- owner picks the one they went to. That answer is kept with the town
-- answers (how = 'store'), with the store's name, address and spot; its
-- town and state stay filled, so Transactions shows it like a town.
-- ===========================================================

BEGIN;

ALTER TABLE transaction_place
  ADD COLUMN store_name    TEXT CHECK (char_length(store_name) <= 120),
  ADD COLUMN store_address TEXT CHECK (char_length(store_address) <= 200);

ALTER TABLE transaction_place DROP CONSTRAINT transaction_place_how_check;
ALTER TABLE transaction_place ADD CONSTRAINT transaction_place_how_check CHECK (how IN ('town', 'none', 'store'));
ALTER TABLE transaction_place ADD CONSTRAINT transaction_place_store_check CHECK (how <> 'store' OR store_name IS NOT NULL);

COMMIT;
