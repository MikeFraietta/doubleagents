# Double Agents Athletic Club

Static site for [doubleagents.nyc](https://doubleagents.nyc), plus a Cloudflare Worker that handles tournament signup in **test mode**.

The live GitHub Pages site stays preview-only until `signup-config.js` is flipped. Do not merge, deploy, or change `CNAME` until Mike reviews this work.

## What this adds

- Tournament signup form at `signup.html`
- Refund policy at `refund-policy.html`
- Cloudflare Worker in `backend/` with D1 storage
- Stripe Checkout in setup mode: save a card at signup, charge later
- Admin view at the Worker `/admin` path, protected by `ADMIN_TOKEN`

The interest-list forms on the homepage are unchanged and still preview-only.

## Why D1 instead of KV

Signups need roster counts, family annual-pass status, payment state, refunds, and webhook idempotency. Those are relational queries with unique constraints. KV is a key-value store and would force ad hoc indexes for every list and count.

## Local setup

Requirements: Node 22+, npm.

```bash
cd backend
npm install
cp .dev.vars.example .dev.vars
```

Put **Stripe test keys only** in `backend/.dev.vars`. Never commit that file. Never use live keys.

```bash
# Terminal 1: Worker + local D1
cd backend
npx wrangler d1 migrations apply doubleagents-signup --local
npx wrangler dev --local --port 8787

# Terminal 2: static site
cd /path/to/doubleagents
python3 -m http.server 8080 --bind 127.0.0.1
```

For a local end-to-end signup, temporarily set this in `signup-config.js` (do not commit the live flip):

```js
window.DA_SIGNUP = {
  live: true,
  apiBase: "http://127.0.0.1:8787",
  defaultEventId: "emsc-10u-boys-indoor-2027-01-16"
};
```

Open:

- Site: http://127.0.0.1:8080/signup.html
- Policy: http://127.0.0.1:8080/refund-policy.html
- Admin: http://127.0.0.1:8787/admin

Use Stripe test card `ACCT-000015`. For a 3DS challenge, use `4000 0025 0000 3155`.

### Stripe webhook locally

```bash
stripe listen --forward-to 127.0.0.1:8787/webhooks/stripe
```

Copy the printed `whsec_...` value into `STRIPE_WEBHOOK_SECRET` and restart `wrangler dev`.

The success page also retrieves the Checkout Session, so a signup can complete even if the webhook is delayed. Webhooks are still required before launch.

## Environment variables

Set these as Wrangler secrets or vars. Do not commit secret values.

| Name | Where | Purpose |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | secret | Stripe test secret or restricted key |
| `STRIPE_PUBLISHABLE_KEY` | secret or var | Stripe test publishable key |
| `STRIPE_WEBHOOK_SECRET` | secret | Webhook signing secret |
| `ADMIN_TOKEN` | secret | Bearer token for admin endpoints |
| `BREVO_API_KEY` | secret | Optional. Used when `EMAIL_PROVIDER=brevo` |
| `EMAIL_PROVIDER` | var | `stub` (default) or `brevo` |
| `EMAIL_FROM` | var | From name and address |
| `PUBLIC_SITE_URL` | var | `https://doubleagents.nyc` in production |
| `WORKER_PUBLIC_URL` | var | Public Worker URL |
| `ALLOWED_ORIGINS` | var | CORS allowlist for the static site |

Stub email writes every message to the D1 `email_log` table so local tests can read confirmation and cancel links.

## Deploy steps (do not run until Mike says yes)

These commands are documentation only. This PR does not deploy.

1. Create a Cloudflare account and install Wrangler.
2. `npx wrangler login`
3. `npx wrangler d1 create doubleagents-signup`
4. Put the returned `database_id` in `backend/wrangler.jsonc`
5. `npx wrangler d1 migrations apply doubleagents-signup --remote`
6. Set secrets:

```bash
npx wrangler secret put STRIPE_SECRET_KEY
npx wrangler secret put STRIPE_WEBHOOK_SECRET
npx wrangler secret put ADMIN_TOKEN
npx wrangler secret put BREVO_API_KEY
```

7. `npx wrangler deploy`
8. In Stripe test mode, add a webhook endpoint for `https://<worker>/webhooks/stripe` with:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `payment_intent.succeeded`
   - `payment_intent.payment_failed`
9. Point `signup-config.js` at the Worker URL and set `live: true` only after review.
10. Keep Stripe in test mode until a separate go-live decision.

GitHub Pages continues to serve the static files from the repo root. The Worker is a separate service.

## Payment flow

1. Parent submits the signup form.
2. Worker creates or reuses a Stripe Customer and a Checkout Session in `setup` mode.
3. Parent saves a card on Stripe. No charge is made.
4. Webhook or success page marks the signup `card_saved` and emails a free cancel link.
5. Admin marks the team formed.
6. Worker charges each saved card off-session for the tournament fee, plus the $100 annual pass if the family does not already have an active pass.
7. If the charge needs 3DS or fails, the Worker emails a Stripe payment link.
8. Before formation, a family or admin can cancel with no charge.
9. After formation, admin can refund the tournament fee minus $10 when the spot is refilled. The annual pass is not refunded.

The seeded EMSC tournament fee of $150 is a **test placeholder**. Replace `tournament_fee_cents` before opening signup.

## Test plan

1. Confirm `signup-config.js` has `live: false`. Open `signup.html` on the static site. Submit the form. The page must say this is a preview and that nothing was saved.
2. Flip local config to live against `wrangler dev`. Submit a complete form. The browser should redirect to Stripe Checkout. The card is saved, not charged.
3. Return to `signup-complete.html`. A success message appears only after the Worker confirms the Checkout Session.
4. Open `/admin`, enter `ADMIN_TOKEN`, and confirm the signup appears with roster count vs target 10.
5. Use the cancel link from the stub email log (`GET /admin/api/emails`) and confirm the family can cancel with no charge.
6. Sign up again, mark the team formed, and confirm a test-mode charge for tournament fee plus annual pass.
7. Sign up a second player on the same family email and confirm the annual pass is not charged twice.
8. Refund after marking the spot refilled. Confirm the refund is the tournament fee minus $10.
9. Mark a different event as did-not-form and confirm remaining families are cancelled with no charge.
10. POST a webhook with a bad signature and confirm it is rejected.
11. Check `refund-policy.html` on desktop and mobile.
12. Confirm homepage copy is unchanged except the footer refund-policy link and the extra privacy paragraph about tournament signup.

## What Mike must provide to go live

- Cloudflare account, Worker, and D1 database
- Stripe account in test mode first, then a later live-mode decision
- Stripe test keys and webhook secret
- Admin token
- Brevo account and API key if real email should replace the stub
- Real tournament fee for the EMSC event
- Confirmation that collecting player first name, birth date, and jersey size is approved
- Explicit yes to deploy the Worker and flip `signup-config.js`

## Scripts

```bash
cd backend
npm test
npx wrangler deploy --dry-run
```
