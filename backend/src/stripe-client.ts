import Stripe from "stripe";
import type { AppEnv } from "./types";
import { randomLetters } from "./util";

export function stripeClient(env: AppEnv): Stripe {
  if (!env.STRIPE_SECRET_KEY) {
    throw new Error("STRIPE_SECRET_KEY is not set");
  }
  if (env.STRIPE_SECRET_KEY.includes("_live_")) {
    throw new Error("Live Stripe keys are not allowed in this build");
  }
  return new Stripe(env.STRIPE_SECRET_KEY, {
    apiVersion: (env.STRIPE_API_VERSION || "2026-12-16.endive") as Stripe.LatestApiVersion,
    httpClient: Stripe.createFetchHttpClient(),
  });
}

export function checkoutIntegrationId(prefix: string): string {
  return `${prefix}_${randomLetters(8)}`;
}

export async function verifyStripeEvent(
  env: AppEnv,
  payload: string,
  signature: string | null
): Promise<Stripe.Event> {
  if (!signature) throw new Error("Missing Stripe signature");
  const stripe = stripeClient(env);
  return stripe.webhooks.constructEventAsync(
    payload,
    signature,
    env.STRIPE_WEBHOOK_SECRET,
    undefined,
    Stripe.createSubtleCryptoProvider()
  );
}
