export type AppEnv = Env & {
  STRIPE_SECRET_KEY: string;
  STRIPE_PUBLISHABLE_KEY?: string;
  STRIPE_WEBHOOK_SECRET: string;
  ADMIN_TOKEN: string;
  BREVO_API_KEY?: string;
  PUBLIC_SITE_URL: string;
  WORKER_PUBLIC_URL: string;
  ALLOWED_ORIGINS: string;
  EMAIL_PROVIDER: string;
  EMAIL_FROM: string;
  STRIPE_API_VERSION: string;
};

export type EventRow = {
  id: string;
  name: string;
  sport: string;
  age_group: string;
  location: string;
  starts_on: string;
  roster_target: number;
  tournament_fee_cents: number;
  annual_pass_cents: number;
  min_age: number;
  max_age: number;
  status: string;
  created_at: string;
};

export type FamilyRow = {
  id: string;
  parent_name: string;
  parent_email: string;
  parent_phone: string;
  stripe_customer_id: string | null;
  stripe_payment_method_id: string | null;
  annual_pass_expires_at: string | null;
  created_at: string;
  updated_at: string;
};

export type SignupRow = {
  id: string;
  event_id: string;
  family_id: string;
  player_first_name: string;
  player_birth_date: string;
  jersey_size: string;
  experience_level: string;
  friend_request: string | null;
  accepted_guarantee: number;
  accepted_refund_policy: number;
  status: string;
  cancel_token_hash: string;
  checkout_session_id: string | null;
  payment_intent_id: string | null;
  amount_charged_cents: number | null;
  tournament_fee_charged_cents: number | null;
  annual_pass_charged_cents: number | null;
  refund_cents: number | null;
  payment_link_url: string | null;
  created_at: string;
  updated_at: string;
};

export const JERSEY_SIZES = ["YS", "YM", "YL", "YXL", "AS", "AM", "AL"] as const;
export const EXPERIENCE_LEVELS = ["travel", "strong_rec"] as const;
export const ACTIVE_SIGNUP_STATUSES = [
  "pending_card",
  "card_saved",
  "charged",
  "payment_action_required",
] as const;
