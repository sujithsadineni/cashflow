-- ===========================================================
-- cashflow :: migration 072 — an electric crossover among the Map's car shapes (D463)
--
-- The owner's car is a 2026 Model Y; the Map draws it as its own shape, a
-- fastback crossover with an all-glass roof and light bars, not the boxy SUV.
-- ===========================================================

BEGIN;

ALTER TABLE person DROP CONSTRAINT person_car_shape_check;
ALTER TABLE person ADD CONSTRAINT person_car_shape_check
  CHECK (car_shape IN ('sedan', 'suv', 'hatchback', 'truck', 'van', 'ev_crossover'));

COMMIT;
