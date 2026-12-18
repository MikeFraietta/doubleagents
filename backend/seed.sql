-- First event target. Tournament fee is a TEST placeholder.
-- Replace tournament_fee_cents with the real listed fee before going live.
INSERT OR REPLACE INTO events (
  id, name, sport, age_group, location, starts_on, roster_target,
  tournament_fee_cents, annual_pass_cents, min_age, max_age, status, created_at
) VALUES (
  'emsc-10u-boys-indoor-2027-01-16',
  'EMSC 10U boys indoor soccer tournament',
  'Soccer',
  '10U',
  'Long Island',
  '2027-01-16',
  10,
  15000,
  10000,
  8,
  10,
  'open',
  '2026-12-18T00:00:00.000Z'
);
