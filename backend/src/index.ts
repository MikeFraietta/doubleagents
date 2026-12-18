import type { AppEnv, EventRow, FamilyRow, SignupRow } from "./types";
import { EXPERIENCE_LEVELS, JERSEY_SIZES } from "./types";
import { adminPage } from "./admin-page";
import {
  cancelledEmail,
  chargedEmail,
  confirmationEmail,
  paymentLinkEmail,
  sendEmail,
} from "./email";
import { checkoutIntegrationId, stripeClient, verifyStripeEvent } from "./stripe-client";
import {
  addOneYear,
  ageOnDate,
  cleanText,
  dollars,
  html,
  isEmail,
  isPhone,
  json,
  normalizeEmail,
  nowIso,
  passIsActive,
  randomId,
  randomToken,
  sha256Hex,
  timingSafeEqual,
} from "./util";

const REFUND_FEE_CENTS = 1000;

export default {
  async fetch(request: Request, env: AppEnv): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return cors(env, request, new Response(null, { status: 204 }));

    try {
      const response = await route(request, env, url);
      return cors(env, request, response);
    } catch (error) {
      console.error(JSON.stringify({
        message: "unhandled error",
        path: url.pathname,
        error: error instanceof Error ? error.message : String(error),
      }));
      return cors(env, request, json({ error: "Something went wrong. Please try again." }, 500));
    }
  },
} satisfies ExportedHandler<AppEnv>;

async function route(request: Request, env: AppEnv, url: URL): Promise<Response> {
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (request.method === "GET" && path === "/health") {
    return json({ ok: true, mode: "test" });
  }
  if (request.method === "GET" && path === "/events") {
    return listPublicEvents(env);
  }
  if (request.method === "GET" && path.startsWith("/events/")) {
    return getPublicEvent(env, path.slice("/events/".length));
  }
  if (request.method === "POST" && path === "/signups") {
    return createSignup(request, env);
  }
  if (request.method === "GET" && path === "/signups/complete") {
    return completeSignup(env, url.searchParams.get("session_id") || "");
  }
  if (request.method === "GET" && path === "/cancel") {
    return previewCancel(env, url.searchParams.get("token") || "");
  }
  if (request.method === "POST" && path === "/cancel") {
    return familyCancel(request, env);
  }
  if (request.method === "POST" && path === "/webhooks/stripe") {
    return stripeWebhook(request, env);
  }
  if (request.method === "GET" && path === "/admin") {
    return html(adminPage());
  }
  if (path.startsWith("/admin/api/")) {
    const auth = await requireAdmin(request, env);
    if (auth) return auth;
    return adminApi(request, env, path);
  }
  return json({ error: "Not found" }, 404);
}

function cors(env: AppEnv, request: Request, response: Response): Response {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((item) => item.trim()).filter(Boolean);
  const headers = new Headers(response.headers);
  if (origin && allowed.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
    headers.set("Access-Control-Allow-Headers", "content-type, authorization");
    headers.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  }
  return new Response(response.body, { status: response.status, headers });
}

async function requireAdmin(request: Request, env: AppEnv): Promise<Response | null> {
  const header = request.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!env.ADMIN_TOKEN || !(await timingSafeEqual(token, env.ADMIN_TOKEN))) {
    return json({ error: "Unauthorized" }, 401);
  }
  return null;
}

async function listPublicEvents(env: AppEnv): Promise<Response> {
  const { results } = await env.DB.prepare(
    `SELECT id, name, sport, age_group, location, starts_on, roster_target, tournament_fee_cents, annual_pass_cents, status
     FROM events WHERE status = 'open' ORDER BY starts_on`
  ).all();
  return json({ events: results ?? [] });
}

async function getPublicEvent(env: AppEnv, id: string): Promise<Response> {
  const event = await env.DB.prepare(`SELECT * FROM events WHERE id = ?`).bind(id).first<EventRow>();
  if (!event) return json({ error: "Event not found" }, 404);
  return json({
    event: {
      id: event.id,
      name: event.name,
      sport: event.sport,
      age_group: event.age_group,
      location: event.location,
      starts_on: event.starts_on,
      roster_target: event.roster_target,
      tournament_fee_cents: event.tournament_fee_cents,
      annual_pass_cents: event.annual_pass_cents,
      status: event.status,
    },
  });
}

