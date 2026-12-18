-- Double Agents signup store.
-- D1 is used instead of KV because roster counts, family pass status,
-- payment state, refunds, and webhook idempotency need relational queries
-- and unique constraints.

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sport TEXT NOT NULL,
  age_group TEXT NOT NULL,
  location TEXT NOT NULL,
  starts_on TEXT NOT NULL,
  roster_target INTEGER NOT NULL,
  tournament_fee_cents INTEGER NOT NULL,
  annual_pass_cents INTEGER NOT NULL DEFAULT 10000,
  min_age INTEGER NOT NULL,
  max_age INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);

CREATE TABLE families (
  id TEXT PRIMARY KEY,
  parent_name TEXT NOT NULL,
  parent_email TEXT NOT NULL UNIQUE,
  parent_phone TEXT NOT NULL,
  stripe_customer_id TEXT,
  stripe_payment_method_id TEXT,
  annual_pass_expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE signups (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  family_id TEXT NOT NULL REFERENCES families(id),
  player_first_name TEXT NOT NULL,
  player_birth_date TEXT NOT NULL,
  jersey_size TEXT NOT NULL,
  experience_level TEXT NOT NULL,
  friend_request TEXT,
  accepted_guarantee INTEGER NOT NULL,
  accepted_refund_policy INTEGER NOT NULL,
  status TEXT NOT NULL,
  cancel_token_hash TEXT NOT NULL,
  checkout_session_id TEXT,
  payment_intent_id TEXT,
  amount_charged_cents INTEGER,
  tournament_fee_charged_cents INTEGER,
  annual_pass_charged_cents INTEGER,
  refund_cents INTEGER,
  payment_link_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX signups_event_status ON signups(event_id, status);
CREATE INDEX signups_family ON signups(family_id);
CREATE UNIQUE INDEX signups_event_player ON signups(event_id, family_id, player_first_name, player_birth_date)
  WHERE status != 'cancelled';

CREATE TABLE stripe_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  processed_at TEXT NOT NULL
);

CREATE TABLE email_log (
  id TEXT PRIMARY KEY,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);
