import type { AppEnv } from "./types";
import { nowIso, randomId } from "./util";

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
};

export async function sendEmail(env: AppEnv, message: EmailMessage): Promise<void> {
  const provider = (env.EMAIL_PROVIDER || "stub").toLowerCase();
  let status = "logged";
  try {
    if (provider === "brevo") {
      await sendBrevo(env, message);
      status = "sent";
    } else {
      status = "stubbed";
    }
  } catch (error) {
    status = "failed";
    console.error(JSON.stringify({
      message: "email send failed",
      provider,
      error: error instanceof Error ? error.message : String(error),
    }));
  }

  await env.DB.prepare(
    `INSERT INTO email_log (id, to_email, subject, body, provider, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(randomId(), message.to, message.subject, message.text, provider, status, nowIso()).run();
}

async function sendBrevo(env: AppEnv, message: EmailMessage): Promise<void> {
  if (!env.BREVO_API_KEY) {
    throw new Error("BREVO_API_KEY is not set");
  }
  const from = parseFrom(env.EMAIL_FROM);
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "api-key": env.BREVO_API_KEY,
    },
    body: JSON.stringify({
      sender: from,
      to: [{ email: message.to }],
      subject: message.subject,
      textContent: message.text,
    }),
  });
  if (!response.ok) {
    throw new Error(`Brevo returned ${response.status}`);
  }
}

function parseFrom(value: string): { name: string; email: string } {
  const match = value.match(/^(.*)<([^>]+)>$/);
  if (match) return { name: match[1].trim(), email: match[2].trim() };
  return { name: "Double Agents Athletic Club", email: value.trim() };
}

export function confirmationEmail(opts: {
  parentName: string;
  playerFirstName: string;
  eventName: string;
  cancelUrl: string;
}): EmailMessage {
  return {
    to: "",
    subject: `Signup saved for ${opts.eventName}`,
    text: [
      `Hi ${opts.parentName},`,
      "",
      `We saved ${opts.playerFirstName}'s signup for the ${opts.eventName}.`,
      "Your card is saved and has not been charged.",
      "If we don't play, you don't pay. You are only charged once the roster is set and the team is entered in the tournament.",
      "",
      "You can cancel for free any time before the team forms:",
      opts.cancelUrl,
      "",
      "Double Agents Athletic Club",
    ].join("\n"),
  };
}

export function paymentLinkEmail(opts: {
  parentName: string;
  playerFirstName: string;
  eventName: string;
  payUrl: string;
  reason: string;
}): EmailMessage {
  return {
    to: "",
    subject: `Payment needed for ${opts.eventName}`,
    text: [
      `Hi ${opts.parentName},`,
      "",
      `The team for the ${opts.eventName} is formed, and we could not complete the charge for ${opts.playerFirstName}.`,
      opts.reason,
      "",
      "Please finish payment with this link:",
      opts.payUrl,
      "",
      "Double Agents Athletic Club",
    ].join("\n"),
  };
}

export function chargedEmail(opts: {
  parentName: string;
  playerFirstName: string;
  eventName: string;
  amountLabel: string;
}): EmailMessage {
  return {
    to: "",
    subject: `Team formed for ${opts.eventName}`,
    text: [
      `Hi ${opts.parentName},`,
      "",
      `The roster is set for the ${opts.eventName}. We charged ${opts.amountLabel} for ${opts.playerFirstName}.`,
      "The tournament fee is final, except a refund minus a small processing fee if we can fill the spot.",
      "",
      "Double Agents Athletic Club",
    ].join("\n"),
  };
}

export function cancelledEmail(opts: {
  parentName: string;
  playerFirstName: string;
  eventName: string;
}): EmailMessage {
  return {
    to: "",
    subject: `Signup cancelled for ${opts.eventName}`,
    text: [
      `Hi ${opts.parentName},`,
      "",
      `${opts.playerFirstName}'s signup for the ${opts.eventName} is cancelled. No charge was made.`,
      "",
      "Double Agents Athletic Club",
    ].join("\n"),
  };
}