async function createSignup(request: Request, env: AppEnv): Promise<Response> {
  const body = await request.json<Record<string, unknown>>().catch(() => null);
  if (!body) return json({ error: "Send the signup as JSON." }, 400);
  if (cleanText(body.organization_url, 80)) return json({ error: "Unable to save this signup." }, 400);

  const eventId = cleanText(body.event_id, 80);
  const parentName = cleanText(body.parent_name, 80);
  const parentEmail = normalizeEmail(cleanText(body.parent_email, 254));
  const parentPhone = cleanText(body.parent_phone, 40);
  const playerFirstName = cleanText(body.player_first_name, 40);
  const playerBirthDate = cleanText(body.player_birth_date, 10);
  const jerseySize = cleanText(body.jersey_size, 8).toUpperCase();
  const experience = cleanText(body.experience_level, 20);
  const friendRequest = cleanText(body.friend_request, 80);
  const acceptedGuarantee = body.accepted_guarantee === true;
  const acceptedPolicy = body.accepted_refund_policy === true;

  const event = await env.DB.prepare(`SELECT * FROM events WHERE id = ?`).bind(eventId).first<EventRow>();
  if (!event || event.status !== "open") return json({ error: "This tournament is not open for signup." }, 400);
  if (parentName.length < 2) return json({ error: "Enter the parent or guardian name." }, 400);
  if (!isEmail(parentEmail)) return json({ error: "Enter a valid parent email." }, 400);
  if (!isPhone(parentPhone)) return json({ error: "Enter a valid parent phone number." }, 400);
  if (playerFirstName.length < 1) return json({ error: "Enter the player first name." }, 400);
  const age = ageOnDate(playerBirthDate, event.starts_on);
  if (age === null) return json({ error: "Enter the player birth date." }, 400);
  if (age < event.min_age || age > event.max_age) {
    return json({ error: `This tournament is for ages ${event.min_age} to ${event.max_age} on the event date.` }, 400);
  }
  if (!JERSEY_SIZES.includes(jerseySize as typeof JERSEY_SIZES[number])) {
    return json({ error: "Choose a jersey size." }, 400);
  }
  if (!EXPERIENCE_LEVELS.includes(experience as typeof EXPERIENCE_LEVELS[number])) {
    return json({ error: "Choose an experience level." }, 400);
  }
  if (!acceptedGuarantee || !acceptedPolicy) {
    return json({ error: "Please accept the no-risk guarantee and refund policy." }, 400);
  }

  const existingFamily = await env.DB.prepare(`SELECT * FROM families WHERE parent_email = ?`)
    .bind(parentEmail).first<FamilyRow>();
  const familyId = existingFamily?.id ?? randomId();
  const signupId = randomId();
  const cancelToken = randomToken();
  const cancelHash = await sha256Hex(cancelToken);
  const stamp = nowIso();

  if (existingFamily) {
    await env.DB.prepare(
      `UPDATE families SET parent_name = ?, parent_phone = ?, updated_at = ? WHERE id = ?`
    ).bind(parentName, parentPhone, stamp, familyId).run();
  } else {
    await env.DB.prepare(
      `INSERT INTO families (id, parent_name, parent_email, parent_phone, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(familyId, parentName, parentEmail, parentPhone, stamp, stamp).run();
  }

  const duplicate = await env.DB.prepare(
    `SELECT id, status FROM signups
     WHERE event_id = ? AND family_id = ? AND player_first_name = ? AND player_birth_date = ?
       AND status NOT IN ('cancelled')`
  ).bind(eventId, familyId, playerFirstName, playerBirthDate).first<{ id: string; status: string }>();
  if (duplicate) return json({ error: "This player is already signed up for this tournament." }, 409);

  await env.DB.prepare(
    `INSERT INTO signups (
      id, event_id, family_id, player_first_name, player_birth_date, jersey_size, experience_level,
      friend_request, accepted_guarantee, accepted_refund_policy, status, cancel_token_hash, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 'pending_card', ?, ?, ?)`
  ).bind(
    signupId, eventId, familyId, playerFirstName, playerBirthDate, jerseySize, experience,
    friendRequest || null, cancelHash, stamp, stamp
  ).run();

  const stripe = stripeClient(env);
  let customerId = existingFamily?.stripe_customer_id || "";
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: parentEmail,
      name: parentName,
      phone: parentPhone,
      metadata: { family_id: familyId },
    });
    customerId = customer.id;
    await env.DB.prepare(`UPDATE families SET stripe_customer_id = ?, updated_at = ? WHERE id = ?`)
      .bind(customerId, nowIso(), familyId).run();
  }

  const site = env.PUBLIC_SITE_URL.replace(/\/+$/, "");
  const session = await stripe.checkout.sessions.create({
    mode: "setup",
    currency: "usd",
    customer: customerId,
    success_url: `${site}/signup-complete.html?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/signup.html?event=${encodeURIComponent(eventId)}`,
    client_reference_id: signupId,
    metadata: { signup_id: signupId, event_id: eventId, family_id: familyId, cancel_token: cancelToken },
    integration_identifier: checkoutIntegrationId("doubleagents_setup"),
  });

  await env.DB.prepare(`UPDATE signups SET checkout_session_id = ?, updated_at = ? WHERE id = ?`)
    .bind(session.id, nowIso(), signupId).run();

  if (!session.url) return json({ error: "Could not start card setup." }, 502);
  return json({
    ok: true,
    signup_id: signupId,
    checkout_url: session.url,
    charged: false,
  });
}

async function completeSignup(env: AppEnv, sessionId: string): Promise<Response> {
  if (!sessionId) return json({ error: "Missing session." }, 400);
  const stripe = stripeClient(env);
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["setup_intent"] });
  if (session.status !== "complete") {
    return json({ error: "Checkout is not complete yet." }, 409);
  }
  if (session.mode === "payment") {
    if (session.payment_status !== "paid") {
      return json({ error: "Payment is not complete yet." }, 409);
    }
    await fulfillPaymentSession(env, session);
    const paidSignup = await env.DB.prepare(`SELECT * FROM signups WHERE id = ?`)
      .bind(session.metadata?.signup_id || session.client_reference_id || "").first<SignupRow>();
    if (!paidSignup) return json({ error: "Signup not found." }, 404);
    const paidEvent = await env.DB.prepare(`SELECT * FROM events WHERE id = ?`).bind(paidSignup.event_id).first<EventRow>();
    return json({
      ok: true,
      status: paidSignup.status,
      player_first_name: paidSignup.player_first_name,
      event_name: paidEvent?.name ?? "",
      charged: true,
    });
  }
  if (session.mode !== "setup") {
    return json({ error: "Card setup is not complete yet." }, 409);
  }
  const signup = await fulfillSetupSession(env, session);
  if (!signup) return json({ error: "Signup not found." }, 404);
  const event = await env.DB.prepare(`SELECT * FROM events WHERE id = ?`).bind(signup.event_id).first<EventRow>();
  return json({
    ok: true,
    status: signup.status,
    player_first_name: signup.player_first_name,
    event_name: event?.name ?? "",
    charged: false,
  });
}

async function previewCancel(env: AppEnv, token: string): Promise<Response> {
  const signup = await signupByCancelToken(env, token);
  if (!signup) return json({ error: "This cancel link is not valid." }, 404);
  const event = await env.DB.prepare(`SELECT * FROM events WHERE id = ?`).bind(signup.event_id).first<EventRow>();
  return json({
    signup_id: signup.id,
    status: signup.status,
    player_first_name: signup.player_first_name,
    event_name: event?.name ?? "",
    event_status: event?.status ?? "",
    can_cancel: canFamilyCancel(signup, event),
  });
}

async function familyCancel(request: Request, env: AppEnv): Promise<Response> {
  const body = await request.json<{ token?: string }>().catch(() => ({ token: "" }));
  const signup = await signupByCancelToken(env, body.token || "");
  if (!signup) return json({ error: "This cancel link is not valid." }, 404);
  const event = await env.DB.prepare(`SELECT * FROM events WHERE id = ?`).bind(signup.event_id).first<EventRow>();
  if (!canFamilyCancel(signup, event)) {
    return json({ error: "This signup can no longer be cancelled online." }, 409);
  }
  await cancelSignup(env, signup, event!, true);
  return json({ ok: true, charged: false });
}

function canFamilyCancel(signup: SignupRow, event: EventRow | null): boolean {
  if (!event || event.status !== "open") return false;
  return signup.status === "pending_card" || signup.status === "card_saved";
}

async function signupByCancelToken(env: AppEnv, token: string): Promise<SignupRow | null> {
  if (!token) return null;
  const hash = await sha256Hex(token);
  return env.DB.prepare(`SELECT * FROM signups WHERE cancel_token_hash = ?`).bind(hash).first<SignupRow>();
}

async function cancelSignup(env: AppEnv, signup: SignupRow, event: EventRow, notify: boolean): Promise<void> {
  await env.DB.prepare(`UPDATE signups SET status = 'cancelled', updated_at = ? WHERE id = ?`)
    .bind(nowIso(), signup.id).run();
  if (!notify) return;
  const family = await env.DB.prepare(`SELECT * FROM families WHERE id = ?`).bind(signup.family_id).first<FamilyRow>();
  if (!family) return;
  const mail = cancelledEmail({
    parentName: family.parent_name,
    playerFirstName: signup.player_first_name,
    eventName: event.name,
  });
  mail.to = family.parent_email;
  await sendEmail(env, mail);
}

async function stripeWebhook(request: Request, env: AppEnv): Promise<Response> {
  const payload = await request.text();
  let event;
  try {
    event = await verifyStripeEvent(env, payload, request.headers.get("Stripe-Signature"));
  } catch (error) {
    console.error(JSON.stringify({
      message: "stripe webhook signature failed",
      error: error instanceof Error ? error.message : String(error),
    }));
    return json({ error: "Invalid signature" }, 400);
  }

  const seen = await env.DB.prepare(`SELECT id FROM stripe_events WHERE id = ?`).bind(event.id).first();
  if (seen) return json({ ok: true, duplicate: true });

  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    if (session.mode === "setup") {
      await fulfillSetupSession(env, session);
    } else if (session.mode === "payment" && session.payment_status === "paid") {
      await fulfillPaymentSession(env, session);
    }
  } else if (event.type === "checkout.session.async_payment_succeeded") {
    await fulfillPaymentSession(env, event.data.object);
  } else if (event.type === "payment_intent.succeeded") {
    await markPaymentIntentSucceeded(env, event.data.object.id);
  } else if (event.type === "payment_intent.payment_failed") {
    console.log(JSON.stringify({ message: "payment failed", payment_intent: event.data.object.id }));
  }

  await env.DB.prepare(`INSERT INTO stripe_events (id, type, processed_at) VALUES (?, ?, ?)`)
    .bind(event.id, event.type, nowIso()).run();
  return json({ ok: true });
}

async function fulfillSetupSession(env: AppEnv, session: { id: string; metadata?: Record<string, string> | null; setup_intent?: unknown; customer?: unknown; client_reference_id?: string | null }): Promise<SignupRow | null> {
  const signupId = session.metadata?.signup_id || session.client_reference_id || "";
  const signup = await env.DB.prepare(`SELECT * FROM signups WHERE id = ? OR checkout_session_id = ?`)
    .bind(signupId, session.id).first<SignupRow>();
  if (!signup) return null;
  if (signup.status === "card_saved" || signup.status === "charged") return signup;
  if (signup.status === "cancelled") return signup;

  const stripe = stripeClient(env);
  const setupIntentId = typeof session.setup_intent === "string"
    ? session.setup_intent
    : (session.setup_intent as { id?: string } | null)?.id;
  if (!setupIntentId) return signup;
  const setupIntent = typeof session.setup_intent === "object" && session.setup_intent && "payment_method" in (session.setup_intent as object)
    ? session.setup_intent as { payment_method?: string | { id: string } | null; status?: string }
    : await stripe.setupIntents.retrieve(setupIntentId);
  if (setupIntent.status && setupIntent.status !== "succeeded") return signup;
  const paymentMethodId = typeof setupIntent.payment_method === "string"
    ? setupIntent.payment_method
    : setupIntent.payment_method?.id;
  const customerId = typeof session.customer === "string" ? session.customer : "";
  if (!paymentMethodId || !customerId) return signup;

  await stripe.customers.update(customerId, {
    invoice_settings: { default_payment_method: paymentMethodId },
  });

  const stamp = nowIso();
  await env.DB.prepare(
    `UPDATE families SET stripe_customer_id = ?, stripe_payment_method_id = ?, updated_at = ? WHERE id = ?`
  ).bind(customerId, paymentMethodId, stamp, signup.family_id).run();
  await env.DB.prepare(`UPDATE signups SET status = 'card_saved', updated_at = ? WHERE id = ?`)
    .bind(stamp, signup.id).run();

  const family = await env.DB.prepare(`SELECT * FROM families WHERE id = ?`).bind(signup.family_id).first<FamilyRow>();
  const event = await env.DB.prepare(`SELECT * FROM events WHERE id = ?`).bind(signup.event_id).first<EventRow>();
  const cancelToken = session.metadata?.cancel_token;
  if (family && event && cancelToken && signup.status === "pending_card") {
    const mail = confirmationEmail({
      parentName: family.parent_name,
      playerFirstName: signup.player_first_name,
      eventName: event.name,
      cancelUrl: `${env.PUBLIC_SITE_URL.replace(/\/+$/, "")}/cancel.html?token=${encodeURIComponent(cancelToken)}`,
    });
    mail.to = family.parent_email;
    await sendEmail(env, mail);
  }

  return env.DB.prepare(`SELECT * FROM signups WHERE id = ?`).bind(signup.id).first<SignupRow>();
}

async function fulfillPaymentSession(env: AppEnv, session: { metadata?: Record<string, string> | null; payment_intent?: unknown; client_reference_id?: string | null }): Promise<void> {
  const signupId = session.metadata?.signup_id || session.client_reference_id || "";
  if (!signupId) return;
  const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : "";
  await env.DB.prepare(
    `UPDATE signups SET status = 'charged', payment_intent_id = COALESCE(?, payment_intent_id), updated_at = ? WHERE id = ?`
  ).bind(paymentIntentId || null, nowIso(), signupId).run();
  if (session.metadata?.includes_annual_pass === "1") {
    const signup = await env.DB.prepare(`SELECT * FROM signups WHERE id = ?`).bind(signupId).first<SignupRow>();
    if (signup) {
      await env.DB.prepare(`UPDATE families SET annual_pass_expires_at = ?, updated_at = ? WHERE id = ?`)
        .bind(addOneYear(nowIso()), nowIso(), signup.family_id).run();
    }
  }
}

async function markPaymentIntentSucceeded(env: AppEnv, paymentIntentId: string): Promise<void> {
  await env.DB.prepare(
    `UPDATE signups SET status = 'charged', updated_at = ? WHERE payment_intent_id = ? AND status != 'refunded'`
  ).bind(nowIso(), paymentIntentId).run();
}

async function adminApi(request: Request, env: AppEnv, path: string): Promise<Response> {
  if (request.method === "GET" && path === "/admin/api/events") {
    const { results } = await env.DB.prepare(`SELECT * FROM events ORDER BY starts_on`).all<EventRow>();
    const events = [];
    for (const event of results ?? []) {
      const signups = await listEventSignups(env, event.id);
      const rosterCount = signups.filter((row) => row.status === "card_saved" || row.status === "charged" || row.status === "payment_action_required").length;
      events.push({ ...event, roster_count: rosterCount, signups });
    }
    return json({ events });
  }

  const formMatch = path.match(/^\/admin\/api\/events\/([^/]+)\/form$/);
  if (request.method === "POST" && formMatch) return formTeam(env, formMatch[1]);

  const unformMatch = path.match(/^\/admin\/api\/events\/([^/]+)\/did-not-form$/);
  if (request.method === "POST" && unformMatch) return didNotForm(env, unformMatch[1]);

  const cancelMatch = path.match(/^\/admin\/api\/signups\/([^/]+)\/cancel$/);
  if (request.method === "POST" && cancelMatch) return adminCancel(env, cancelMatch[1]);

  const refundMatch = path.match(/^\/admin\/api\/signups\/([^/]+)\/refund$/);
  if (request.method === "POST" && refundMatch) {
    const body = await request.json<{ spot_refilled?: boolean }>().catch(() => ({ spot_refilled: false }));
    return adminRefund(env, refundMatch[1], body.spot_refilled === true);
  }

  if (request.method === "GET" && path === "/admin/api/emails") {
    const { results } = await env.DB.prepare(`SELECT * FROM email_log ORDER BY created_at DESC LIMIT 50`).all();
    return json({ emails: results ?? [] });
  }

  return json({ error: "Not found" }, 404);
}

async function listEventSignups(env: AppEnv, eventId: string) {
  const { results } = await env.DB.prepare(
    `SELECT s.*, f.parent_name, f.parent_email, f.parent_phone, f.annual_pass_expires_at
     FROM signups s JOIN families f ON f.id = s.family_id
     WHERE s.event_id = ?
     ORDER BY s.created_at`
  ).bind(eventId).all();
  return results ?? [];
}

async function formTeam(env: AppEnv, eventId: string): Promise<Response> {
  const event = await env.DB.prepare(`SELECT * FROM events WHERE id = ?`).bind(eventId).first<EventRow>();
  if (!event) return json({ error: "Event not found" }, 404);
  if (event.status === "cancelled") return json({ error: "This event was closed because the team did not form." }, 409);
  if (event.status === "formed") return json({ error: "This team is already formed." }, 409);

  await env.DB.prepare(`UPDATE events SET status = 'formed' WHERE id = ?`).bind(eventId).run();
  const { results } = await env.DB.prepare(
    `SELECT * FROM signups WHERE event_id = ? AND status = 'card_saved'`
  ).bind(eventId).all<SignupRow>();

  let charged = 0;
  let needsAction = 0;
  let failed = 0;
  for (const signup of results ?? []) {
    const outcome = await chargeSignup(env, event, signup);
    if (outcome === "charged") charged += 1;
    else if (outcome === "needs_action") needsAction += 1;
    else failed += 1;
  }
  return json({ ok: true, charged, needs_action: needsAction, failed });
}

async function chargeSignup(env: AppEnv, event: EventRow, signup: SignupRow): Promise<"charged" | "needs_action" | "failed"> {
  const family = await env.DB.prepare(`SELECT * FROM families WHERE id = ?`).bind(signup.family_id).first<FamilyRow>();
  if (!family?.stripe_customer_id || !family.stripe_payment_method_id) {
    await requestPaymentLink(env, event, signup, family, "No saved card was found.");
    return "needs_action";
  }

  const includePass = !passIsActive(family.annual_pass_expires_at);
  const tournamentFee = event.tournament_fee_cents;
  const passFee = includePass ? event.annual_pass_cents : 0;
  const amount = tournamentFee + passFee;
  const stripe = stripeClient(env);

  try {
    const intent = await stripe.paymentIntents.create({
      amount,
      currency: "usd",
      customer: family.stripe_customer_id,
      payment_method: family.stripe_payment_method_id,
      off_session: true,
      confirm: true,
      description: `${event.name} for ${signup.player_first_name}`,
      metadata: {
        signup_id: signup.id,
        event_id: event.id,
        includes_annual_pass: includePass ? "1" : "0",
      },
    }, { idempotencyKey: `charge_${signup.id}` });

    if (intent.status === "succeeded") {
      await markCharged(env, signup, family, event, amount, tournamentFee, passFee, intent.id);
      return "charged";
    }
    await requestPaymentLink(env, event, signup, family, "The card needs another authentication step.");
    return "needs_action";
  } catch (error) {
    const stripeError = error as { code?: string; payment_intent?: { id?: string; status?: string }; message?: string };
    console.error(JSON.stringify({
      message: "off-session charge failed",
      signup_id: signup.id,
      code: stripeError.code,
      error: stripeError.message,
    }));
    await requestPaymentLink(
      env,
      event,
      signup,
      family,
      stripeError.code === "authentication_required"
        ? "Your bank asked for an extra authentication step."
        : "The saved card could not be charged."
    );
    return stripeError.code === "authentication_required" ? "needs_action" : "failed";
  }
}

async function markCharged(
  env: AppEnv,
  signup: SignupRow,
  family: FamilyRow,
  event: EventRow,
  amount: number,
  tournamentFee: number,
  passFee: number,
  paymentIntentId: string
): Promise<void> {
  const stamp = nowIso();
  await env.DB.prepare(
    `UPDATE signups SET status = 'charged', payment_intent_id = ?, amount_charged_cents = ?,
     tournament_fee_charged_cents = ?, annual_pass_charged_cents = ?, updated_at = ? WHERE id = ?`
  ).bind(paymentIntentId, amount, tournamentFee, passFee, stamp, signup.id).run();
  if (passFee > 0) {
    await env.DB.prepare(`UPDATE families SET annual_pass_expires_at = ?, updated_at = ? WHERE id = ?`)
      .bind(addOneYear(stamp), stamp, family.id).run();
  }
  const mail = chargedEmail({
    parentName: family.parent_name,
    playerFirstName: signup.player_first_name,
    eventName: event.name,
    amountLabel: dollars(amount),
  });
  mail.to = family.parent_email;
  await sendEmail(env, mail);
}

async function requestPaymentLink(
  env: AppEnv,
  event: EventRow,
  signup: SignupRow,
  family: FamilyRow | null,
  reason: string
): Promise<void> {
  const includePass = family ? !passIsActive(family.annual_pass_expires_at) : true;
  const lineItems = [
    {
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: event.tournament_fee_cents,
        product_data: { name: `${event.name} tournament fee` },
      },
    },
  ];
  if (includePass) {
    lineItems.push({
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: event.annual_pass_cents,
        product_data: { name: "Double Agents annual pass" },
      },
    });
  }
  const stripe = stripeClient(env);
  const site = env.PUBLIC_SITE_URL.replace(/\/+$/, "");
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer: family?.stripe_customer_id || undefined,
    line_items: lineItems,
    success_url: `${site}/signup-complete.html?paid=1&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/refund-policy.html`,
    client_reference_id: signup.id,
    metadata: {
      signup_id: signup.id,
      event_id: event.id,
      includes_annual_pass: includePass ? "1" : "0",
    },
    integration_identifier: checkoutIntegrationId("doubleagents_pay"),
  });
  await env.DB.prepare(
    `UPDATE signups SET status = 'payment_action_required', payment_link_url = ?, updated_at = ? WHERE id = ?`
  ).bind(session.url, nowIso(), signup.id).run();
  if (family && session.url) {
    const mail = paymentLinkEmail({
      parentName: family.parent_name,
      playerFirstName: signup.player_first_name,
      eventName: event.name,
      payUrl: session.url,
      reason,
    });
    mail.to = family.parent_email;
    await sendEmail(env, mail);
  }
}

async function didNotForm(env: AppEnv, eventId: string): Promise<Response> {
  const event = await env.DB.prepare(`SELECT * FROM events WHERE id = ?`).bind(eventId).first<EventRow>();
  if (!event) return json({ error: "Event not found" }, 404);
  if (event.status === "formed") return json({ error: "This team is already formed." }, 409);
  await env.DB.prepare(`UPDATE events SET status = 'cancelled' WHERE id = ?`).bind(eventId).run();
  const { results } = await env.DB.prepare(
    `SELECT * FROM signups WHERE event_id = ? AND status IN ('pending_card', 'card_saved')`
  ).bind(eventId).all<SignupRow>();
  for (const signup of results ?? []) {
    await cancelSignup(env, signup, event, true);
  }
  return json({ ok: true, charged: false });
}

async function adminCancel(env: AppEnv, signupId: string): Promise<Response> {
  const signup = await env.DB.prepare(`SELECT * FROM signups WHERE id = ?`).bind(signupId).first<SignupRow>();
  if (!signup) return json({ error: "Signup not found" }, 404);
  const event = await env.DB.prepare(`SELECT * FROM events WHERE id = ?`).bind(signup.event_id).first<EventRow>();
  if (!event || event.status !== "open") return json({ error: "Cancel a family only before the team forms." }, 409);
  if (signup.status !== "pending_card" && signup.status !== "card_saved") {
    return json({ error: "This signup cannot be cancelled." }, 409);
  }
  await cancelSignup(env, signup, event, true);
  return json({ ok: true, charged: false });
}

async function adminRefund(env: AppEnv, signupId: string, spotRefilled: boolean): Promise<Response> {
  if (!spotRefilled) return json({ error: "Refund only after the spot is refilled." }, 400);
  const signup = await env.DB.prepare(`SELECT * FROM signups WHERE id = ?`).bind(signupId).first<SignupRow>();
  if (!signup) return json({ error: "Signup not found" }, 404);
  if (signup.status !== "charged" || !signup.payment_intent_id) {
    return json({ error: "Only a charged signup can be refunded." }, 409);
  }
  const tournamentFee = signup.tournament_fee_charged_cents ?? 0;
  const refundAmount = Math.max(0, tournamentFee - REFUND_FEE_CENTS);
  if (refundAmount <= 0) return json({ error: "Nothing to refund after the processing fee." }, 400);

  const stripe = stripeClient(env);
  await stripe.refunds.create({
    payment_intent: signup.payment_intent_id,
    amount: refundAmount,
    metadata: { signup_id: signup.id, reason: "spot_refilled" },
  }, { idempotencyKey: `refund_${signup.id}` });

  await env.DB.prepare(
    `UPDATE signups SET status = 'refunded', refund_cents = ?, updated_at = ? WHERE id = ?`
  ).bind(refundAmount, nowIso(), signup.id).run();
  return json({
    ok: true,
    refund_cents: refundAmount,
    kept_processing_fee_cents: REFUND_FEE_CENTS,
    annual_pass_refunded: false,
  });
}
